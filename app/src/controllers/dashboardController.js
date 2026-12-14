const pool = require('../config/db');

async function getDashboard(req, res, next) {
  try {
    const [kpiRows] = await pool.execute(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN estado = 'pendiente' THEN 1 ELSE 0 END) AS pendientes,
        SUM(CASE WHEN estado = 'completo' THEN 1 ELSE 0 END) AS completos
      FROM legajos
    `);

    const [colegioRows] = await pool.execute(`
      SELECT
        c.id,
        c.nombre,
        c.prefijo,
        COUNT(l.id) AS total_legajos
      FROM colegios c
      LEFT JOIN legajos l ON l.colegio_id = c.id
      GROUP BY c.id, c.nombre, c.prefijo
      ORDER BY c.id
    `);

    const [recientes] = await pool.execute(`
      SELECT
        l.id,
        l.fecha,
        l.numero_factura,
        l.estado,
        l.archivo_consolidado_nombre,
        l.consolidado_desactualizado,
        l.updated_at,
        c.nombre AS colegio_nombre,
        c.prefijo AS colegio_prefijo,
        p.nombre AS proveedor_nombre,
        u.nombre AS usuario_nombre,
        (SELECT COUNT(*) FROM documentos d WHERE d.legajo_id = l.id) AS total_docs
      FROM legajos l
      INNER JOIN colegios c ON c.id = l.colegio_id
      INNER JOIN proveedores p ON p.id = l.proveedor_id
      INNER JOIN usuarios u ON u.id = l.usuario_id
      ORDER BY l.updated_at DESC, l.id DESC
      LIMIT 10
    `);

    const kpis = kpiRows[0] || {};
    return res.json({
      kpis: {
        total: Number(kpis.total || 0),
        pendientes: Number(kpis.pendientes || 0),
        completos: Number(kpis.completos || 0)
      },
      porColegio: colegioRows.map((r) => ({
        id: r.id,
        nombre: r.nombre,
        prefijo: r.prefijo,
        total_legajos: Number(r.total_legajos || 0)
      })),
      recientes
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = { getDashboard };
