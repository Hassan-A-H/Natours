const { isObjectIdOrHexString } = require('mongoose');
const stripe = require('../utils/stripe');
const Tour = require('../models/tourModel');
const User = require('../models/userModel');
const Booking = require('../models/bookingModel');
const AppError = require('../utils/appError');
const appOrigin = require('../utils/appOrigin');
const catchAsync = require('../utils/catchAsync');
const factory = require('./handlerFactory');

function configured() {
  return (
    process.env.STRIPE_SECRET_KEY &&
    process.env.STRIPE_SECRET_KEY.startsWith('sk_test_') &&
    process.env.STRIPE_WEBHOOK_SECRET &&
    process.env.STRIPE_WEBHOOK_SECRET.startsWith('whsec_')
  );
}

exports.getCheckoutSession = catchAsync(async (req, res) => {
  if (!configured())
    throw new AppError('Test checkout is not configured.', 503);
  const tour = await Tour.findById(req.params.tourId);
  if (!tour) throw new AppError('Tour not found.', 404);
  const origin = appOrigin();
  const amount = Math.round(tour.price * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new AppError('This tour is unavailable for checkout.', 400);
  }
  await Booking.init();
  const session = await stripe.checkout.sessions.create({
    success_url: `${origin}/my-tours?checkout=return`,
    cancel_url: `${origin}/tour/${tour.slug}`,
    customer_email: req.user.email,
    client_reference_id: tour.id,
    // Snapshot the price agreed at checkout even if the tour changes later.
    metadata: {
      app: 'natours-v1',
      user: req.user.id,
      tour: tour.id,
      amount: String(amount)
    },
    mode: 'payment',
    line_items: [
      {
        price_data: {
          currency: 'usd',
          unit_amount: amount,
          product_data: { name: `${tour.name} tour`, description: tour.summary }
        },
        quantity: 1
      }
    ]
  });
  res.set('Cache-Control', 'no-store');
  res
    .status(200)
    .json({ status: 'success', session: { id: session.id, url: session.url } });
});

async function recordPayment(session) {
  const { user, tour, amount } = session.metadata;
  if (
    !session.id ||
    !session.id.startsWith('cs_test_') ||
    session.livemode !== false ||
    session.mode !== 'payment' ||
    session.currency !== 'usd' ||
    !Number.isSafeInteger(session.amount_total) ||
    session.amount_total <= 0 ||
    String(session.amount_total) !== amount ||
    session.client_reference_id !== tour ||
    !isObjectIdOrHexString(tour) ||
    !isObjectIdOrHexString(user)
  ) {
    throw new Error('Invalid checkout data');
  }

  await Booking.init();
  const key = { stripeSessionId: session.id };
  // Look up receipts even for removed bookings. Concurrent first deliveries
  // are serialized by the unique index, not by this early return.
  if (await Booking.collection.findOne(key, { projection: { _id: 1 } })) return;
  if (
    !(await User.exists({ _id: user })) ||
    !(await Tour.exists({ _id: tour }))
  ) {
    throw new Error('Missing booking references');
  }
  try {
    await Booking.create({
      ...key,
      user,
      tour,
      price: session.amount_total / 100,
      paid: true
    });
  } catch (err) {
    if (
      err.code !== 11000 ||
      !err.keyValue ||
      err.keyValue.stripeSessionId !== session.id
    )
      throw err;
  }
}

exports.webhookCheckout = async (req, res) => {
  if (!configured()) return res.sendStatus(503);
  let event;
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      req.get('stripe-signature'),
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch {
    return res.sendStatus(400);
  }
  const session = event && event.data && event.data.object;
  const accepted = [
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded'
  ];
  if (
    !event ||
    event.livemode !== false ||
    !accepted.includes(event.type) ||
    !session ||
    !session.metadata ||
    session.metadata.app !== 'natours-v1' ||
    session.payment_status !== 'paid'
  ) {
    return res.sendStatus(200);
  }
  try {
    await recordPayment(session);
    return res.sendStatus(200);
  } catch {
    // Stripe can retry failures. Never log the body or signing secret.
    console.error('Natours checkout could not be recorded.', event.id);
    return res.sendStatus(500);
  }
};

exports.getAllBookings = factory.getAll(Booking);
exports.getBooking = factory.getOne(Booking);

// Reserve payment identifiers and removal state for server-side writes.
function manualFields(handler) {
  return (req, res, next) => {
    const allowed = ['user', 'tour', 'price', 'paid'];
    if (
      Array.isArray(req.body) ||
      Object.keys(req.body).some(key => !allowed.includes(key))
    ) {
      return next(new AppError('Invalid booking fields.', 400));
    }
    return handler(req, res, next);
  };
}
exports.createBooking = manualFields(factory.createOne(Booking));
exports.updateBooking = manualFields(factory.updateOne(Booking));
exports.deleteBooking = catchAsync(async (req, res) => {
  const _id = req.params.id;
  const manual = await Booking.findOneAndDelete({
    _id,
    stripeSessionId: { $exists: false }
  });
  if (!manual) {
    const removed = await Booking.findOneAndUpdate(
      { _id, stripeSessionId: { $exists: true } },
      { $set: { removedAt: new Date() } }
    );
    if (!removed) throw new AppError('Booking not found.', 404);
  }
  res.status(204).end();
});
