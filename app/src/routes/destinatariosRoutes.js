const express = require('express');
const authenticate = require('../middlewares/auth');
const requireRole = require('../middlewares/roles');
const destinatariosController = require('../controllers/destinatariosController');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

router.get('/', destinatariosController.listDestinatarios);
router.post('/', destinatariosController.createDestinatario);
router.put('/:id', destinatariosController.updateDestinatario);
router.patch('/:id/estado', destinatariosController.toggleDestinatarioEstado);

module.exports = router;
