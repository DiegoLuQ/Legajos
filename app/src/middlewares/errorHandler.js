const multer = require('multer');
const env = require('../config/env');

class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Uno de los archivos supera el límite máximo de 25 MB.' });
    }
    if (err.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({ error: 'Se permite un máximo de 20 archivos por carga.' });
    }
    return res.status(400).json({ error: `Error al recibir archivos: ${err.message}` });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ error: err.message });
  }

  // Errores de MySQL frecuentes
  if (err && err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: 'Ya existe un registro con ese valor único.' });
  }
  if (err && err.code === 'ER_ROW_IS_REFERENCED_2') {
    return res.status(409).json({ error: 'No se puede eliminar porque tiene registros asociados.' });
  }

  console.error('[Error]', err);

  return res.status(500).json({
    error: env.isProd
      ? 'Ocurrió un error interno en el servidor.'
      : err.message || 'Ocurrió un error interno en el servidor.'
  });
}

module.exports = {
  AppError,
  errorHandler
};
