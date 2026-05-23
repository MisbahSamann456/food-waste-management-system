const express = require('express');
const { check } = require('express-validator');
const usersController = require('../controllers/user-controllers');
const foodController = require('../controllers/food-controller');
const Authenticate = require('../middleware/check-auth');
const router = express.Router();

// ─── Auth Routes ──────────────────────────────────────────────────────────────
router.post('/signup', [
    check('fullname').not().isEmpty(),
    check('email').normalizeEmail().isEmail(),
    check('password').isLength({ min: 3 })
  ], usersController.signup);

router.post('/login', usersController.login);
router.post('/reset-password', usersController.resetPassword);
router.post('/new-password', usersController.newPassword);

// ─── Admin Signup (secret code protected) ────────────────────────────────────
router.post('/admin-signup', [
    check('fullname').not().isEmpty(),
    check('email').normalizeEmail().isEmail(),
    check('password').isLength({ min: 3 })
  ], usersController.adminSignup);

// ─── Contact Us ───────────────────────────────────────────────────────────────
router.post('/contact', usersController.contactUs);

// ─── Profile Routes ───────────────────────────────────────────────────────────
router.post('/viewprofile', Authenticate, usersController.viewProfile);
router.post('/editprofile', Authenticate, usersController.editProfile);

// ─── Notifications ────────────────────────────────────────────────────────────
router.get('/notifications', Authenticate, usersController.getNotifications);
router.post('/notifications/mark-seen', Authenticate, usersController.markNotificationsSeen);
router.delete('/notifications/:id', Authenticate, usersController.deleteNotification);
router.post('/notifications/accept-request', Authenticate, usersController.acceptRequest);
router.post('/notifications/reject-request', Authenticate, usersController.rejectRequest);

// ─── Food Routes ──────────────────────────────────────────────────────────────
router.post('/donate', Authenticate, foodController.addfood);
router.get('/request', foodController.getFood);
router.delete('/deletefood', Authenticate, foodController.deletefood);
router.post('/viewfood', Authenticate, foodController.viewfood);
router.post('/acceptfood', Authenticate, foodController.acceptfood);
router.post('/viewdonatedfood', Authenticate, foodController.viewdonatedfood);
router.post('/viewreceivedfood', Authenticate, foodController.viewreceivedfood);
router.post('/openviewdonatefood', Authenticate, foodController.openviewdonatefood);
router.post('/openviewreceivedfood', Authenticate, foodController.openviewreceivedfood);
router.post('/receivedfood', Authenticate, foodController.receivedfood);
router.post('/cancelledfood', Authenticate, foodController.cancelledfood);
router.get('/contributors', foodController.contributors);
router.post('/editfood', Authenticate, foodController.editfood);
router.post('/acceptrequest', Authenticate, foodController.acceptrequest);
router.post('/rejectrequest', Authenticate, foodController.rejectrequest);
router.post('/submitrating', Authenticate, foodController.submitRating);
router.post('/contact', usersController.contactUs);

module.exports = router;