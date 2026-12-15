const os = require('os');
const path = require('path');
const fs = require('fs');
const fsPromises = require('fs/promises');
const crypto = require('crypto');
const pool = require('../config/db');
const { AppError } = require('../middlewares/errorHandler');
const { normalizeNull } = require('../utils/sanitize');
const { buildLegajoNomenclatura, sanitizeMailSegment } = require('../utils/nomenclatura');
const { resolveSafeStoragePath } = require('../services/storageService');
const env = require('../config/env');
const { mergePdfs } = require('../services/pdfService');
const { sendLegajoMail } = require('../services/mailService');
const { createJob, runBackgroundJob } = require('../services/jobQueueService');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const inFlightLegajos = new Set();

function parseEmailList(raw) {
  if (!Array.isArray(raw)) return [];
  const unique = new Set();
  for (const item of raw) {
    const email = String(item || '').trim().toLowerCase();
    if (!email) continue;
    if (!EMAIL_REGEX.test(email)) {
      throw new AppError(`Correo inválido: ${email}`, 400);
    }
    unique.add(email);
  }
  return Array.from(unique);
}

function sanitizeSmtpError(err) {
  const msg = String(err?.message || 'Error desconocido al enviar correo.');
  return msg.slice(0, 500);
}

async function listEnviosLegajo(req, res, next) {
  try {
    const legajoId = Number.parseInt(req.params.id, 10);
    if (!legajoId) throw new AppError('ID de legajo inválido.', 400);

    const [envios] = await pool.execute(
      `SELECT
        e.id,
        e.legajo_id,
        e.usuario_id,
        e.tipo_envio,
        e.asunto,
        e.cuerpo,
        e.destinatarios_to,
        e.destinatarios_cc,
        e.nombre_archivo_enviado,
        e.peso_bytes,
        e.estado,
        e.error_detalle,
        e.message_id,
        e.created_at,
        u.nombre AS usuario_nombre
      FROM legajo_envios e
      INNER JOIN usuarios u ON u.id = e.usuario_id
      WHERE e.legajo_id = ?
      ORDER BY e.created_at DESC, e.id DESC`,
      [legajoId]
    );

    if (envios.length === 0) {
      return res.json({ data: [] });
    }

    const envioIds = envios.map((e) => e.id);
    const placeholders = envioIds.map(() => '?').join(',');
    const [docs] = await pool.execute(
      `SELECT envio_id, documento_id, nombre_documento
       FROM legajo_envio_documentos
       WHERE envio_id IN (${placeholders})
       ORDER BY id ASC`,
      envioIds
    );

    const docsByEnvio = new Map();
    for (const d of docs) {
      if (!docsByEnvio.has(d.envio_id)) docsByEnvio.set(d.envio_id, []);
      docsByEnvio.get(d.envio_id).push(d);
    }

    const enriched = envios.map((e) => ({
      ...e,
      documentos: docsByEnvio.get(e.id) || []
    }));

    return res.json({ data: enriched });
  } catch (err) {
    return next(err);
  }
}

