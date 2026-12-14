const express = require('express');
const authenticate = require('../middlewares/auth');
const requireRole = require('../middlewares/roles');
const proveedoresController = require('../controllers/proveedoresController');

const router = express.Router();

router.get('/', authenticate, proveedoresController.listProveedores);
router.post('/', authenticate, requireRole('admin', 'digitador'), proveedoresController.createProveedor);
router.put('/:id', authenticate, requireRole('admin', 'digitador'), proveedoresController.updateProveedor);
router.patch(
  '/:id/estado',
  authenticate,
  requireRole('admin', 'digitador'),
  proveedoresController.toggleProveedorEstado
);

module.exports = router;
