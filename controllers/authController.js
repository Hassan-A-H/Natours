const crypto = require('crypto');
const { promisify } = require('util');
const jwt = require('jsonwebtoken');
const User = require('../models/userModel');
const catchAsync = require('../utils/catchAsync');
const AppError = require('../utils/appError');
const Email = require('../utils/email');
const appOrigin = require('../utils/appOrigin');

// The public demo account is shared by all visitors, so it gets
// special protection below: nobody may change or deactivate it
const DEMO_ACCOUNT_EMAIL = 'demo@natours.dev';

const signToken = id => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN
  });
};

const createSendToken = (user, statusCode, res) => {
  const token = signToken(user._id);
  const cookieOptions = {
    expires: new Date(
      Date.now() + process.env.JWT_COOKIE_EXPIRES_IN * 24 * 60 * 60 * 1000
    ),
    httpOnly: true
  };

  if (process.env.NODE_ENV === 'production') cookieOptions.secure = true;

  res.cookie('jwt', token, cookieOptions);

  user.password = undefined;
  // Never send reset-token data back in an API response
  user.passwordResetToken = undefined;
  user.passwordResetExpires = undefined;

  res.status(statusCode).json({
    status: 'success',
    token,
    data: {
      user
    }
  });
};

exports.signup = catchAsync(async (req, res, next) => {
  // The role is assigned by the server (schema default 'user'),
  // never taken from the request, so nobody can sign up as admin
  const newUser = await User.create({
    name: req.body.name,
    email: req.body.email,
    password: req.body.password,
    passwordConfirm: req.body.passwordConfirm
    // passwordChangedAt: req.body.passwordChangedAt
  });

  const url = `${req.protocol}://${req.get('host')}/me`;

  await new Email(newUser, url).sendWelcomeEmail();
  createSendToken(newUser, 201, res);
});

exports.login = catchAsync(async (req, res, next) => {
  const { email, password } = req.body;

  //1) Check if  email and password exist
  if (!email || !password) {
    return next(new AppError('Please provide email and password', 400));
  }

  //2) Check if user exists && password is correct
  const user = await User.findOne({ email }).select('+password');

  if (!user || !(await user.correctPassword(password, user.password))) {
    return next(new AppError('Incorrect email or password', 401));
  }

  //3)if everything is ok, send token to the client
  createSendToken(user, 200, res);
});

exports.logout = (req, res) => {
  res.cookie('jwt', 'loggedout', {
    expires: new Date(Date.now() + 10 * 1000),
    httpOnly: true
  });
  res.status(200).json({ status: 'success' });
};

exports.protect = catchAsync(async (req, res, next) => {
  //1) Getting token and check of it's there
  let token;
  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies.jwt) {
    token = req.cookies.jwt;
  }

  if (!token) {
    return next(
      new AppError('You are not logged in! Please log in to get access.', 401)
    );
  }
  //2) Verification token
  let decoded;
  try {
    decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET);
  } catch (err) {
    if (err instanceof jwt.JsonWebTokenError) {
      return next(
        new AppError('Invalid or expired session. Please log in again.', 401)
      );
    }
    throw err;
  }
  // console.log(decoded);

  //3) If the user still exists
  const currentUser = await User.findById(decoded.id);

  if (!currentUser) {
    return next(
      new AppError(
        'The user belonging to this token does no longer exist.',
        401
      )
    );
  }

  //4) check if the user changed password after the token was issued
  if (currentUser.changedPasswordAfter(decoded.iat)) {
    return next(
      new AppError(
        'User recently changed the password! Please log in again.',
        401
      )
    );
  }

  // GRANT ACCESS TO PROTECTED ROUTES
  req.user = currentUser;
  res.locals.user = currentUser;
  next();
});

exports.isLoggedIn = async (req, res, next) => {
  if (req.cookies.jwt) {
    try {
      //1) Verify token
      const decoded = await promisify(jwt.verify)(
        req.cookies.jwt,
        process.env.JWT_SECRET
      );
      // console.log(decoded);

      //2) If the user still exists
      const currentUser = await User.findById(decoded.id);

      if (!currentUser) {
        return next();
      }

      //3) check if the user changed password after the token was issued
      if (currentUser.changedPasswordAfter(decoded.iat)) {
        return next();
      }

      // There is a logged in user
      res.locals.user = currentUser;
      return next();
    } catch (err) {
      return next();
    }
  }
  next();
};

// Guard for account-changing routes: the shared demo account
// must stay usable for every visitor, so profile updates,
// password changes and deactivation are refused for it
exports.protectDemoAccount = (req, res, next) => {
  //1) If the logged in user is the demo account, stop here
  if (req.user && req.user.email === DEMO_ACCOUNT_EMAIL) {
    return next(
      new AppError(
        'The shared demo account cannot be changed. Please create your own account to try this.',

        403
      )
    );
  }
  //2) Every other account continues to the actual handler
  next();
};

