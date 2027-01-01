const { presentTour } = require('../utils/catalogue');
const Tour = require('../models/tourModel');
const User = require('../models/userModel');
const Booking = require('../models/bookingModel');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');

exports.getOverview = catchAsync(async (req, res) => {
  // 1) Get our data from collection
  const tours = await Tour.find();
  // 2) Build template
  // 3) Render that template using tour data from 1)

  res.status(200).render('overview', {
    title: 'All Tours',
    tours: tours.map(tour => presentTour(tour))
  });
});

exports.getTour = catchAsync(async (req, res, next) => {
  // 1) Get the data for the requested tour
  const tour = await Tour.findOne({ slug: req.params.slug }).populate({
    path: 'reviews',
    select: 'review rating user'
  });
  // 2) build template
  // 3) Render that template using tour data
  if (!tour) {
    return next(new AppError('No tour found with that name', 404));
  }

  res.status(200).render('tour', {
    title: `${tour.name} Tour`,
    tour: presentTour(tour)
  });
});

exports.getLoginForm = catchAsync(async (req, res) => {
  // 1) Already logged in users do not need the login form again
  if (res.locals.user) return res.redirect('/');

  // 2) Render the login form for guests
  res.status(200).render('login', {
    title: 'Log into your account'
  });
});

exports.getSignUpForm = catchAsync(async (req, res) => {
  // 1) Already logged in users do not need the signup form again
  if (res.locals.user) return res.redirect('/');

  // 2) Render the signup form for guests
  res.status(200).render('signup', {
    title: 'Create your account'
  });
});

exports.getAccount = (req, res) => {
  res.status(200).render('account', {
    title: 'Your Account'
  });
};

exports.updateUserData = catchAsync(async (req, res) => {
  const updatedUser = await User.findByIdAndUpdate(
    req.user.id,
    {
      name: req.body.name,
      email: req.body.email
    },
    {
      returnDocument: 'after',
      runValidators: true
    }
  );

  res.status(200).render('account', {
    title: 'Your Account',
    user: updatedUser
  });
});

exports.getMyTours = catchAsync(async (req, res, next) => {
  // The model's find middleware also excludes removed Stripe receipts.
  const bookings = await Booking.find({ user: req.user.id, paid: true })
    .select('tour')
    .lean();
  const tourIds = bookings.map(booking => booking.tour?._id).filter(Boolean);
  const tours = await Tour.find({ _id: { $in: tourIds } });

  res.status(200).render('overview', {
    title: 'My Tours',
    returningFromCheckout: req.query.checkout === 'return',
    tours: tours.map(tour => presentTour(tour))
  });
});
