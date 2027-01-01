const path = require('path');
const express = require('express');
// const cors = require('cors');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const mongoSanitize = require('express-mongo-sanitize');
const xss = require('xss-clean');
const hpp = require('hpp');
const cookieParser = require('cookie-parser');
const compression = require('compression');

const AppError = require('./utils/appError');
const globalErrorHandler = require('./controllers/errorController');

const tourRouter = require('./routes/tourRoutes');
const userRouter = require('./routes/userRoutes');
const reviewRouter = require('./routes/reviewRoutes');
const bookingRouter = require('./routes/bookingRoutes');
const viewRouter = require('./routes/viewRoutes');

const readinessController = require('./controllers/readinessController');

// Start express app
const app = express();

if (process.env.RENDER) {
  app.set('trust proxy', 1);
}

// app.use(cors());

app.set('view engine', 'pug');
app.set('views', path.join(__dirname, 'views'));

// 1) Global Middlewares

// Serving Static Files
// app.use(express.static(`${__dirname}/public`));
app.use(express.static(path.join(__dirname, 'public')));

// Set Security HTTP Headers
app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          'https://cdnjs.cloudflare.com',
          'https://api.mapbox.com',
          'https://js.stripe.com',
          "'unsafe-inline'",
          'blob:'
        ],
        styleSrc: [
          "'self'",
          'https://api.mapbox.com',
          'https://fonts.googleapis.com',
          "'unsafe-inline'"
        ],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://*.mapbox.com'],
        connectSrc: [
          "'self'",
          'https://api.mapbox.com',
          'https://events.mapbox.com'
        ],
        workerSrc: ["'self'", 'blob:'],
        frameSrc: ['https://js.stripe.com', 'https://hooks.stripe.com']
      }
    }
  })
);
// app.use(
//   helmet({
//     contentSecurityPolicy: false,
//     crossOriginEmbedderPolicy: false
//   })
// );

// app.use(helmet());

// Development Logging
if (process.env.NODE_ENV === 'development') {
  app.use(
    morgan('dev', {
      skip: req =>
        req.path.toLowerCase().startsWith('/api/v1/users/resetpassword')
    })
  );
}

// Limit Requests From Same IP
const limiter = rateLimit({
  max: 100,
  windowMs: 60 * 60 * 1000,
  message: 'Too many requests from this IP, Please try again in an hour.'
});

app.use('/api', limiter);

// Stripe verifies the original bytes. Register before all body parsers.
app.post(
  '/webhook-checkout',
  express.raw({ type: 'application/json', limit: '256kb' }),
  require('./controllers/bookingController').webhookCheckout
);

// Body parser, reading data from body into req.body
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use(cookieParser());

// Data Sanitization against NoSQL query injection
app.use(mongoSanitize());

// Data Sanitization against XSS
app.use(xss());

// Prevent parameter pollution
app.use(
  hpp({
    whitelist: [
      'duration',
      'ratingsQuantity',
      'ratingsAverage',
      'maxGroupSize',
      'difficulty',
      'price'
    ]
  })
);

app.use(compression());

// Custom Middleware
// Test Middleware
app.use((req, res, next) => {
  // console.log('Hello from the middleware👋');
  next();
});

app.use((req, res, next) => {
  req.requsteTime = new Date().toISOString();
  // console.log(req.cookies);
  // console.log(req.headers);
  next();
});

app.use((req, res, next) => {
  req.requsteTime = new Date().toISOString();
  next();
});

// Health check for deployment verification
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    version: process.env.GIT_SHA || 'dev'
  });
});

// Readiness is separate from liveness so a database outage is visible.
app.get('/ready', readinessController);

// 3) Routes

app.use('/', viewRouter);
app.use('/api/v1/tours', tourRouter);
app.use('/api/v1/users', userRouter);
app.use('/api/v1/reviews', reviewRouter);
app.use('/api/v1/bookings', bookingRouter);

// 4) Handling unhandled routes
app.all('*', (req, res, next) => {
  next(new AppError(`Can't find ${req.originalUrl} in this server!`, 404));
});

// Global Error Handling Middleware
app.use(globalErrorHandler);

module.exports = app;
