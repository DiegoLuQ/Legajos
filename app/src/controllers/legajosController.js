const path = require('path');
const fs = require('fs');
const pool = require('../config/db');
const { AppError } = require('../middlewares/errorHandler');
const { normalizeNull } = require('../utils/sanitize');
const { buildLegajoNomenclatura } = require('../utils/nomenclatura');
const {
  ensureLegajoDirs,
  resolveSafeStoragePath,
  toRelativeStoragePath,
  deleteFileIfExists,
  deleteLegajoDirectory
} = require('../services/storageService');
const { mergePdfs } = require('../services/pdfService');
const { hasActiveDocJobForLegajo } = require('../services/jobQueueService');

const VALID_ESTADOS = new Set(['pendiente', 'completo']);

async function listLegajos(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const offset = (page - 1) * limit;

    const search = normalizeNull(req.query.search);
    const colegioId = Number.parseInt(req.query.colegio_id, 10) || null;
    const estado = normalizeNull(req.query.estado);
    const fechaDesde = normalizeNull(req.query.fecha_desde);
    const fechaHasta = normalizeNull(req.query.fecha_hasta);

    const conditions = [];
    const params = [];

    if (search) {
      const numericId = /^\d+$/.test(search) ? Number.parseInt(search, 10) : -1;
      conditions.push(
        '(l.id = ? OR l.numero_factura LIKE ? OR p.nombre LIKE ? OR p.rut LIKE ?)'
      );
      params.push(numericId, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (colegioId) {
      conditions.push('l.colegio_id = ?');
      params.push(colegioId);
    }
    if (estado && VALID_ESTADOS.has(estado)) {
      conditions.push('l.estado = ?');
      params.push(estado);
    }
    if (fechaDesde) {
      conditions.push('l.fecha >= ?');
      params.push(fechaDesde);
    }
    if (fechaHasta) {
      conditions.push('l.fecha <= ?');
      params.push(fechaHasta);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS total
       FROM legajos l
       INNER JOIN proveedores p ON p.id = l.proveedor_id
       ${where}`,
      params
    );
    const total = Number(countRows[0].total || 0);

    const [rows] = await pool.execute(
      `SELECT
        l.id,
        l.colegio_id,
        l.proveedor_id,
        l.usuario_id,
        l.numero_factura,
        l.fecha,
        l.estado,
        l.observaciones,
        l.archivo_consolidado_nombre,
        l.consolidado_peso_bytes,
        l.consolidado_updated_at,
        l.consolidado_desactualizado,
        l.created_at,
        l.updated_at,
        c.nombre AS colegio_nombre,
        c.prefijo AS colegio_prefijo,
        p.nombre AS proveedor_nombre,
        p.rut AS proveedor_rut,
        u.nombre AS usuario_nombre,
        (SELECT COUNT(*) FROM documentos d WHERE d.legajo_id = l.id) AS total_docs
      FROM legajos l
      INNER JOIN colegios c ON c.id = l.colegio_id
      INNER JOIN proveedores p ON p.id = l.proveedor_id
      INNER JOIN usuarios u ON u.id = l.usuario_id
      ${where}
      ORDER BY l.fecha DESC, l.id DESC
      LIMIT ${limit} OFFSET ${offset}`,
      params
    );

    return res.json({
      data: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function getLegajoById(req, res, next) {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (!id) throw new AppError('ID de legajo inválido.', 400);

    const [rows] = await pool.execute(
      `SELECT
        l.*,
        c.nombre AS colegio_nombre,
        c.prefijo AS colegio_prefijo,
        c.nombre_nomenclatura AS colegio_nomenclatura,
        p.nombre AS proveedor_nombre,
        p.rut AS proveedor_rut,
        u.nombre AS usuario_nombre
      FROM legajos l
      INNER JOIN colegios c ON c.id = l.colegio_id
      INNER JOIN proveedores p ON p.id = l.proveedor_id
      INNER JOIN usuarios u ON u.id = l.usuario_id
      WHERE l.id = ?
      LIMIT 1`,
      [id]
    );

    if (rows.length === 0) {
      throw new AppError('Legajo no encontrado.', 404);
    }

    const [docs] = await pool.execute(
      `SELECT
        d.id,
        d.legajo_id,
        d.categoria_id,
        d.nombre_original,
        d.nombre_archivo_prefijado,
        d.tipo_original,
        d.peso_original_bytes,
        d.peso_optimizado_bytes,
        d.orden,
        d.created_at,
        cat.nombre AS categoria_nombre,
        cat.prefijo AS categoria_prefijo,
        u.nombre AS subido_por_nombre,
        MAX(CASE WHEN le.estado = 'enviado' THEN le.created_at ELSE NULL END) AS ultimo_envio_at
      FROM documentos d
      INNER JOIN categorias_documentos cat ON cat.id = d.categoria_id
      INNER JOIN usuarios u ON u.id = d.subido_por
      LEFT JOIN legajo_envio_documentos led ON led.documento_id = d.id
      LEFT JOIN legajo_envios le ON le.id = led.envio_id
      WHERE d.legajo_id = ?
      GROUP BY
        d.id, d.legajo_id, d.categoria_id, d.nombre_original, d.nombre_archivo_prefijado,
        d.tipo_original, d.peso_original_bytes, d.peso_optimizado_bytes, d.orden,
        d.created_at, cat.nombre, cat.prefijo, u.nombre
      ORDER BY d.orden ASC, d.id ASC`,
      [id]
    );

    const [priorSentRows] = await pool.execute(
      "SELECT COUNT(*) AS total FROM legajo_envios WHERE legajo_id = ? AND estado = 'enviado'",
      [id]
    );
    const hasPriorSent = Number(priorSentRows[0].total || 0) > 0;

    const docsWithStatus = docs.map((d) => ({
      ...d,
      enviado: Boolean(d.ultimo_envio_at)
    }));

    const enviadosCount = docsWithStatus.filter((d) => d.enviado).length;
    const pendientesEnvioCount = docsWithStatus.length - enviadosCount;
    const legajo = rows[0];

    const nomenclatura = buildLegajoNomenclatura({
      proveedorNombre: legajo.proveedor_nombre,
      numeroFactura: legajo.numero_factura,
      colegioNombre: legajo.colegio_nomenclatura || legajo.colegio_nombre,
      esComplemento: hasPriorSent && pendientesEnvioCount > 0 && enviadosCount > 0
    });

    return res.json({
      data: {
        ...legajo,
        documentos: docsWithStatus,
        envios_resumen: {
          total_docs: docsWithStatus.length,
          enviados_count: enviadosCount,
          pendientes_envio_count: pendientesEnvioCount,
          tiene_envios_previos: hasPriorSent
        },
        nomenclatura_preview: nomenclatura
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function createLegajo(req, res, next) {
  try {
    const colegioId = Number.parseInt(req.body.colegio_id, 10);
    const proveedorId = Number.parseInt(req.body.proveedor_id, 10);
    const numeroFactura = normalizeNull(req.body.numero_factura);
    const fecha = normalizeNull(req.body.fecha);
    const estado = VALID_ESTADOS.has(req.body.estado) ? req.body.estado : 'pendiente';
    const observaciones = normalizeNull(req.body.observaciones);

    if (!colegioId || !proveedorId || !fecha) {
      throw new AppError('Colegio, proveedor y fecha son obligatorios.', 400);
    }

    const [result] = await pool.execute(
      `INSERT INTO legajos
        (colegio_id, proveedor_id, usuario_id, numero_factura, fecha, estado, observaciones)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [colegioId, proveedorId, req.user.id, numeroFactura, fecha, estado, observaciones]
    );

    await ensureLegajoDirs(result.insertId);

    const [created] = await pool.execute('SELECT * FROM legajos WHERE id = ?', [result.insertId]);
    return res.status(201).json({ data: created[0] });
  } catch (err) {
    return next(err);
  }
}

async function updateLegajo(req, res, next) {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const colegioId = Number.parseInt(req.body.colegio_id, 10);
    const proveedorId = Number.parseInt(req.body.proveedor_id, 10);
    const numeroFactura = normalizeNull(req.body.numero_factura);
    const fecha = normalizeNull(req.body.fecha);
    const estado = VALID_ESTADOS.has(req.body.estado) ? req.body.estado : 'pendiente';
    const observaciones = normalizeNull(req.body.observaciones);

    if (!colegioId || !proveedorId || !fecha) {
      throw new AppError('Colegio, proveedor y fecha son obligatorios.', 400);
    }

    const [existingRows] = await pool.execute('SELECT * FROM legajos WHERE id = ? LIMIT 1', [id]);
    if (existingRows.length === 0) {
      throw new AppError('Legajo no encontrado.', 404);
    }
    const existing = existingRows[0];

    const metadataChangedForFilename =
      existing.colegio_id !== colegioId ||
      existing.proveedor_id !== proveedorId ||
      (existing.numero_factura || null) !== numeroFactura;

    const markOutdated =
      Boolean(existing.archivo_consolidado_ruta) &&
      (Boolean(existing.consolidado_desactualizado) || metadataChangedForFilename);

    await pool.execute(
      `UPDATE legajos
       SET colegio_id = ?, proveedor_id = ?, numero_factura = ?, fecha = ?, estado = ?, observaciones = ?,
           consolidado_desactualizado = ?
       WHERE id = ?`,
      [colegioId, proveedorId, numeroFactura, fecha, estado, observaciones, markOutdated, id]
    );

    const [updated] = await pool.execute('SELECT * FROM legajos WHERE id = ?', [id]);
    return res.json({ data: updated[0] });
  } catch (err) {
    return next(err);
  }
}

