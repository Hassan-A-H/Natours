const express = require('express');
const viewsController = require('../controllers/viewsController');
const authController = require('../controllers/authController');
const bookingController = require('../controllers/bookingController');

const router = express.Router();

router.get(
  '/',
  bookingController.createBookingCheckout,
  authController.isLoggedIn,
  viewsController.getOverview
);
router.get('/tour/:slug', authController.isLoggedIn, viewsController.getTour);
router.get('/login', authController.isLoggedIn, viewsController.getLoginForm);
function recoveryForm(reset) {
  return (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    res.render('recovery', {
      reset,
      title: reset ? 'Choose a new password' : 'Forgot your password?'
    });
  };
}
router.get('/forgot-password', recoveryForm(false));
router.get('/reset-password', recoveryForm(true));
router.get('/signup', viewsController.getSignUpForm);
router.get('/me', authController.protect, viewsController.getAccount);
router.post(
  '/submit-user-data',
  authController.protect,
  authController.protectDemoAccount,
  viewsController.updateUserData
);
router.get('/my-tours', authController.protect, viewsController.getMyTours);

module.exports = router;
