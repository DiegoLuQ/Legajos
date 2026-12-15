const fs = require('fs');
const fsPromises = require('fs/promises');
const path = require('path');
const pool = require('../config/db');
const { AppError } = require('../middlewares/errorHandler');
const { sanitizeFilename } = require('../utils/sanitize');
const { validateUploadedFile } = require('../utils/magicBytes');
const {
  ensureLegajoDirs,
  resolveSafeStoragePath,
  toRelativeStoragePath,
  deleteFileIfExists
} = require('../services/storageService');
const { processImageToWebpAndPdf } = require('../services/imageService');
const { optimizePdf, processWithConcurrency } = require('../services/pdfService');
const { createJob, runBackgroundJob } = require('../services/jobQueueService');

function parseCategoriasInput(raw) {
  if (Array.isArray(raw)) return raw.map((v) => Number.parseInt(v, 10));
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map((v) => Number.parseInt(v, 10));
      } catch {
        return [];
      }
    }
    const single = Number.parseInt(trimmed, 10);
    return single ? [single] : [];
  }
  return [];
}

async function uploadDocumentos(req, res, next) {
  const files = req.files || [];
  try {
    const legajoId = Number.parseInt(req.params.id, 10);
    if (!legajoId) throw new AppError('ID de legajo inválido.', 400);
    if (files.length === 0) throw new AppError('Debe seleccionar al menos un archivo.', 400);

    const [legajoRows] = await pool.execute(
      'SELECT id, archivo_consolidado_ruta FROM legajos WHERE id = ? LIMIT 1',
      [legajoId]
    );
    if (legajoRows.length === 0) {
      throw new AppError('Legajo no encontrado.', 404);
    }

    const categoriasIds = parseCategoriasInput(req.body.categorias);
    if (categoriasIds.length === 0) {
      throw new AppError('Debe asignar una categoría a cada archivo.', 400);
    }

    const [catRows] = await pool.execute('SELECT id, prefijo FROM categorias_documentos');
    const catMap = new Map(catRows.map((c) => [c.id, c]));

    // Validar magic bytes y categorías de todos los archivos antes de procesar
    const prepared = [];
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const categoriaId = categoriasIds[i] || categoriasIds[0];
      const categoria = catMap.get(categoriaId);
      if (!categoria) {
        throw new AppError(`Categoría inválida para el archivo ${file.originalname}.`, 400);
      }

      const detectedType = await validateUploadedFile(file.path, file.originalname);
      if (!detectedType) {
        throw new AppError(
          `El archivo "${file.originalname}" no corresponde a un PDF, JPG o PNG válido.`,
          400
        );
      }

      prepared.push({
        file,
        categoria,
        detectedType
      });
    }

    const { docsDir } = await ensureLegajoDirs(legajoId);
    const hasExistingConsolidado = Boolean(legajoRows[0].archivo_consolidado_ruta);
    const userId = req.user.id;

    const job = createJob({
      userId,
      legajoId,
      type: 'documentos',
      description: `Optimizando ${prepared.length} archivo(s) en Legajo #${legajoId}`
    });

    runBackgroundJob(job, async () => {
      try {
        const [maxOrderRows] = await pool.execute(
          'SELECT COALESCE(MAX(orden), 0) AS max_orden FROM documentos WHERE legajo_id = ?',
          [legajoId]
        );
        let nextOrder = Number(maxOrderRows[0].max_orden || 0);

        const processedItems = await processWithConcurrency(prepared, 2, async (item, idx) => {
          const cleanOriginal = sanitizeFilename(item.file.originalname);
          const ext = path.extname(cleanOriginal);
          const nameNoExt = cleanOriginal.slice(0, cleanOriginal.length - ext.length);
          const basePrefixedName = `${item.categoria.prefijo}_${Date.now()}_${idx + 1}_${nameNoExt}`;

          if (item.detectedType === 'imagen') {
            const result = await processImageToWebpAndPdf(item.file.path, docsDir, basePrefixedName);
            return {
              ...item,
              cleanOriginal,
              nombrePrefijado: `${basePrefixedName}.webp`,
              rutaArchivoOptimizado: toRelativeStoragePath(result.webpPath),
              rutaPdfParaUnion: toRelativeStoragePath(result.pdfPath),
              pesoOriginal: item.file.size,
              pesoOptimizado: result.optimizedBytes
            };
          }

          const result = await optimizePdf(item.file.path, docsDir, basePrefixedName);
          return {
            ...item,
            cleanOriginal,
            nombrePrefijado: `${basePrefixedName}.pdf`,
            rutaArchivoOptimizado: toRelativeStoragePath(result.pdfPath),
            rutaPdfParaUnion: toRelativeStoragePath(result.pdfPath),
            pesoOriginal: item.file.size,
            pesoOptimizado: result.optimizedBytes
          };
        });

        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();
          for (const item of processedItems) {
            nextOrder += 1;
            await conn.execute(
              `INSERT INTO documentos
                (legajo_id, categoria_id, nombre_original, nombre_archivo_prefijado, tipo_original,
                 ruta_archivo_optimizado, ruta_pdf_para_union, peso_original_bytes, peso_optimizado_bytes,
                 orden, subido_por)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                legajoId,
                item.categoria.id,
                item.cleanOriginal,
                item.nombrePrefijado,
                item.detectedType,
                item.rutaArchivoOptimizado,
                item.rutaPdfParaUnion,
                item.pesoOriginal,
                item.pesoOptimizado,
                nextOrder,
                userId
              ]
            );
          }

          await conn.execute(
            `UPDATE legajos
             SET estado = 'pendiente',
                 consolidado_desactualizado = IF(?, TRUE, consolidado_desactualizado)
             WHERE id = ?`,
            [hasExistingConsolidado, legajoId]
          );

          await conn.commit();
        } catch (txErr) {
          await conn.rollback();
          throw txErr;
        } finally {
          conn.release();
        }

        return `${processedItems.length} archivo(s) optimizados y guardados en Legajo #${legajoId}.`;
      } finally {
        await Promise.all(files.map((f) => fsPromises.unlink(f.path).catch(() => {})));
      }
    });

    return res.status(202).json({
      job,
      message: 'Archivos recibidos. Optimizando en segundo plano...'
    });
  } catch (err) {
    await Promise.all(files.map((f) => fsPromises.unlink(f.path).catch(() => {})));
    return next(err);
  }
}

async function serveDocumentoArchivo(req, res, next) {
  try {
    const docId = Number.parseInt(req.params.docId, 10);
    const download = req.query.download === '1' || req.query.download === 'true';
    const variant = req.query.variant === 'pdf' ? 'pdf' : 'optimizado';

    const [rows] = await pool.execute(
      `SELECT nombre_archivo_prefijado, tipo_original, ruta_archivo_optimizado, ruta_pdf_para_union
       FROM documentos WHERE id = ? LIMIT 1`,
      [docId]
    );
    if (rows.length === 0) {
      throw new AppError('Documento no encontrado.', 404);
    }

    const doc = rows[0];
    const targetRel =
      variant === 'pdf' ? doc.ruta_pdf_para_union : doc.ruta_archivo_optimizado;
    const absPath = resolveSafeStoragePath(targetRel);

    if (!fs.existsSync(absPath)) {
      throw new AppError('Archivo físico no encontrado en disco.', 404);
    }

    const isPdf = variant === 'pdf' || doc.tipo_original === 'pdf';
    res.setHeader('Content-Type', isPdf ? 'application/pdf' : 'image/webp');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${doc.nombre_archivo_prefijado}"`
    );

    return fs.createReadStream(absPath).pipe(res);
  } catch (err) {
    return next(err);
  }
}

