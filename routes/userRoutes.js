const express = require('express');
const userController = require('../controllers/userController');
const authController = require('../controllers/authController');

const router = express.Router();

router.post('/signup', authController.signup);
router.post('/login', authController.login);
router.get('/logout', authController.logout);

router.post('/forgotpassword', authController.forgotpassword);
router.patch('/resetpassword/:token?', authController.resetPassword);

// Protect all routes after this middleware
router.use(authController.protect);

// protectDemoAccount runs first: the shared demo account
// cannot change its password, profile or deactivate itself
router.patch(
  '/updateMyPassword',
  authController.protectDemoAccount,
  authController.updatePassword
);
router.get('/me', userController.getMe, userController.getUser);
router.patch(
  '/updateMe',
  authController.protectDemoAccount,
  userController.uploadUserPhoto,
  userController.resizeUserPhoto,
  userController.updateMe
);
router.delete(
  '/deleteMe',
  authController.protectDemoAccount,
  userController.deleteMe
);

router.use(authController.restrictTo('admin'));

router
  .route('/')
  .get(userController.getAllUsers)
  .post(userController.createUser);

router
  .route('/:id')
  .get(userController.getUser)
  .patch(userController.updateUser)
  .delete(userController.deleteUser);

module.exports = router;
