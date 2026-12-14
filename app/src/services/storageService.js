const fs = require('fs/promises');
const path = require('path');
const env = require('../config/env');
const { AppError } = require('../middlewares/errorHandler');

/**
 * Asegura que una ruta resuelta esté estrictamente dentro de env.storagePath.
 */
function resolveSafeStoragePath(targetPath) {
  const base = path.resolve(env.storagePath);
  const resolved = path.isAbsolute(targetPath)
    ? path.resolve(targetPath)
    : path.resolve(base, targetPath);

  const baseWithSep = base.endsWith(path.sep) ? base : base + path.sep;
  if (resolved !== base && !resolved.startsWith(baseWithSep)) {
    throw new AppError('Acceso a ruta de almacenamiento no permitido.', 403);
  }
  return resolved;
}

function toRelativeStoragePath(absolutePath) {
  const base = path.resolve(env.storagePath);
  const resolved = resolveSafeStoragePath(absolutePath);
  return path.relative(base, resolved).split(path.sep).join('/');
}

async function ensureBaseStorage() {
  await fs.mkdir(env.storagePath, { recursive: true });
}

async function ensureLegajoDirs(legajoId) {
  const idStr = String(Number(legajoId));
  const legajoDir = resolveSafeStoragePath(path.join(env.storagePath, idStr));
  const docsDir = resolveSafeStoragePath(path.join(legajoDir, 'docs'));
  const consolidadoDir = resolveSafeStoragePath(path.join(legajoDir, 'consolidado'));

  await fs.mkdir(docsDir, { recursive: true });
  await fs.mkdir(consolidadoDir, { recursive: true });

  return { legajoDir, docsDir, consolidadoDir };
}

async function deleteFileIfExists(storedPath) {
  if (!storedPath) return;
  const absPath = resolveSafeStoragePath(storedPath);
  try {
    await fs.unlink(absPath);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
}

async function deleteLegajoDirectory(legajoId) {
  const idStr = String(Number(legajoId));
  const legajoDir = resolveSafeStoragePath(path.join(env.storagePath, idStr));
  await fs.rm(legajoDir, { recursive: true, force: true });
}

module.exports = {
  resolveSafeStoragePath,
  toRelativeStoragePath,
  ensureBaseStorage,
  ensureLegajoDirs,
  deleteFileIfExists,
  deleteLegajoDirectory
};