async function enviarCorreoLegajo(req, res, next) {
  const legajoId = Number.parseInt(req.params.id, 10);
  if (!legajoId) return next(new AppError('ID de legajo inválido.', 400));

  if (inFlightLegajos.has(legajoId)) {
    return next(new AppError('Ya hay un envío en curso para este legajo. Espere un momento.', 409));
  }

  inFlightLegajos.add(legajoId);
  let tempPartialPdfPath = null;

  try {
    const rawTipo = String(req.body.tipo_envio || 'completo');
    const tipoEnvio = ['completo', 'parcial', 'individual'].includes(rawTipo) ? rawTipo : 'completo';
    const documentoId = req.body.documento_id ? Number.parseInt(req.body.documento_id, 10) : null;
    const toList = parseEmailList(req.body.to);
    const ccList = parseEmailList(req.body.cc || []);
    const customAsunto = sanitizeMailSegment(req.body.asunto || '').slice(0, 240);
    const cuerpo = normalizeNull(req.body.cuerpo);
    const marcarCompleto = Boolean(req.body.marcar_completo);

    if (toList.length === 0) {
      throw new AppError('Debe seleccionar o ingresar al menos un destinatario (Para).', 400);
    }

    const [legajoRows] = await pool.execute(
      `SELECT l.*,
              c.nombre AS colegio_nombre,
              c.prefijo AS colegio_prefijo,
              c.nombre_nomenclatura AS colegio_nomenclatura,
              p.nombre AS proveedor_nombre
       FROM legajos l
       INNER JOIN colegios c ON c.id = l.colegio_id
       INNER JOIN proveedores p ON p.id = l.proveedor_id
       WHERE l.id = ? LIMIT 1`,
      [legajoId]
    );
    if (legajoRows.length === 0) {
      throw new AppError('Legajo no encontrado.', 404);
    }
    const legajo = legajoRows[0];

    const [docs] = await pool.execute(
      `SELECT d.id, d.nombre_archivo_prefijado, d.ruta_pdf_para_union, d.orden,
              cat.nombre AS categoria_nombre,
              MAX(CASE WHEN le.estado = 'enviado' THEN 1 ELSE 0 END) AS ya_enviado
       FROM documentos d
       INNER JOIN categorias_documentos cat ON cat.id = d.categoria_id
       LEFT JOIN legajo_envio_documentos led ON led.documento_id = d.id
       LEFT JOIN legajo_envios le ON le.id = led.envio_id
       WHERE d.legajo_id = ?
       GROUP BY d.id, d.nombre_archivo_prefijado, d.ruta_pdf_para_union, d.orden, cat.nombre
       ORDER BY d.orden ASC, d.id ASC`,
      [legajoId]
    );

    if (docs.length === 0) {
      throw new AppError('El legajo no tiene documentos para enviar.', 400);
    }

    const [priorSentRows] = await pool.execute(
      "SELECT COUNT(*) AS total FROM legajo_envios WHERE legajo_id = ? AND estado = 'enviado'",
      [legajoId]
    );
    const hasPriorSent = Number(priorSentRows[0].total || 0) > 0;

    let docsToSend = [];
    let attachmentPath = '';
    let sufijoExtra = '';

    if (tipoEnvio === 'individual') {
      if (!documentoId) {
        throw new AppError('Debe indicar el documento individual a enviar.', 400);
      }
      const targetDoc = docs.find((d) => d.id === documentoId);
      if (!targetDoc) {
        throw new AppError('Documento no encontrado en este legajo.', 404);
      }
      attachmentPath = resolveSafeStoragePath(targetDoc.ruta_pdf_para_union);
      if (!fs.existsSync(attachmentPath)) {
        throw new AppError('El archivo PDF del documento no se encuentra en disco.', 404);
      }
      docsToSend = [targetDoc];
      sufijoExtra = targetDoc.categoria_nombre;
    } else if (tipoEnvio === 'completo') {
      if (!legajo.archivo_consolidado_ruta) {
        throw new AppError('Debe generar el PDF consolidado antes de enviar el legajo completo.', 400);
      }
      if (legajo.consolidado_desactualizado) {
        throw new AppError(
          'El legajo tiene cambios pendientes de Re-unir. Por favor presione "Unir todo en Legajo PDF" antes de enviarlo completo.',
          400
        );
      }
      attachmentPath = resolveSafeStoragePath(legajo.archivo_consolidado_ruta);
      if (!fs.existsSync(attachmentPath)) {
        throw new AppError('El archivo consolidado no se encuentra en disco.', 404);
      }
      docsToSend = docs;
    } else {
      docsToSend = docs.filter((d) => !d.ya_enviado);
      if (docsToSend.length === 0) {
        throw new AppError('No hay documentos pendientes de envío. Puede reenviar el legajo completo.', 400);
      }
      const pdfPaths = docsToSend.map((d) => resolveSafeStoragePath(d.ruta_pdf_para_union));
      tempPartialPdfPath = path.join(
        os.tmpdir(),
        `legajo_${legajoId}_parcial_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.pdf`
      );
      await mergePdfs(pdfPaths, tempPartialPdfPath);
      attachmentPath = tempPartialPdfPath;
    }

    const { subject: defaultSubject, filename } = buildLegajoNomenclatura({
      proveedorNombre: legajo.proveedor_nombre,
      numeroFactura: legajo.numero_factura,
      colegioNombre: legajo.colegio_nomenclatura || legajo.colegio_nombre,
      esComplemento: tipoEnvio === 'parcial' && hasPriorSent,
      sufijoExtra
    });
    const subject = customAsunto || defaultSubject;

    const stat = await fsPromises.stat(attachmentPath);
    const maxBytes = env.smtp.maxAttachmentMb * 1024 * 1024;
    if (stat.size > maxBytes) {
      const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);
      throw new AppError(
        `El archivo adjunto pesa ${sizeMb} MB y supera el límite seguro de ${env.smtp.maxAttachmentMb} MB para Gmail Workspace.`,
        400
      );
    }

    const userId = req.user.id;
    const job = createJob({
      userId,
      legajoId,
      type: 'correo',
      description: `Enviando correo del Legajo #${legajoId}`
    });

    runBackgroundJob(job, async () => {
      try {
        let mailResult;
        try {
          mailResult = await sendLegajoMail({
            colegioPrefijo: legajo.colegio_prefijo,
            to: toList,
            cc: ccList,
            subject,
            bodyText: cuerpo,
            attachmentPath,
            attachmentFilename: filename
          });
        } catch (smtpErr) {
          const errorDetail = sanitizeSmtpError(smtpErr);
          await pool.execute(
            `INSERT INTO legajo_envios
              (legajo_id, usuario_id, tipo_envio, asunto, cuerpo, destinatarios_to, destinatarios_cc,
               nombre_archivo_enviado, peso_bytes, estado, error_detalle)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'error', ?)`,
            [
              legajoId,
              userId,
              tipoEnvio,
              subject,
              cuerpo,
              JSON.stringify(toList),
              ccList.length > 0 ? JSON.stringify(ccList) : null,
              filename,
              stat.size,
              errorDetail
            ]
          );
          throw new Error(`No se pudo enviar correo del Legajo #${legajoId}: ${errorDetail}`);
        }

        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();

          const [envioRes] = await conn.execute(
            `INSERT INTO legajo_envios
              (legajo_id, usuario_id, tipo_envio, asunto, cuerpo, destinatarios_to, destinatarios_cc,
               nombre_archivo_enviado, peso_bytes, estado, message_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'enviado', ?)`,
            [
              legajoId,
              userId,
              tipoEnvio,
              subject,
              cuerpo,
              JSON.stringify(toList),
              ccList.length > 0 ? JSON.stringify(ccList) : null,
              filename,
              mailResult.sizeBytes,
              mailResult.messageId
            ]
          );

          const envioId = envioRes.insertId;
          for (const doc of docsToSend) {
            await conn.execute(
              'INSERT INTO legajo_envio_documentos (envio_id, documento_id, nombre_documento) VALUES (?, ?, ?)',
              [envioId, doc.id, doc.nombre_archivo_prefijado]
            );
          }

          if (marcarCompleto) {
            await conn.execute("UPDATE legajos SET estado = 'completo' WHERE id = ?", [legajoId]);
          }

          await conn.commit();
        } catch (txErr) {
          await conn.rollback();
          throw txErr;
        } finally {
          conn.release();
        }

        return `Correo enviado correctamente (${filename}).`;
      } finally {
        inFlightLegajos.delete(legajoId);
        if (tempPartialPdfPath) {
          await fsPromises.unlink(tempPartialPdfPath).catch(() => {});
        }
      }
    });

    return res.status(202).json({
      job,
      message: 'Correo encolado. Enviando en segundo plano...'
    });
  } catch (err) {
    inFlightLegajos.delete(legajoId);
    if (tempPartialPdfPath) {
      await fsPromises.unlink(tempPartialPdfPath).catch(() => {});
    }
    return next(err);
  }
}

module.exports = {
  listEnviosLegajo,
  enviarCorreoLegajo
};
