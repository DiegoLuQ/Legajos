const express = require('express');
const authenticate = require('../middlewares/auth');
const requireRole = require('../middlewares/roles');
const documentosController = require('../controllers/documentosController');

const router = express.Router();

router.get('/:docId/archivo', authenticate, documentosController.serveDocumentoArchivo);
router.delete('/:docId', authenticate, requireRole('admin', 'digitador'), documentosController.deleteDocumento);

module.exports = router;
