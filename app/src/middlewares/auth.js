const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const env = require('../config/env');

async function authenticate(req, res, next) {
  try {
    const token = req.cookies && req.cookies.token;
    if (!token) {
      return res.status(401).json({ error: 'Sesión no iniciada.' });
    }

    const payload = jwt.verify(token, env.jwtSecret);
    const [rows] = await pool.execute(
      'SELECT id, nombre, email, rol, activo FROM usuarios WHERE id = ? LIMIT 1',
      [payload.id]
    );

    if (rows.length === 0 || !rows[0].activo) {
      return res.status(401).json({ error: 'Usuario inválido o desactivado.' });
    }

    req.user = {
      id: rows[0].id,
      nombre: rows[0].nombre,
      email: rows[0].email,
      rol: rows[0].rol
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Sesión expirada o inválida.' });
  }
}

module.exports = authenticate;
