const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { AppError } = require('../middlewares/errorHandler');
const { normalizeNull } = require('../utils/sanitize');

const VALID_ROLES = new Set(['admin', 'digitador', 'lectura']);

async function listUsuarios(req, res, next) {
  try {
    const [rows] = await pool.execute(
      'SELECT id, nombre, email, rol, activo, created_at FROM usuarios ORDER BY id ASC'
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
}

async function createUsuario(req, res, next) {
  try {
    const nombre = normalizeNull(req.body.nombre);
    const email = normalizeNull(req.body.email)?.toLowerCase();
    const password = String(req.body.password || '');
    const rol = String(req.body.rol || 'digitador');

    if (!nombre || !email || password.length < 6) {
      throw new AppError('Nombre, email válido y contraseña (mín. 6 caracteres) son obligatorios.', 400);
    }
    if (!VALID_ROLES.has(rol)) {
      throw new AppError('Rol inválido.', 400);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute(
      'INSERT INTO usuarios (nombre, email, password_hash, rol, activo) VALUES (?, ?, ?, ?, TRUE)',
      [nombre, email, passwordHash, rol]
    );

    const [rows] = await pool.execute(
      'SELECT id, nombre, email, rol, activo, created_at FROM usuarios WHERE id = ?',
      [result.insertId]
    );
    return res.status(201).json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function updateUsuario(req, res, next) {
  try {
    const id = Number(req.params.id);
    const nombre = normalizeNull(req.body.nombre);
    const email = normalizeNull(req.body.email)?.toLowerCase();
    const rol = String(req.body.rol || '');

    if (!nombre || !email || !VALID_ROLES.has(rol)) {
      throw new AppError('Datos de usuario inválidos.', 400);
    }

    if (id === req.user.id && rol !== 'admin') {
      throw new AppError('No puedes quitarte tu propio rol de administrador.', 400);
    }

    const [result] = await pool.execute(
      'UPDATE usuarios SET nombre = ?, email = ?, rol = ? WHERE id = ?',
      [nombre, email, rol, id]
    );
    if (result.affectedRows === 0) {
      throw new AppError('Usuario no encontrado.', 404);
    }

    const [rows] = await pool.execute(
      'SELECT id, nombre, email, rol, activo, created_at FROM usuarios WHERE id = ?',
      [id]
    );
    return res.json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    const id = Number(req.params.id);
    const password = String(req.body.password || '');
    if (password.length < 6) {
      throw new AppError('La contraseña debe tener al menos 6 caracteres.', 400);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute('UPDATE usuarios SET password_hash = ? WHERE id = ?', [
      passwordHash,
      id
    ]);
    if (result.affectedRows === 0) {
      throw new AppError('Usuario no encontrado.', 404);
    }
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
}

async function toggleUsuarioEstado(req, res, next) {
  try {
    const id = Number(req.params.id);
    const activo = Boolean(req.body.activo);

    if (id === req.user.id && !activo) {
      throw new AppError('No puedes desactivar tu propia cuenta.', 400);
    }

    const [result] = await pool.execute('UPDATE usuarios SET activo = ? WHERE id = ?', [activo, id]);
    if (result.affectedRows === 0) {
      throw new AppError('Usuario no encontrado.', 404);
    }
    return res.json({ ok: true, activo });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listUsuarios,
  createUsuario,
  updateUsuario,
  resetPassword,
  toggleUsuarioEstado
};
