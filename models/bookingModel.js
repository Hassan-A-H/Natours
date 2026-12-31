const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.ObjectId,
    ref: 'User',
    required: [true, 'Booking must belong to a user']
  },
  tour: {
    type: mongoose.Schema.ObjectId,
    ref: 'Tour',
    required: [true, 'Booking must belong to a tour']
  },
  price: {
    type: Number,
    required: [true, 'Booking must have a price']
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  stripeSessionId: { type: String, immutable: true },
  removedAt: Date,
  paid: {
    type: Boolean,
    default: true
  }
});

// Existing manual bookings have no session ID. Keep removed Stripe receipts
// indexed so a later retry can never recreate a booking staff removed.
bookingSchema.index({ stripeSessionId: 1 }, { unique: true, sparse: true });

bookingSchema.pre(/^find/, function(next) {
  this.where({ removedAt: { $exists: false } });
  this.populate('user').populate({
    path: 'tour',
    select: 'name'
  });

  next();
});

const Booking = mongoose.model('Booking', bookingSchema);

module.exports = Booking;
