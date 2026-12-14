const path = require('path');

/**
 * Elimina tildes/diacríticos y caracteres especiales de un nombre de archivo.
 */
function sanitizeFilename(originalName) {
  const base = path.basename(String(originalName || 'archivo'));
  const ext = path.extname(base).toLowerCase();
  const nameWithoutExt = base.slice(0, base.length - ext.length);

  const clean = nameWithoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);

  return `${clean || 'documento'}${ext.replace(/[^a-z0-9.]/g, '')}`;
}

/**
 * Convierte texto libre a identificador seguro (ej. PROVEEDOR_SANITIZADO o prefijo snake_case).
 */
function sanitizeIdentifier(text, { uppercase = true } = {}) {
  const normalized = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);

  const value = normalized || 'SIN_DATO';
  return uppercase ? value.toUpperCase() : value.toLowerCase();
}

/**
 * Convierte cadenas vacías o solo espacios a null.
 */
function normalizeNull(value) {
  if (value === undefined || value === null) return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

module.exports = {
  sanitizeFilename,
  sanitizeIdentifier,
  normalizeNull
};
