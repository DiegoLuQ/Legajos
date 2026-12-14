const fs = require('fs/promises');
const nodemailer = require('nodemailer');
const env = require('../config/env');
const { AppError } = require('../middlewares/errorHandler');

/**
 * Selecciona la cuenta remitente SMTP según el colegio del legajo.
 */
function getSenderForColegio(colegioPrefijo) {
  const prefijo = String(colegioPrefijo || '').toUpperCase();
  if (prefijo === 'DIEGO_PORTALES' && env.smtp.dpSender.user && env.smtp.dpSender.pass) {
    return env.smtp.dpSender;
  }
  return env.smtp.defaultSender;
}

/**
 * Envía un correo con un único PDF adjunto validando peso máximo antes de conectar a SMTP.
 */
async function sendLegajoMail({
  colegioPrefijo,
  to,
  cc = [],
  subject,
  bodyText,
  attachmentPath,
  attachmentFilename
}) {
  const sender = getSenderForColegio(colegioPrefijo);
  if (!sender.user || !sender.pass) {
    throw new AppError(
      'Las credenciales SMTP para este colegio no están configuradas en el servidor.',
      500
    );
  }

  const stat = await fs.stat(attachmentPath);
  const maxBytes = env.smtp.maxAttachmentMb * 1024 * 1024;
  if (stat.size > maxBytes) {
    const sizeMb = (stat.size / (1024 * 1024)).toFixed(2);
    throw new AppError(
      `El archivo adjunto pesa ${sizeMb} MB y supera el límite seguro de ${env.smtp.maxAttachmentMb} MB para Gmail Workspace.`,
      400
    );
  }

  const transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: {
      user: sender.user,
      pass: sender.pass
    },
    connectionTimeout: 20000,
    greetingTimeout: 20000,
    socketTimeout: 60000
  });

  const info = await transporter.sendMail({
    from: `"${env.smtp.fromName}" <${sender.user}>`,
    to: to.join(', '),
    cc: cc.length > 0 ? cc.join(', ') : undefined,
    subject,
    text: bodyText || `Adjunto legajo documental: ${subject}`,
    attachments: [
      {
        filename: attachmentFilename,
        path: attachmentPath,
        contentType: 'application/pdf'
      }
    ]
  });

  return {
    messageId: info.messageId || null,
    sizeBytes: stat.size,
    senderEmail: sender.user
  };
}

module.exports = {
  getSenderForColegio,
  sendLegajoMail
};
