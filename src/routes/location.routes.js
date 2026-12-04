const express = require('express');
const router = express.Router();
const locationController = require('../controllers/location.controller');
const { requireAuth } = require('../middleware/auth.middleware');

// Logged-in users only, so strangers can't use up our LocationIQ quota
router.get('/search', requireAuth, locationController.searchLocation);

module.exports = router;