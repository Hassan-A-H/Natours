const { isObjectIdOrHexString } = require('mongoose');
const Review = require('./../models/reviewModel');
const Tour = require('./../models/tourModel');
const factory = require('./handlerFactory');
const catchAsync = require('./../utils/catchAsync');
const AppError = require('./../utils/appError');

// Reviews are the one resource where "logged in" is not enough:
// only the author (or an admin) may change a review. The generic
// factory handlers cannot express that, so the write handlers
// below are written by hand. getAllReviews stays with the factory.

// 1) Build the database filter for one review.
//    - A malformed ID is a client error (400), not a server crash.
//    - On nested routes (/tours/:tourId/reviews/:id) the review
//      must also belong to that tour.
//    - For writes, ownership is matched inside the query itself:
//      "find review X where the author is me". Someone else's
//      review simply does not match, so it looks like a 404.
//      Admins skip the ownership condition (moderation).
const reviewFilter = (req, writing = false) => {
  const { id, tourId } = req.params;

  if (
    !isObjectIdOrHexString(id) ||
    (tourId && !isObjectIdOrHexString(tourId))
  ) {
    throw new AppError('Invalid review or tour ID.', 400);
  }

  const filter = { _id: id };
  if (tourId) filter.tour = tourId;
  if (writing && req.user.role !== 'admin') filter.user = req.user._id;

  return filter;
};

// 2) Send one review, or fail with 404 when the filter matched
//    nothing (missing review, wrong tour, or not the author).
const sendReview = (res, review, statusCode = 200) => {
  if (!review) throw new AppError('Review not found.', 404);

  res.status(statusCode).json({
    status: 'success',
    data: {
      data: review
    }
  });
};

exports.getAllReviews = factory.getAll(Review);

exports.getReview = catchAsync(async (req, res, next) => {
  const review = await Review.findOne(reviewFilter(req));

  sendReview(res, review);
});

exports.createReview = catchAsync(async (req, res, next) => {
  // 1) The tour comes from the nested route, or from the body on
  //    the flat route. It must exist before we attach a review.
  const tour = req.params.tourId || req.body.tour;

  if (!isObjectIdOrHexString(tour)) {
    throw new AppError('Invalid tour ID.', 400);
  }
  if (!(await Tour.exists({ _id: tour }))) {
    throw new AppError('Tour not found.', 404);
  }

  // 2) Only review and rating are taken from the body. The author
  //    is always the logged-in user, so nobody can post a review
  //    in someone else's name.
  const { review, rating } = req.body;

  try {
    const newReview = await Review.create({
      review,
      rating,
      tour,
      user: req.user._id
    });

    sendReview(res, newReview, 201);
  } catch (err) {
    // 3) The compound index allows one review per user per tour.
    //    MongoDB reports a duplicate key as error code 11000.
    if (err.code === 11000) {
      throw new AppError('You already reviewed this tour.', 409);
    }
    throw err;
  }
});

exports.updateReview = catchAsync(async (req, res, next) => {
  // 1) Only the text and the rating may change. Reject anything
  //    else (for example trying to move the review to another
  //    tour or author) instead of silently ignoring it.
  const fields = Object.keys(req.body);

  if (
    fields.length === 0 ||
    fields.some(field => !['review', 'rating'].includes(field))
  ) {
    throw new AppError('Only review and rating can be edited.', 400);
  }

  // 2) The ownership filter does the authorization: if the review
  //    is not yours, this matches nothing and sendReview 404s.
  const review = await Review.findOneAndUpdate(
    reviewFilter(req, true),
    { $set: req.body },
    { returnDocument: 'after', runValidators: true }
  );

  sendReview(res, review);
});

exports.deleteReview = catchAsync(async (req, res, next) => {
  const review = await Review.findOneAndDelete(reviewFilter(req, true));

  if (!review) throw new AppError('Review not found.', 404);

  res.status(204).end();
});