async function updateLegajoEstado(req, res, next) {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const estado = String(req.body.estado || '');
    if (!VALID_ESTADOS.has(estado)) {
      throw new AppError('Estado inválido.', 400);
    }

    const [result] = await pool.execute('UPDATE legajos SET estado = ? WHERE id = ?', [estado, id]);
    if (result.affectedRows === 0) {
      throw new AppError('Legajo no encontrado.', 404);
    }
    return res.json({ ok: true, estado });
  } catch (err) {
    return next(err);
  }
}

async function deleteLegajo(req, res, next) {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const [result] = await pool.execute('DELETE FROM legajos WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      throw new AppError('Legajo no encontrado.', 404);
    }

    await deleteLegajoDirectory(id);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
}

async function consolidateLegajo(req, res, next) {
  try {
    const id = Number.parseInt(req.params.id, 10);
    if (hasActiveDocJobForLegajo(id)) {
      throw new AppError(
        'Hay documentos optimizándose en segundo plano para este legajo. Espera unos segundos a que finalicen.',
        409
      );
    }
    const ordenIds = Array.isArray(req.body.ordenIds)
      ? req.body.ordenIds.map((v) => Number.parseInt(v, 10)).filter(Boolean)
      : [];

    const [legajoRows] = await pool.execute(
      `SELECT l.*, c.nombre AS colegio_nombre, c.prefijo AS colegio_prefijo,
              c.nombre_nomenclatura AS colegio_nomenclatura, p.nombre AS proveedor_nombre
       FROM legajos l
       INNER JOIN colegios c ON c.id = l.colegio_id
       INNER JOIN proveedores p ON p.id = l.proveedor_id
       WHERE l.id = ? LIMIT 1`,
      [id]
    );
    if (legajoRows.length === 0) {
      throw new AppError('Legajo no encontrado.', 404);
    }
    const legajo = legajoRows[0];

    const [docs] = await pool.execute(
      'SELECT id, ruta_pdf_para_union, orden FROM documentos WHERE legajo_id = ? ORDER BY orden ASC, id ASC',
      [id]
    );
    if (docs.length === 0) {
      throw new AppError('El legajo no tiene documentos para consolidar.', 400);
    }

    // Aplicar nuevo orden si fue entregado
    let orderedDocs = [...docs];
    if (ordenIds.length > 0) {
      const docMap = new Map(docs.map((d) => [d.id, d]));
      const reordered = [];
      for (const docId of ordenIds) {
        if (docMap.has(docId)) {
          reordered.push(docMap.get(docId));
          docMap.delete(docId);
        }
      }
      for (const remaining of docMap.values()) {
        reordered.push(remaining);
      }
      orderedDocs = reordered;

      for (let i = 0; i < orderedDocs.length; i += 1) {
        await pool.execute('UPDATE documentos SET orden = ? WHERE id = ? AND legajo_id = ?', [
          i + 1,
          orderedDocs[i].id,
          id
        ]);
      }
    }

    const { consolidadoDir } = await ensureLegajoDirs(id);

    const { filename: consolidatedFilename } = buildLegajoNomenclatura({
      proveedorNombre: legajo.proveedor_nombre,
      numeroFactura: legajo.numero_factura,
      colegioNombre: legajo.colegio_nomenclatura || legajo.colegio_nombre,
      esComplemento: false
    });

    const physicalFilename = `consolidado_id${id}.pdf`;
    const outputAbsPath = resolveSafeStoragePath(path.join(consolidadoDir, physicalFilename));
    const outputRelPath = toRelativeStoragePath(outputAbsPath);

    if (
      legajo.archivo_consolidado_ruta &&
      legajo.archivo_consolidado_ruta !== outputRelPath
    ) {
      await deleteFileIfExists(legajo.archivo_consolidado_ruta);
    }

    const pdfPaths = orderedDocs.map((d) => resolveSafeStoragePath(d.ruta_pdf_para_union));
    const finalSize = await mergePdfs(pdfPaths, outputAbsPath);

    await pool.execute(
      `UPDATE legajos
       SET archivo_consolidado_nombre = ?,
           archivo_consolidado_ruta = ?,
           consolidado_peso_bytes = ?,
           consolidado_updated_at = NOW(),
           consolidado_desactualizado = FALSE
       WHERE id = ?`,
      [consolidatedFilename, outputRelPath, finalSize, id]
    );

    return res.json({
      data: {
        archivo_consolidado_nombre: consolidatedFilename,
        consolidado_peso_bytes: finalSize,
        consolidado_desactualizado: false
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function serveConsolidado(req, res, next) {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const download = req.query.download === '1' || req.query.download === 'true';

    const [rows] = await pool.execute(
      'SELECT archivo_consolidado_nombre, archivo_consolidado_ruta FROM legajos WHERE id = ? LIMIT 1',
      [id]
    );
    if (rows.length === 0 || !rows[0].archivo_consolidado_ruta) {
      throw new AppError('El legajo aún no tiene un PDF consolidado.', 404);
    }

    const absPath = resolveSafeStoragePath(rows[0].archivo_consolidado_ruta);
    if (!fs.existsSync(absPath)) {
      throw new AppError('El archivo consolidado no se encuentra en disco.', 404);
    }

    const filename = rows[0].archivo_consolidado_nombre || `legajo_${id}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${filename}"`
    );

    return fs.createReadStream(absPath).pipe(res);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listLegajos,
  getLegajoById,
  createLegajo,
  updateLegajo,
  updateLegajoEstado,
  deleteLegajo,
  consolidateLegajo,
  serveConsolidado
};
