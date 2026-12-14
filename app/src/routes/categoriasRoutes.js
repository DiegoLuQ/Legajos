const express = require('express');
const authenticate = require('../middlewares/auth');
const requireRole = require('../middlewares/roles');
const categoriasController = require('../controllers/categoriasController');

const router = express.Router();

router.get('/', authenticate, categoriasController.listCategorias);
router.post('/', authenticate, requireRole('admin', 'digitador'), categoriasController.createCategoria);
router.put('/:id', authenticate, requireRole('admin', 'digitador'), categoriasController.updateCategoria);
router.patch(
  '/:id/estado',
  authenticate,
  requireRole('admin', 'digitador'),
  categoriasController.toggleCategoriaEstado
);
router.delete('/:id', authenticate, requireRole('admin', 'digitador'), categoriasController.deleteCategoria);

module.exports = router;