exports.restrictTo = (...roles) => {
  return (req, res, next) => {
    //roles = [admin, lead-guide]. role = user
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError('You have no permission to perform this action', 403)
      );
    }

    next();
  };
};

exports.forgotpassword = catchAsync(async (req, res, next) => {
  // Normalize the email the same way the schema stores it
  // (trimmed and lowercase), so the demo-account check
  // cannot be bypassed with different casing or spaces
  const email =
    typeof req.body.email === 'string'
      ? req.body.email.trim().toLowerCase()
      : '';

  // The demo account password is public and shared, so it
  // must never be reset through the forgot-password flow
  if (email === DEMO_ACCOUNT_EMAIL) {
    return next(
      new AppError('The shared demo account password cannot be reset.', 403)
    );
  }

  // 1) Always answer with the same message, whether the
  //    address has an account or not, so nobody can use
  //    this endpoint to discover which emails are registered
  const response = {
    status: 'success',
    message:
      'If this address has an account, check your inbox for a reset link.'
  };

  // 2) Build the link from our configured public origin,
  //    never from request headers, which an attacker could
  //    fake to send victims a reset link to their own site
  const origin = appOrigin();

  // 3) Getting user based on POSTED email
  const user = await User.findOne({ email });
  if (!user) return res.status(200).json(response);

  // 4) Generate random reset token. Only its hash is saved
  //    in the database (see userModel), so a database leak
  //    does not hand out working reset links
  const resetToken = user.createResetPasswordToken();
  await user.save({ validateBeforeSave: false });

  // 5) Send the token to the user's email. The link opens
  //    our reset page, and the token sits after the '#'
  //    (the fragment): browsers never send the fragment to
  //    the server, so the token stays out of server logs
  try {
    await new Email(
      user,
      `${origin}/reset-password#${resetToken}`
    ).sendPasswordReset();
  } catch (err) {
    // If sending fails, remove the token again, but only
    // the exact token this request created, so a newer
    // reset request is never invalidated by our cleanup.
    // The user still gets the same neutral response
    await User.updateOne(
      { _id: user._id, passwordResetToken: user.passwordResetToken },
      { $unset: { passwordResetToken: 1, passwordResetExpires: 1 } }
    );
    console.error('Password reset email delivery failed.');
  }
  res.status(200).json(response);
});

exports.resetPassword = catchAsync(async (req, res, next) => {
  // 1) Get the token. The reset page sends it in the
  //    request body; the URL parameter stays supported
  //    for links that were already emailed
  const token = req.params.token || req.body.token;
  if (typeof token !== 'string' || !token) {
    return next(new AppError('Token is invalid or has expired', 400));
  }
  const hashedToken = crypto
    .createHash('sha256')
    .update(token)
    .digest('hex');

  // 2) Get the user based on the hashed token, only
  //    while the token has not expired yet
  const user = await User.findOne({
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: Date.now() }
  });

  if (!user) {
    return next(new AppError('Token is invalid or has expired', 400));
  }

  // Even with a valid token, the shared demo account
  // password must never be changed

  if (user.email === DEMO_ACCOUNT_EMAIL) {
    return next(
      new AppError('The shared demo account password cannot be reset.', 403)
    );
  }

  // 3) Check the new password before touching the user,
  //    so a typo does not burn the single-use token
  if (
    typeof req.body.password !== 'string' ||
    req.body.password.length < 8 ||
    req.body.password !== req.body.passwordConfirm
  ) {
    return next(
      new AppError('Use at least eight characters and matching passwords.', 400)
    );
  }

  // 4) Set the new password and clear the token, making
  //    the link single-use. The $where conditions are
  //    added to the save query, so if the same link is
  //    submitted twice at the same moment, only the first
  //    save matches a document and the second one fails
  user.$where = {
    passwordResetToken: hashedToken,
    passwordResetExpires: { $gt: new Date() },
    active: { $ne: false }
  };
  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;
  user.passwordResetExpires = undefined;
  user.passwordResetToken = undefined;
  try {
    await user.save();
  } catch (err) {
    // DocumentNotFoundError means the token was already
    // used or expired between the lookup and the save
    if (err.name === 'DocumentNotFoundError') {
      return next(new AppError('Token is invalid or has expired', 400));
    }
    throw err;
  }

  // 5) Log the user in and send the jwt
  createSendToken(user, 200, res);
});

exports.updatePassword = catchAsync(async (req, res, next) => {
  // 1) Get the user from collection
  const user = await User.findById(req.user.id).select('+password');
  // 2) Check if posted current password is correct

  if (!(await user.correctPassword(req.body.passwordCurrent, user.password))) {
    return next(
      new AppError('Your current password is incorrect, please try again!', 401)
    );
  }
  // 3) if so, update the password
  user.password = req.body.password;
  user.passwordConfirm = req.body.passwordConfirm;
  await user.save();
  // 4) Login the user and send the jwt
  createSendToken(user, 200, res);
});
