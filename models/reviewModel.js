const mongoose = require('mongoose');
const Tour = require('./tourModel');

const reviewSchema = new mongoose.Schema(
  {
    review: {
      type: String,
      required: [true, 'Review can not be empty']
    },
    rating: {
      type: Number,
      required: [true, 'Please give the tour a rating from 1 to 5.'],
      min: 1,
      max: 5
    },
    createdAt: {
      type: Date,
      default: Date.now
    },
    user: {
      type: mongoose.Schema.ObjectId,
      ref: 'User',
      required: [true, 'Review must belong to a user']
    },
    tour: {
      type: mongoose.Schema.ObjectId,
      ref: 'Tour',
      required: [true, 'Review must belong to a tour']
    }
  },
  {
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

reviewSchema.index({ tour: 1, user: 1 }, { unique: true });

reviewSchema.pre(/^find/, function() {
  this.populate({
    path: 'user',
    select: 'name photo'
  });
});

reviewSchema.statics.calcAverageRatings = async function(tourId) {
  const stats = await this.aggregate([
    {
      // Historical text-only reviews must not inflate the rating count.
      $match: { tour: tourId, rating: { $gte: 1, $lte: 5 } }
    },
    {
      $group: {
        _id: '$tour',
        nRating: { $sum: 1 },
        avgRating: { $avg: '$rating' }
      }
    }
  ]);

  // console.log(stats);

  if (stats.length > 0) {
    await Tour.findByIdAndUpdate(tourId, {
      ratingsAverage: stats[0].avgRating,
      ratingsQuantity: stats[0].nRating
    });
  } else {
    await Tour.findByIdAndUpdate(tourId, {
      ratingsAverage: 4.5,
      ratingsQuantity: 0
    });
  }
};

async function refreshTour(review) {
  // A scoped write can legitimately match no document.
  if (review) await review.constructor.calcAverageRatings(review.tour);
}

reviewSchema.post('save', refreshTour);
reviewSchema.post('findOneAndUpdate', refreshTour);
reviewSchema.post('findOneAndDelete', refreshTour);

const Review = mongoose.model('Review', reviewSchema);

module.exports = Review;
