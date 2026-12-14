const pool = require('../config/db');
const { AppError } = require('../middlewares/errorHandler');
const { normalizeNull } = require('../utils/sanitize');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function listGrupos(req, res, next) {
  try {
    const [rows] = await pool.execute(`
      SELECT
        g.id,
        g.nombre,
        g.descripcion,
        g.activo,
        g.created_at,
        COUNT(d.id) AS total_destinatarios
      FROM correo_grupos g
      LEFT JOIN correo_destinatarios d ON d.grupo_id = g.id AND d.activo = TRUE
      GROUP BY g.id, g.nombre, g.descripcion, g.activo, g.created_at
      ORDER BY g.nombre ASC
    `);
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
}

async function createGrupo(req, res, next) {
  try {
    const nombre = normalizeNull(req.body.nombre);
    const descripcion = normalizeNull(req.body.descripcion);
    if (!nombre) {
      throw new AppError('El nombre del grupo es obligatorio.', 400);
    }

    const [result] = await pool.execute(
      'INSERT INTO correo_grupos (nombre, descripcion, activo) VALUES (?, ?, TRUE)',
      [nombre, descripcion]
    );
    const [rows] = await pool.execute('SELECT * FROM correo_grupos WHERE id = ?', [result.insertId]);
    return res.status(201).json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function updateGrupo(req, res, next) {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const nombre = normalizeNull(req.body.nombre);
    const descripcion = normalizeNull(req.body.descripcion);
    if (!nombre) {
      throw new AppError('El nombre del grupo es obligatorio.', 400);
    }

    const [result] = await pool.execute(
      'UPDATE correo_grupos SET nombre = ?, descripcion = ? WHERE id = ?',
      [nombre, descripcion, id]
    );
    if (result.affectedRows === 0) {
      throw new AppError('Grupo no encontrado.', 404);
    }
    const [rows] = await pool.execute('SELECT * FROM correo_grupos WHERE id = ?', [id]);
    return res.json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function toggleGrupoEstado(req, res, next) {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const activo = Boolean(req.body.activo);
    const [result] = await pool.execute('UPDATE correo_grupos SET activo = ? WHERE id = ?', [
      activo,
      id
    ]);
    if (result.affectedRows === 0) {
      throw new AppError('Grupo no encontrado.', 404);
    }
    return res.json({ ok: true, activo });
  } catch (err) {
    return next(err);
  }
}

async function listDestinatarios(req, res, next) {
  try {
    const grupoId = Number.parseInt(req.query.grupo_id, 10) || null;
    const where = grupoId ? 'WHERE d.grupo_id = ?' : '';
    const params = grupoId ? [grupoId] : [];

    const [rows] = await pool.execute(
      `SELECT
        d.id,
        d.grupo_id,
        g.nombre AS grupo_nombre,
        d.nombre,
        d.email,
        d.tipo,
        d.activo,
        d.created_at
      FROM correo_destinatarios d
      LEFT JOIN correo_grupos g ON g.id = d.grupo_id
      ${where}
      ORDER BY g.nombre ASC, d.tipo ASC, d.nombre ASC`,
      params
    );
    return res.json({ data: rows });
  } catch (err) {
    return next(err);
  }
}

async function listActiveDestinatarios(req, res, next) {
  try {
    const [grupos] = await pool.execute(
      'SELECT id, nombre, descripcion FROM correo_grupos WHERE activo = TRUE ORDER BY nombre ASC'
    );
    const [dests] = await pool.execute(
      `SELECT
        d.id,
        d.grupo_id,
        g.nombre AS grupo_nombre,
        d.nombre,
        d.email,
        d.tipo
      FROM correo_destinatarios d
      LEFT JOIN correo_grupos g ON g.id = d.grupo_id
      WHERE d.activo = TRUE AND (d.grupo_id IS NULL OR g.activo = TRUE)
      ORDER BY d.tipo ASC, d.nombre ASC`
    );

    const gruposConMiembros = grupos.map((g) => ({
      ...g,
      destinatarios: dests.filter((d) => d.grupo_id === g.id)
    }));

    return res.json({
      data: dests,
      grupos: gruposConMiembros,
      sin_grupo: dests.filter((d) => !d.grupo_id)
    });
  } catch (err) {
    return next(err);
  }
}

async function createDestinatario(req, res, next) {
  try {
    const nombre = normalizeNull(req.body.nombre);
    const email = normalizeNull(req.body.email)?.toLowerCase();
    const tipo = req.body.tipo === 'CC' ? 'CC' : 'TO';
    const grupoId = req.body.grupo_id ? Number.parseInt(req.body.grupo_id, 10) : null;

    if (!nombre || !email || !EMAIL_REGEX.test(email)) {
      throw new AppError('Debe ingresar un nombre y un correo electrónico válido.', 400);
    }

    const [result] = await pool.execute(
      'INSERT INTO correo_destinatarios (grupo_id, nombre, email, tipo, activo) VALUES (?, ?, ?, ?, TRUE)',
      [grupoId, nombre, email, tipo]
    );
    const [rows] = await pool.execute(
      `SELECT d.id, d.grupo_id, g.nombre AS grupo_nombre, d.nombre, d.email, d.tipo, d.activo, d.created_at
       FROM correo_destinatarios d
       LEFT JOIN correo_grupos g ON g.id = d.grupo_id
       WHERE d.id = ?`,
      [result.insertId]
    );
    return res.status(201).json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function updateDestinatario(req, res, next) {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const nombre = normalizeNull(req.body.nombre);
    const email = normalizeNull(req.body.email)?.toLowerCase();
    const tipo = req.body.tipo === 'CC' ? 'CC' : 'TO';
    const grupoId = req.body.grupo_id ? Number.parseInt(req.body.grupo_id, 10) : null;

    if (!nombre || !email || !EMAIL_REGEX.test(email)) {
      throw new AppError('Debe ingresar un nombre y un correo electrónico válido.', 400);
    }

    const [result] = await pool.execute(
      'UPDATE correo_destinatarios SET grupo_id = ?, nombre = ?, email = ?, tipo = ? WHERE id = ?',
      [grupoId, nombre, email, tipo, id]
    );
    if (result.affectedRows === 0) {
      throw new AppError('Destinatario no encontrado.', 404);
    }
    const [rows] = await pool.execute(
      `SELECT d.id, d.grupo_id, g.nombre AS grupo_nombre, d.nombre, d.email, d.tipo, d.activo, d.created_at
       FROM correo_destinatarios d
       LEFT JOIN correo_grupos g ON g.id = d.grupo_id
       WHERE d.id = ?`,
      [id]
    );
    return res.json({ data: rows[0] });
  } catch (err) {
    return next(err);
  }
}

async function toggleDestinatarioEstado(req, res, next) {
  try {
    const id = Number.parseInt(req.params.id, 10);
    const activo = Boolean(req.body.activo);

    const [result] = await pool.execute(
      'UPDATE correo_destinatarios SET activo = ? WHERE id = ?',
      [activo, id]
    );
    if (result.affectedRows === 0) {
      throw new AppError('Destinatario no encontrado.', 404);
    }
    return res.json({ ok: true, activo });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listGrupos,
  createGrupo,
  updateGrupo,
  toggleGrupoEstado,
  listDestinatarios,
  listActiveDestinatarios,
  createDestinatario,
  updateDestinatario,
  toggleDestinatarioEstado
};
