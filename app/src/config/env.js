const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'root_password',
    database: process.env.DB_NAME || 'legajos_operaciones'
  },
  jwtSecret: process.env.JWT_SECRET || 'legajos_operaciones_dev_secret_key_2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  defaultAdminEmail: process.env.DEFAULT_ADMIN_EMAIL || 'admin@colegios.cl',
  defaultAdminPassword: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin1234!',
  storagePath: process.env.STORAGE_PATH
    ? path.resolve(process.env.STORAGE_PATH)
    : path.resolve(__dirname, '../../../storage/legajos'),
  gsBin: process.env.GS_BIN || (process.platform === 'win32' ? 'gswin64c' : 'gs'),
  smtp: {
    host: process.env.SMTP_HOST || process.env.SMTP_SERVER || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 465,
    secure: process.env.SMTP_SECURE !== undefined ? process.env.SMTP_SECURE === 'true' : true,
    fromName: process.env.SMTP_FROM_NAME || 'Sistema de Legajos FACEL',
    maxAttachmentMb: Number(process.env.MAIL_MAX_ATTACHMENT_MB) || 18,
    defaultSender: {
      user: process.env.SENDER_EMAIL || process.env.SMTP_USER || '',
      pass: process.env.SENDER_PASSWORD || process.env.SMTP_PASS || ''
    },
    dpSender: {
      user: process.env.DP_SENDER_EMAIL || '',
      pass: process.env.DP_SENDER_PASSWORD || ''
    }
  }
};

module.exports = env;
