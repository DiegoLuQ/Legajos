const express = require('express');
const authenticate = require('../middlewares/auth');
const colegiosController = require('../controllers/colegiosController');

const router = express.Router();

router.get('/', authenticate, colegiosController.listColegios);

module.exports = router;
