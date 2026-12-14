const pool = require('../config/db');
const { AppError } = require('../middlewares/errorHandler');
const { normalizeNull } = require('../utils/sanitize');

async function listProveedores(req, res, next) {
  try {
    const search = normalizeNull(req.query.search);
    const onlyActive = req.query.activos === '1' || req.query.activos === 'true';

    const conditions = [];
    const params = [];

    if (onlyActive) {
      conditions.push('activo = TRUE');
    }
    if (search) {
      conditions.push('(nombre LIKE ? OR rut LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.execute(
      `SELECT id, nombre, rut, telefono, email, activo, created_at FROM proveedores ${where} ORDER BY nombre ASC`,
      params
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
}

async function createProveedor(req, res, next) {
  try {
    const nombre = normalizeNull(req.body.nombre);
    const rut = normalizeNull(req.body.rut);
    const telefono = normalizeNull(req.body.telefono);
    const email = normalizeNull(req.body.email);

    if (!nombre) {
      throw new AppError('El nombre del proveedor es obligatorio.', 400);
    }

    const [result] = await pool.execute(
      'INSERT INTO proveedores (nombre, rut, telefono, email, activo) VALUES (?, ?, ?, ?, TRUE)',
      [nombre, rut, telefono, email]
    );

    const [rows] = await pool.execute(
      'SELECT id, nombre, rut, telefono, email, activo FROM proveedores WHERE id = ?',
      [result.insertId]
    );

    return res.status(201).json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function updateProveedor(req, res, next) {
  try {
    const id = Number(req.params.id);
    const nombre = normalizeNull(req.body.nombre);
    const rut = normalizeNull(req.body.rut);
    const telefono = normalizeNull(req.body.telefono);
    const email = normalizeNull(req.body.email);

    if (!nombre) {
      throw new AppError('El nombre del proveedor es obligatorio.', 400);
    }

    const [result] = await pool.execute(
      'UPDATE proveedores SET nombre = ?, rut = ?, telefono = ?, email = ? WHERE id = ?',
      [nombre, rut, telefono, email, id]
    );

    if (result.affectedRows === 0) {
      throw new AppError('Proveedor no encontrado.', 404);
    }

    const [rows] = await pool.execute(
      'SELECT id, nombre, rut, telefono, email, activo FROM proveedores WHERE id = ?',
      [id]
    );

    return res.json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function toggleProveedorEstado(req, res, next) {
  try {
    const id = Number(req.params.id);
    const activo = Boolean(req.body.activo);

    const [result] = await pool.execute('UPDATE proveedores SET activo = ? WHERE id = ?', [activo, id]);
    if (result.affectedRows === 0) {
      throw new AppError('Proveedor no encontrado.', 404);
    }

    return res.json({ ok: true, activo });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listProveedores,
  createProveedor,
  updateProveedor,
  toggleProveedorEstado
};
