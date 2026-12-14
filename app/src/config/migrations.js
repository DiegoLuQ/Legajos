const pool = require('./db');

/**
 * Ejecuta migraciones idempotentes para actualizar bases de datos existentes a Fase 2.
 */
async function runMigrations() {
  // 1. Agregar nombre_nomenclatura en colegios si no existe
  const [colCols] = await pool.execute(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'colegios' AND COLUMN_NAME = 'nombre_nomenclatura'`
  );
  if (colCols.length === 0) {
    await pool.execute(
      'ALTER TABLE `colegios` ADD COLUMN `nombre_nomenclatura` VARCHAR(120) NULL AFTER `prefijo`'
    );
    // 6. Ampliar tipo_envio en legajo_envios para soportar 'individual'
  const [tipoEnvioCols] = await pool.execute(
    `SELECT COLUMN_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'legajo_envios' AND COLUMN_NAME = 'tipo_envio'`
  );
  if (tipoEnvioCols.length > 0 && !String(tipoEnvioCols[0].COLUMN_TYPE).includes('individual')) {
    await pool.execute(
      "ALTER TABLE `legajo_envios` MODIFY COLUMN `tipo_envio` ENUM('completo', 'parcial', 'individual') NOT NULL"
    );
  }
}
  await pool.execute(
    'UPDATE `colegios` SET `nombre_nomenclatura` = `nombre` WHERE `nombre_nomenclatura` IS NULL'
  );

  // 2. Migrar estado 'en_proceso' -> 'pendiente' y restringir ENUM('pendiente', 'completo')
  const [estadoCols] = await pool.execute(
    `SELECT COLUMN_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'legajos' AND COLUMN_NAME = 'estado'`
  );
  if (estadoCols.length > 0 && String(estadoCols[0].COLUMN_TYPE).includes('en_proceso')) {
    await pool.execute("UPDATE `legajos` SET `estado` = 'pendiente' WHERE `estado` = 'en_proceso'");
    await pool.execute(
      "ALTER TABLE `legajos` MODIFY COLUMN `estado` ENUM('pendiente', 'completo') NOT NULL DEFAULT 'pendiente'"
    );
    // 6. Ampliar tipo_envio en legajo_envios para soportar 'individual'
  const [tipoEnvioCols] = await pool.execute(
    `SELECT COLUMN_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'legajo_envios' AND COLUMN_NAME = 'tipo_envio'`
  );
  if (tipoEnvioCols.length > 0 && !String(tipoEnvioCols[0].COLUMN_TYPE).includes('individual')) {
    await pool.execute(
      "ALTER TABLE `legajo_envios` MODIFY COLUMN `tipo_envio` ENUM('completo', 'parcial', 'individual') NOT NULL"
    );
  }
}

  // 3. Crear tabla correo_grupos
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS \`correo_grupos\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`nombre\` VARCHAR(120) NOT NULL,
      \`descripcion\` VARCHAR(255) NULL,
      \`activo\` BOOLEAN NOT NULL DEFAULT TRUE,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_correo_grupos_nombre\` (\`nombre\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 4. Crear tabla correo_destinatarios y asegurar columna grupo_id
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS \`correo_destinatarios\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`grupo_id\` INT NULL,
      \`nombre\` VARCHAR(120) NOT NULL,
      \`email\` VARCHAR(150) NOT NULL,
      \`tipo\` ENUM('TO', 'CC') NOT NULL DEFAULT 'TO',
      \`activo\` BOOLEAN NOT NULL DEFAULT TRUE,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_destinatario_grupo_email\` (\`grupo_id\`, \`email\`),
      CONSTRAINT \`fk_dest_grupo\` FOREIGN KEY (\`grupo_id\`) REFERENCES \`correo_grupos\` (\`id\`) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [destGrupoCol] = await pool.execute(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'correo_destinatarios' AND COLUMN_NAME = 'grupo_id'`
  );
  if (destGrupoCol.length === 0) {
    await pool.execute(
      'ALTER TABLE `correo_destinatarios` ADD COLUMN `grupo_id` INT NULL AFTER `id`'
    );
    await pool.execute(
      'ALTER TABLE `correo_destinatarios` ADD CONSTRAINT `fk_dest_grupo` FOREIGN KEY (`grupo_id`) REFERENCES `correo_grupos` (`id`) ON DELETE SET NULL'
    );
    const [oldIdx] = await pool.execute(
      `SELECT INDEX_NAME FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'correo_destinatarios' AND INDEX_NAME = 'uq_correo_destinatarios_email'`
    );
    if (oldIdx.length > 0) {
      await pool.execute('ALTER TABLE `correo_destinatarios` DROP INDEX `uq_correo_destinatarios_email`');
      // 6. Ampliar tipo_envio en legajo_envios para soportar 'individual'
  const [tipoEnvioCols] = await pool.execute(
    `SELECT COLUMN_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'legajo_envios' AND COLUMN_NAME = 'tipo_envio'`
  );
  if (tipoEnvioCols.length > 0 && !String(tipoEnvioCols[0].COLUMN_TYPE).includes('individual')) {
    await pool.execute(
      "ALTER TABLE `legajo_envios` MODIFY COLUMN `tipo_envio` ENUM('completo', 'parcial', 'individual') NOT NULL"
    );
  }
}
    await pool.execute(
      'ALTER TABLE `correo_destinatarios` ADD UNIQUE KEY `uq_destinatario_grupo_email` (`grupo_id`, `email`)'
    );
    // 6. Ampliar tipo_envio en legajo_envios para soportar 'individual'
  const [tipoEnvioCols] = await pool.execute(
    `SELECT COLUMN_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'legajo_envios' AND COLUMN_NAME = 'tipo_envio'`
  );
  if (tipoEnvioCols.length > 0 && !String(tipoEnvioCols[0].COLUMN_TYPE).includes('individual')) {
    await pool.execute(
      "ALTER TABLE `legajo_envios` MODIFY COLUMN `tipo_envio` ENUM('completo', 'parcial', 'individual') NOT NULL"
    );
  }
}

  // 4. Crear tabla legajo_envios
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS \`legajo_envios\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`legajo_id\` INT NOT NULL,
      \`usuario_id\` INT NOT NULL,
      \`tipo_envio\` ENUM('completo', 'parcial', 'individual') NOT NULL,
      \`asunto\` VARCHAR(255) NOT NULL,
      \`cuerpo\` TEXT NULL,
      \`destinatarios_to\` TEXT NOT NULL,
      \`destinatarios_cc\` TEXT NULL,
      \`nombre_archivo_enviado\` VARCHAR(255) NOT NULL,
      \`peso_bytes\` BIGINT NOT NULL DEFAULT 0,
      \`estado\` ENUM('enviado', 'error') NOT NULL,
      \`error_detalle\` TEXT NULL,
      \`message_id\` VARCHAR(255) NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_legajo_envios_legajo\` (\`legajo_id\`, \`created_at\`),
      CONSTRAINT \`fk_legajo_envios_legajo\` FOREIGN KEY (\`legajo_id\`) REFERENCES \`legajos\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_legajo_envios_usuario\` FOREIGN KEY (\`usuario_id\`) REFERENCES \`usuarios\` (\`id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 5. Crear tabla legajo_envio_documentos
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS \`legajo_envio_documentos\` (
      \`id\` INT NOT NULL AUTO_INCREMENT,
      \`envio_id\` INT NOT NULL,
      \`documento_id\` INT NULL,
      \`nombre_documento\` VARCHAR(255) NOT NULL,
      PRIMARY KEY (\`id\`),
      KEY \`idx_legajo_envio_docs_doc\` (\`documento_id\`),
      CONSTRAINT \`fk_led_envio\` FOREIGN KEY (\`envio_id\`) REFERENCES \`legajo_envios\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_led_doc\` FOREIGN KEY (\`documento_id\`) REFERENCES \`documentos\` (\`id\`) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  // 6. Ampliar tipo_envio en legajo_envios para soportar 'individual'
  const [tipoEnvioCols] = await pool.execute(
    `SELECT COLUMN_TYPE
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'legajo_envios' AND COLUMN_NAME = 'tipo_envio'`
  );
  if (tipoEnvioCols.length > 0 && !String(tipoEnvioCols[0].COLUMN_TYPE).includes('individual')) {
    await pool.execute(
      "ALTER TABLE `legajo_envios` MODIFY COLUMN `tipo_envio` ENUM('completo', 'parcial', 'individual') NOT NULL"
    );
  }
}

module.exports = { runMigrations };
