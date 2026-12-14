const bcrypt = require('bcrypt');
const pool = require('./db');
const env = require('./env');

/**
 * Crea el usuario administrador inicial si la tabla usuarios está vacía.
 */
async function seedAdminUser() {
  const [rows] = await pool.execute('SELECT COUNT(*) AS total FROM usuarios');
  if (rows[0].total > 0) {
    return;
  }

  const passwordHash = await bcrypt.hash(env.defaultAdminPassword, 10);
  await pool.execute(
    'INSERT INTO usuarios (nombre, email, password_hash, rol, activo) VALUES (?, ?, ?, ?, ?)',
    ['Administrador', env.defaultAdminEmail, passwordHash, 'admin', true]
  );
  console.log(`[Seed] Usuario admin inicial creado: ${env.defaultAdminEmail}`);
}

module.exports = { seedAdminUser };
