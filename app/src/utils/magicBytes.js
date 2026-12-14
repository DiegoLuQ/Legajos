const fs = require('fs/promises');
const path = require('path');

/**
 * Lee los primeros bytes de un archivo para validar su firma binaria (magic bytes).
 * Retorna 'pdf', 'jpg', 'png' o null si no coincide.
 */
async function detectFileMagicType(filePath) {
  const handle = await fs.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(8);
    const { bytesRead } = await handle.read(buffer, 0, 8, 0);
    if (bytesRead < 3) return null;

    // PDF: %PDF-
    if (
      bytesRead >= 5 &&
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46 &&
      buffer[4] === 0x2d
    ) {
      return 'pdf';
    }

    // JPEG: FF D8 FF
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return 'jpg';
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytesRead >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    ) {
      return 'png';
    }

    return null;
  } finally {
    await handle.close();
  }
}

/**
 * Valida que la extensión del archivo coincida con su firma mágica real.
 */
async function validateUploadedFile(filePath, originalName) {
  const ext = path.extname(String(originalName || '')).toLowerCase();
  const magic = await detectFileMagicType(filePath);
  if (!magic) return null;

  if (magic === 'pdf' && ext === '.pdf') return 'pdf';
  if (magic === 'jpg' && (ext === '.jpg' || ext === '.jpeg')) return 'imagen';
  if (magic === 'png' && ext === '.png') return 'imagen';

  return null;
}

module.exports = {
  detectFileMagicType,
  validateUploadedFile
};
