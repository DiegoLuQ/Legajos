CREATE DATABASE IF NOT EXISTS `legajos_operaciones`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `legajos_operaciones`;

CREATE TABLE IF NOT EXISTS `usuarios` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(120) NOT NULL,
  `email` VARCHAR(150) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `rol` ENUM('admin', 'digitador', 'lectura') NOT NULL DEFAULT 'digitador',
  `activo` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_usuarios_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `colegios` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(100) NOT NULL,
  `prefijo` VARCHAR(30) NOT NULL,
  `nombre_nomenclatura` VARCHAR(120) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_colegios_nombre` (`nombre`),
  UNIQUE KEY `uq_colegios_prefijo` (`prefijo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `proveedores` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(150) NOT NULL,
  `rut` VARCHAR(20) NULL,
  `telefono` VARCHAR(30) NULL,
  `email` VARCHAR(150) NULL,
  `activo` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_proveedores_rut` (`rut`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `categorias_documentos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(100) NOT NULL,
  `prefijo` VARCHAR(50) NOT NULL,
  `activo` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categorias_nombre` (`nombre`),
  UNIQUE KEY `uq_categorias_prefijo` (`prefijo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `legajos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `colegio_id` INT NOT NULL,
  `proveedor_id` INT NOT NULL,
  `usuario_id` INT NOT NULL,
  `numero_factura` VARCHAR(60) NULL,
  `fecha` DATE NOT NULL,
  `estado` ENUM('pendiente', 'completo') NOT NULL DEFAULT 'pendiente',
  `observaciones` TEXT NULL,
  `archivo_consolidado_nombre` VARCHAR(255) NULL,
  `archivo_consolidado_ruta` VARCHAR(500) NULL,
  `consolidado_peso_bytes` BIGINT NULL,
  `consolidado_updated_at` TIMESTAMP NULL,
  `consolidado_desactualizado` BOOLEAN NOT NULL DEFAULT FALSE,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_legajos_colegio_estado_fecha` (`colegio_id`, `estado`, `fecha`),
  KEY `idx_legajos_numero_factura` (`numero_factura`),
  CONSTRAINT `fk_legajos_colegio` FOREIGN KEY (`colegio_id`) REFERENCES `colegios` (`id`),
  CONSTRAINT `fk_legajos_proveedor` FOREIGN KEY (`proveedor_id`) REFERENCES `proveedores` (`id`),
  CONSTRAINT `fk_legajos_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `documentos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `legajo_id` INT NOT NULL,
  `categoria_id` INT NOT NULL,
  `nombre_original` VARCHAR(255) NOT NULL,
  `nombre_archivo_prefijado` VARCHAR(255) NOT NULL,
  `tipo_original` ENUM('pdf', 'imagen') NOT NULL,
  `ruta_archivo_optimizado` VARCHAR(500) NOT NULL,
  `ruta_pdf_para_union` VARCHAR(500) NOT NULL,
  `peso_original_bytes` BIGINT NOT NULL,
  `peso_optimizado_bytes` BIGINT NOT NULL,
  `orden` INT NOT NULL DEFAULT 0,
  `subido_por` INT NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_documentos_legajo_orden` (`legajo_id`, `orden`),
  CONSTRAINT `fk_documentos_legajo` FOREIGN KEY (`legajo_id`) REFERENCES `legajos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_documentos_categoria` FOREIGN KEY (`categoria_id`) REFERENCES `categorias_documentos` (`id`),
  CONSTRAINT `fk_documentos_usuario` FOREIGN KEY (`subido_por`) REFERENCES `usuarios` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `correo_grupos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(120) NOT NULL,
  `descripcion` VARCHAR(255) NULL,
  `activo` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_correo_grupos_nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `correo_destinatarios` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `grupo_id` INT NULL,
  `nombre` VARCHAR(120) NOT NULL,
  `email` VARCHAR(150) NOT NULL,
  `tipo` ENUM('TO', 'CC') NOT NULL DEFAULT 'TO',
  `activo` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_destinatario_grupo_email` (`grupo_id`, `email`),
  CONSTRAINT `fk_dest_grupo` FOREIGN KEY (`grupo_id`) REFERENCES `correo_grupos` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `legajo_envios` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `legajo_id` INT NOT NULL,
  `usuario_id` INT NOT NULL,
  `tipo_envio` ENUM('completo', 'parcial', 'individual') NOT NULL,
  `asunto` VARCHAR(255) NOT NULL,
  `cuerpo` TEXT NULL,
  `destinatarios_to` TEXT NOT NULL,
  `destinatarios_cc` TEXT NULL,
  `nombre_archivo_enviado` VARCHAR(255) NOT NULL,
  `peso_bytes` BIGINT NOT NULL DEFAULT 0,
  `estado` ENUM('enviado', 'error') NOT NULL,
  `error_detalle` TEXT NULL,
  `message_id` VARCHAR(255) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_legajo_envios_legajo` (`legajo_id`, `created_at`),
  CONSTRAINT `fk_legajo_envios_legajo` FOREIGN KEY (`legajo_id`) REFERENCES `legajos` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_legajo_envios_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `legajo_envio_documentos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `envio_id` INT NOT NULL,
  `documento_id` INT NULL,
  `nombre_documento` VARCHAR(255) NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_legajo_envio_docs_doc` (`documento_id`),
  CONSTRAINT `fk_led_envio` FOREIGN KEY (`envio_id`) REFERENCES `legajo_envios` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_led_doc` FOREIGN KEY (`documento_id`) REFERENCES `documentos` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `colegios` (`nombre`, `prefijo`, `nombre_nomenclatura`) VALUES
  ('Colegio Macaya', 'MACAYA', 'Colegio Macaya'),
  ('Colegio Diego Portales', 'DIEGO_PORTALES', 'Colegio Diego Portales');

INSERT IGNORE INTO `categorias_documentos` (`nombre`, `prefijo`) VALUES
  ('Factura', 'factura'),
  ('Orden de Compra', 'orden_de_compra'),
  ('Acta de Entrega', 'acta_entrega'),
  ('Cotización', 'cotizacion'),
  ('Requerimiento', 'requerimiento'),
  ('Evidencia Fotográfica', 'evidencia_fotografica'),
  ('Planificación', 'planificacion'),
  ('Otro Documento', 'otro');