async function deleteDocumento(req, res, next) {
  try {
    const docId = Number.parseInt(req.params.docId, 10);
    const [rows] = await pool.execute(
      `SELECT d.id, d.legajo_id, d.ruta_archivo_optimizado, d.ruta_pdf_para_union,
              l.archivo_consolidado_ruta
       FROM documentos d
       INNER JOIN legajos l ON l.id = d.legajo_id
       WHERE d.id = ? LIMIT 1`,
      [docId]
    );
    if (rows.length === 0) {
      throw new AppError('Documento no encontrado.', 404);
    }

    const doc = rows[0];
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('DELETE FROM documentos WHERE id = ?', [docId]);

      const markOutdated = Boolean(doc.archivo_consolidado_ruta);
      await conn.execute(
        `UPDATE legajos
         SET estado = 'pendiente',
             consolidado_desactualizado = IF(?, TRUE, consolidado_desactualizado)
         WHERE id = ?`,
        [markOutdated, doc.legajo_id]
      );
      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    await deleteFileIfExists(doc.ruta_archivo_optimizado);
    if (doc.ruta_pdf_para_union !== doc.ruta_archivo_optimizado) {
      await deleteFileIfExists(doc.ruta_pdf_para_union);
    }

    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  uploadDocumentos,
  serveDocumentoArchivo,
  deleteDocumento
};
