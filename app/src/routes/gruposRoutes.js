const express = require('express');
const authenticate = require('../middlewares/auth');
const requireRole = require('../middlewares/roles');
const destinatariosController = require('../controllers/destinatariosController');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

router.get('/', destinatariosController.listGrupos);
router.post('/', destinatariosController.createGrupo);
router.put('/:id', destinatariosController.updateGrupo);
router.patch('/:id/estado', destinatariosController.toggleGrupoEstado);

module.exports = router;
