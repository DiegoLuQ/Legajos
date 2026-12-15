const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const env = require('./config/env');
const { runMigrations } = require('./config/migrations');
const { seedAdminUser } = require('./config/seed');
const { ensureBaseStorage } = require('./services/storageService');
const { getJobsForUser } = require('./services/jobQueueService');
const { errorHandler } = require('./middlewares/errorHandler');
const authenticate = require('./middlewares/auth');
const requireRole = require('./middlewares/roles');
const destinatariosController = require('./controllers/destinatariosController');

const authRoutes = require('./routes/authRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const colegiosRoutes = require('./routes/colegiosRoutes');
const proveedoresRoutes = require('./routes/proveedoresRoutes');
const categoriasRoutes = require('./routes/categoriasRoutes');
const usuariosRoutes = require('./routes/usuariosRoutes');
const legajosRoutes = require('./routes/legajosRoutes');
const documentosRoutes = require('./routes/documentosRoutes');
const destinatariosRoutes = require('./routes/destinatariosRoutes');
const gruposRoutes = require('./routes/gruposRoutes');

const app = express();
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'frame-ancestors': ["'self'"],
        'object-src': ["'self'"],
        'img-src': ["'self'", 'data:', 'blob:']
      }
    }
  })
);

app.use(cookieParser());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(express.static(path.join(__dirname, '../public')));

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/colegios', colegiosRoutes);
app.use('/api/proveedores', proveedoresRoutes);
app.use('/api/categorias', categoriasRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/legajos', legajosRoutes);
app.use('/api/documentos', documentosRoutes);
app.use('/api/admin/destinatarios', destinatariosRoutes);
app.use('/api/admin/grupos-correo', gruposRoutes);
app.get(
  '/api/destinatarios/activos',
  authenticate,
  requireRole('admin', 'digitador'),
  destinatariosController.listActiveDestinatarios
);

app.get('/api/jobs', authenticate, (req, res) => {
  res.json({ data: getJobsForUser(req.user.id) });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.use('/api/*', (req, res) => {
  res.status(404).json({ error: 'Endpoint no encontrado.' });
});

app.use(errorHandler);

async function start() {
  await ensureBaseStorage();
  await runMigrations();
  await seedAdminUser();

  app.listen(env.port, () => {
    console.log(`[Server] Legajos Operaciones escuchando en http://localhost:${env.port}`);
  });
}

start().catch((err) => {
  console.error('[Startup Error]', err);
  process.exit(1);
});
