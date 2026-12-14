const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const env = require('../config/env');
const { AppError } = require('../middlewares/errorHandler');
const { normalizeNull } = require('../utils/sanitize');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function login(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      throw new AppError('Debe ingresar email y contraseña.', 400);
    }

    const [rows] = await pool.execute(
      'SELECT id, nombre, email, password_hash, rol, activo FROM usuarios WHERE email = ? LIMIT 1',
      [email]
    );

    if (rows.length === 0) {
      throw new AppError('Credenciales inválidas.', 401);
    }

    const user = rows[0];
    if (!user.activo) {
      throw new AppError('Usuario desactivado. Contacte al administrador.', 403);
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      throw new AppError('Credenciales inválidas.', 401);
    }

    const token = jwt.sign(
      { id: user.id, rol: user.rol },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn }
    );

    res.cookie('token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.isProd && process.env.COOKIE_SECURE === 'true',
      maxAge: 12 * 60 * 60 * 1000
    });

    return res.json({
      user: {
        id: user.id,
        nombre: user.nombre,
        email: user.email,
        rol: user.rol
      }
    });
  } catch (err) {
    return next(err);
  }
}

function logout(req, res) {
  res.clearCookie('token', {
    httpOnly: true,
    sameSite: 'lax'
  });
  return res.json({ ok: true });
}

function me(req, res) {
  return res.json({ user: req.user });
}

async function updateMe(req, res, next) {
  try {
    const nombre = normalizeNull(req.body.nombre);
    const email = normalizeNull(req.body.email)?.toLowerCase();
    const currentPassword = String(req.body.current_password || '');
    const newPassword = String(req.body.new_password || '');

    if (!nombre || !email || !EMAIL_REGEX.test(email)) {
      throw new AppError('Debe ingresar un nombre y un correo electrónico válido.', 400);
    }

    if (newPassword) {
      if (newPassword.length < 6) {
        throw new AppError('La nueva contraseña debe tener al menos 6 caracteres.', 400);
      }
      if (!currentPassword) {
        throw new AppError('Debe ingresar su contraseña actual para cambiarla.', 400);
      }

      const [rows] = await pool.execute(
        'SELECT password_hash FROM usuarios WHERE id = ? LIMIT 1',
        [req.user.id]
      );
      if (rows.length === 0) {
        throw new AppError('Usuario no encontrado.', 404);
      }
      const valid = await bcrypt.compare(currentPassword, rows[0].password_hash);
      if (!valid) {
        throw new AppError('La contraseña actual es incorrecta.', 401);
      }

      const newHash = await bcrypt.hash(newPassword, 10);
      await pool.execute(
        'UPDATE usuarios SET nombre = ?, email = ?, password_hash = ? WHERE id = ?',
        [nombre, email, newHash, req.user.id]
      );
    } else {
      await pool.execute('UPDATE usuarios SET nombre = ?, email = ? WHERE id = ?', [
        nombre,
        email,
        req.user.id
      ]);
    }

    return res.json({
      user: {
        id: req.user.id,
        nombre,
        email,
        rol: req.user.rol
      }
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  login,
  logout,
  me,
  updateMe
};
