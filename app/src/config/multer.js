const os = require('os');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { AppError } = require('../middlewares/errorHandler');

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.jpg', '.jpeg', '.png']);
const ALLOWED_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, os.tmpdir());
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const randomId = crypto.randomBytes(12).toString('hex');
    cb(null, `legajo_upload_${Date.now()}_${randomId}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB por archivo
    files: 20
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMES.has(file.mimetype)) {
      return cb(new AppError('Solo se permiten archivos PDF, JPG, JPEG o PNG.', 400));
    }
    return cb(null, true);
  }
});

module.exports = upload;
