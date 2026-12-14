const express = require('express');
const authenticate = require('../middlewares/auth');
const requireRole = require('../middlewares/roles');
const usuariosController = require('../controllers/usuariosController');

const router = express.Router();

router.use(authenticate, requireRole('admin'));

router.get('/', usuariosController.listUsuarios);
router.post('/', usuariosController.createUsuario);
router.put('/:id', usuariosController.updateUsuario);
router.patch('/:id/password', usuariosController.resetPassword);
router.patch('/:id/estado', usuariosController.toggleUsuarioEstado);

module.exports = router;
