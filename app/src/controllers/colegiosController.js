const pool = require('../config/db');

async function listColegios(req, res, next) {
  try {
    const [rows] = await pool.execute('SELECT id, nombre, prefijo FROM colegios ORDER BY id');
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
}

module.exports = { listColegios };
