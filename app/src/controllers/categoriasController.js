const pool = require('../config/db');
const { AppError } = require('../middlewares/errorHandler');
const { normalizeNull, sanitizeIdentifier } = require('../utils/sanitize');

async function listCategorias(req, res, next) {
  try {
    const onlyActive = req.query.activas === '1' || req.query.activas === 'true';
    const where = onlyActive ? 'WHERE c.activo = TRUE' : '';
    const [rows] = await pool.execute(`
      SELECT
        c.id,
        c.nombre,
        c.prefijo,
        c.activo,
        c.created_at,
        (SELECT COUNT(*) FROM documentos d WHERE d.categoria_id = c.id) AS total_documentos
      FROM categorias_documentos c
      ${where}
      ORDER BY c.id ASC
    `);
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
}

async function createCategoria(req, res, next) {
  try {
    const nombre = normalizeNull(req.body.nombre);
    const rawPrefijo = normalizeNull(req.body.prefijo) || nombre;
    if (!nombre) {
      throw new AppError('El nombre de la categoría es obligatorio.', 400);
    }
    const prefijo = sanitizeIdentifier(rawPrefijo, { uppercase: false });

    const [result] = await pool.execute(
      'INSERT INTO categorias_documentos (nombre, prefijo, activo) VALUES (?, ?, TRUE)',
      [nombre, prefijo]
    );
    const [rows] = await pool.execute(
      'SELECT id, nombre, prefijo, activo FROM categorias_documentos WHERE id = ?',
      [result.insertId]
    );
    return res.status(201).json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function updateCategoria(req, res, next) {
  try {
    const id = Number(req.params.id);
    const nombre = normalizeNull(req.body.nombre);
    const rawPrefijo = normalizeNull(req.body.prefijo) || nombre;
    if (!nombre) {
      throw new AppError('El nombre de la categoría es obligatorio.', 400);
    }
    const prefijo = sanitizeIdentifier(rawPrefijo, { uppercase: false });

    const [result] = await pool.execute(
      'UPDATE categorias_documentos SET nombre = ?, prefijo = ? WHERE id = ?',
      [nombre, prefijo, id]
    );
    if (result.affectedRows === 0) {
      throw new AppError('Categoría no encontrada.', 404);
    }

    const [rows] = await pool.execute(
      'SELECT id, nombre, prefijo, activo FROM categorias_documentos WHERE id = ?',
      [id]
    );
    return res.json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function toggleCategoriaEstado(req, res, next) {
  try {
    const id = Number(req.params.id);
    const activo = Boolean(req.body.activo);

    const [result] = await pool.execute('UPDATE categorias_documentos SET activo = ? WHERE id = ?', [
      activo,
      id
    ]);
    if (result.affectedRows === 0) {
      throw new AppError('Categoría no encontrada.', 404);
    }
    return res.json({ ok: true, activo });
  } catch (err) {
    return next(err);
  }
}

async function deleteCategoria(req, res, next) {
  try {
    const id = Number(req.params.id);
    const [usage] = await pool.execute(
      'SELECT COUNT(*) AS total FROM documentos WHERE categoria_id = ?',
      [id]
    );
    if (usage[0].total > 0) {
      throw new AppError(
        'No se puede eliminar una categoría con documentos asociados. Desactívela en su lugar.',
        409
      );
    }

    const [result] = await pool.execute('DELETE FROM categorias_documentos WHERE id = ?', [id]);
    if (result.affectedRows === 0) {
      throw new AppError('Categoría no encontrada.', 404);
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listCategorias,
  createCategoria,
  updateCategoria,
  toggleCategoriaEstado,
  deleteCategoria
};
