const express = require('express');
const authenticate = require('../middlewares/auth');
const requireRole = require('../middlewares/roles');
const upload = require('../config/multer');
const legajosController = require('../controllers/legajosController');
const documentosController = require('../controllers/documentosController');
const enviosController = require('../controllers/enviosController');

const router = express.Router();

router.post(
  '/carga-masiva',
  authenticate,
  requireRole('admin', 'digitador'),
  upload.array('archivos', 20),
  legajosController.cargaMasivaLegajos
);
router.post(
  '/enviar-lote',
  authenticate,
  requireRole('admin', 'digitador'),
  enviosController.enviarLoteLegajos
);

router.get('/', authenticate, legajosController.listLegajos);
router.get('/:id', authenticate, legajosController.getLegajoById);
router.post('/', authenticate, requireRole('admin', 'digitador'), legajosController.createLegajo);
router.put('/:id', authenticate, requireRole('admin', 'digitador'), legajosController.updateLegajo);
router.patch(
  '/:id/estado',
  authenticate,
  requireRole('admin', 'digitador'),
  legajosController.updateLegajoEstado
);
router.delete('/:id', authenticate, requireRole('admin', 'digitador'), legajosController.deleteLegajo);

router.post(
  '/:id/documentos',
  authenticate,
  requireRole('admin', 'digitador'),
  upload.array('archivos', 20),
  documentosController.uploadDocumentos
);

router.post(
  '/:id/consolidar',
  authenticate,
  requireRole('admin', 'digitador'),
  legajosController.consolidateLegajo
);
router.get('/:id/consolidado', authenticate, legajosController.serveConsolidado);

router.get('/:id/envios', authenticate, enviosController.listEnviosLegajo);
router.post(
  '/:id/enviar-correo',
  authenticate,
  requireRole('admin', 'digitador'),
  enviosController.enviarCorreoLegajo
);

module.exports = router;
