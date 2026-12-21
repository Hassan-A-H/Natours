# Natours

Natours is a tour booking app built with Node.js, Express and MongoDB. Travellers can compare trips, explore stops on a map, read reviews and start a test booking through Stripe Checkout. The same Express server renders the website with Pug and serves a REST API for tours, users, reviews and bookings.

[Run locally](#run-locally) · [Try the API](#try-the-api) · [Architecture](#architecture) · [Development](#development) · [Roadmap](#roadmap) · [Changelog](#changelog)

![Natours catalogue showing The Sea Explorer, The Snow Adventurer and The Park Camper with prices, dates and ratings](docs/screenshots/tour-overview.png)

> **Local demo · Stripe test mode only**
>
> The app creates bookings from the browser's return URL. It does not yet verify payment on the server. Use sample data and test credentials only. See the [roadmap](#roadmap) before considering a public deployment.

## Features

| Area | What you can do |
| --- | --- |
| Tour catalogue | Compare price, difficulty, group size and duration. Open a tour to see its itinerary, guides, photos, reviews and Mapbox markers. |
| Search API | Filter and sort tours, select fields, paginate results and find starting points within a radius. |
| Accounts | Sign up, log in, change a password, update a profile photo and view booked tours at `/my-tours`. |
| Reviews | Submit a rating and review through the API. A compound index limits each user to one review per tour. Model hooks recalculate the tour's rating. |
| Bookings | Start a hosted Stripe Checkout session. Admins and lead guides can manage bookings through the API. |
| Reporting | Summarize highly rated tours by difficulty or request a monthly departure plan for a given year. |

## Run locally

The steps below use Bash, Git, [nvm](https://github.com/nvm-sh/nvm) and a running MongoDB instance. The repository pins Node.js 20 in [`.nvmrc`](.nvmrc). The local walkthrough was checked with Node.js 20.20.2, npm 10 and MongoDB 7.0.24.

### 1. Install dependencies

```bash
git clone https://github.com/Hassan-A-H/Natours.git
cd Natours
nvm install
nvm use
npm ci
```

If you already have a clone, enter its root directory and start with `nvm install`.

### 2. Configure a development database

Both the server and the importer read `config.env` from the repository root. This command creates it only if it is missing. It generates a fresh JWT secret and assumes MongoDB is listening locally on port 27017.

```bash
if [ ! -e config.env ]; then
  (
    umask 077
    cat > config.env <<EOF
NODE_ENV=development
PORT=3000
DATABASE=mongodb://127.0.0.1:27017/natours_dev
JWT_SECRET=$(node -p "require('node:crypto').randomBytes(32).toString('hex')")
JWT_EXPIRES_IN=7d
JWT_COOKIE_EXPIRES_IN=7
EOF
  )
fi
```

**Using MongoDB Atlas?** Replace the `DATABASE` line with your Atlas connection string and add `DATABASE_PASSWORD`. Keep the literal `<PASSWORD>` marker in the URI. [The server](server.js) replaces it at startup. Use a separate development database and a URI-encoded password.

```dotenv
DATABASE=mongodb+srv://YOUR_USER:<PASSWORD>@YOUR_CLUSTER/natours_dev?retryWrites=true&w=majority
DATABASE_PASSWORD=YOUR_ENCODED_PASSWORD
```

Keep `config.env` private. The repository ignores `*.env`. The JWT lifetime accepts a duration such as `7d`, while the cookie lifetime uses a number of days.

### 3. Import sample data and start the app

Check that `DATABASE` points to an **empty development database**. Run the import once. It inserts 9 tours, 20 users and 60 reviews. Repeating the import can cause duplicate key errors.

```bash
node dev-data/data/import-dev-data.js --import
npm run build:js
npm start
```

Wait for the database connection message, then open [the catalogue](http://localhost:3000/) or [The Forest Hiker](http://localhost:3000/tour/the-forest-hiker). The sample dates are historical. The repository includes a browser bundle, so rebuilding is optional until you change the client code.

### 4. Enable optional services

Browsing tours and querying the public API work without email or Stripe credentials. Restart the server after changing `config.env`.

| Service | Configuration |
| --- | --- |
| Development email | Set `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USERNAME`, `EMAIL_PASSWORD` and `EMAIL_FROM` for a test SMTP inbox. Signup sends a welcome email before it returns the login token. |
| Production email | The production transport reads a SendGrid API key from `SENDGRID_PASSWORD` and uses `EMAIL_FROM` as the sender. |
| Mapbox | The browser reads a public token in [`public/js/mapbox.js`](public/js/mapbox.js). To use your own, update `mapboxgl.accessToken` and run `npm run build:js`. |
| Stripe | Set `STRIPE_SECRET_KEY` to a test secret on the server. Sign in, open a tour and choose **Book tour now!** The browser follows the session URL returned by the API. |

## Try the API

With the server running, open a second terminal. This query asks for the two cheapest easy tours and selects their names, prices and durations.

```bash
curl -fsS 'http://localhost:3000/api/v1/tours?difficulty=easy&sort=price&fields=name,price,duration&limit=2'
```

With a fresh import, `results` is `2`. The array in `data.data` starts with these tours.

| Tour | Price per person | Duration |
| --- | ---: | ---: |
| The Forest Hiker | $397 | 5 days |
| The City Wanderer | $1,197 | 9 days |

Find tours starting within 250 miles of Los Angeles, then check that a request without credentials receives HTTP 401.

```bash
curl -fsS 'http://localhost:3000/api/v1/tours/tours-within/250/center/34.0522,-118.2437/unit/mi'
curl -sS -o /dev/null -w '%{http_code}\n' http://localhost:3000/api/v1/users/me
```

<details>
<summary><strong>Full route reference and access rules</strong></summary>


All paths below start with `/api/v1`. Protected routes accept the `jwt` cookie or an `Authorization: Bearer <token>` header. The API rate limit is 100 requests per IP address per hour.

| Method | Path | Access |
| --- | --- | --- |
| GET | `/tours`, `/tours/:id`, `/tours/top-5-cheap`, `/tours/tour-stats` | Public |
| GET | `/tours/tours-within/:distance/center/:latlng/unit/:unit`, `/tours/distance/:latlng/unit/:unit` | Public |
| POST | `/users/signup`, `/users/login`, `/users/forgotpassword` | Public |
| PATCH | `/users/resetpassword/:token` | Valid reset token |
| GET | `/users/logout` | Public, signs the user out |
| GET | `/users/me`, `/reviews`, `/reviews/:id`, `/tours/:tourId/reviews` | Signed in |
| PATCH | `/users/updateMe`, `/users/updateMyPassword` | Signed in |
| DELETE | `/users/deleteMe` | Signed in, deactivates the account |
| POST | `/tours/:tourId/reviews` or `/reviews` | User |
| PATCH, DELETE | `/reviews/:id` | User or admin |
| GET | `/bookings/checkout-session/:tourId` | Signed in |
| GET | `/tours/monthly-plan/:year` | Guide, lead guide or admin |
| POST | `/tours`, `/bookings` | Lead guide or admin |
| PATCH, DELETE | `/tours/:id`, `/bookings/:id` | Lead guide or admin |
| GET | `/bookings`, `/bookings/:id` | Lead guide or admin |
| GET | `/users`, `/users/:id` | Admin |
| PATCH, DELETE | `/users/:id` | Admin |

Use `latitude,longitude` in the URL and `mi` or `km` for distance. MongoDB stores GeoJSON coordinates in the reverse order. For additional query options, see [`utils/apiFeatures.js`](utils/apiFeatures.js).

</details>

## Architecture

[Express](app.js) handles two kinds of requests. A page request such as `GET /tour/the-forest-hiker` loads a tour by slug and renders HTML. An API request such as `GET /api/v1/tours/:id` loads a tour by ID and returns JSON. Both use the same Mongoose models.

| Location | Responsibility |
| --- | --- |
| [`server.js`](server.js) and [`app.js`](app.js) | Load configuration, connect to MongoDB, register middleware and mount routers. |
| [`routes/`](routes/) | Match requests and apply authentication and role checks. |
| [`controllers/`](controllers/) | Handle page rendering, API responses, uploads and checkout sessions. [Shared handlers](controllers/handlerFactory.js) cover common database operations. |
| [`models/`](models/) | Define tours, users, reviews and bookings. Tours use a `2dsphere` index for location queries. Reviews and bookings each reference a tour and a user. |
| [`views/`](views/) and [`public/`](public/) | Render Pug pages and emails. Parcel bundles browser code for forms, Axios requests, maps and checkout. Multer and Sharp process uploaded photos. |
| [`utils/`](utils/) and [`dev-data/data/`](dev-data/data/) | Provide query helpers, error handling, email delivery, sample records and the importer. |

## Development

| Command | Purpose |
| --- | --- |
| `npm start` | Run the Express server with Node.js. |
| `npm run watch:js` | Rebuild browser JavaScript as files change. Run in a second terminal. |
| `npm run build:js` | Build the browser bundle once from [`public/js/index.js`](public/js/index.js). |
| `npm run dev` | Restart the server on changes. Requires `nodemon` on your PATH. |
| `npm run start:prod` | Run with production settings through `nodemon`. |
| `npm run debug` | Start the debugger. Requires `ndb` on your PATH. |

The project does not declare `nodemon` or `ndb` as dependencies. On Node.js 20, `node --watch server.js` is another way to restart the server on changes.

### Manual checks

There is no `npm test` script yet. After a change, run the API examples above and check the affected flow.

- **Catalogue** — A fresh import shows nine cards. Open **Details** and check the itinerary, reviews and map.
- **Account** — With a test SMTP inbox, register at `/signup`, check the welcome message, then open `/me` and `/my-tours`. Log out and sign back in.
- **Checkout** — With a test key, open a tour and start checkout. Cancelling should return to that tour. After a successful test checkout, check `/my-tours`.

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| Server exits while reading `DATABASE` | Run from the repository root and check the filename `config.env` and the `DATABASE` entry. |
| Empty catalogue | Confirm the importer and server use the same database. Look for an import error before running it again. |
| Signup reports an email error | The account may already exist because it is saved before email delivery. Check the SMTP settings, restart the app and try logging in. |
| Browser still shows old behaviour | Rebuild the bundle and reload the page. Edit source modules in `public/js/` instead of editing `bundle.js` directly. |

## Roadmap

The following items remain open before a public launch.

- [ ] Verify payment using signed Stripe webhook events and prevent duplicate bookings.
- [ ] Assign signup roles on the server and enforce review ownership on writes.
- [ ] Align the password reset email with the reset route and return a consistent 401 for invalid session cookies.
- [ ] Add automated tests for access rules, review ratings and booking confirmation. Run them in CI.
- [ ] Upgrade the runtime, Parcel and other older dependencies, then repeat the setup and browser checks.

## Changelog

<!-- Add the newest dated section here. Link each user-visible change to its commit or pull request. Update setup, API examples, the screenshot and the roadmap when affected. -->

### 2026-12-20

- [Updated Stripe Checkout](https://github.com/Hassan-A-H/Natours/commit/0388e378cd2ab8c4478653ad11abd20714d17ed0) to use payment mode, inline price data and a redirect to the hosted session URL.
- [Fixed signup](https://github.com/Hassan-A-H/Natours/commit/c9b74d650571ea4fddbee61f914f340ddfe816e1) so the handler runs when the form is submitted.
- [Updated Mapbox and the content security policy](https://github.com/Hassan-A-H/Natours/commit/06b0b07cdfa54cee3c06ae49ada9b9cd89b4d8e1) for maps, fonts and Stripe.
- [Pinned Node.js 20](https://github.com/Hassan-A-H/Natours/commit/c8444c6a1d845f7421bcb5f6d9e9121d5f727ee4) for local development.

## Contributing

Create a focused branch, describe the change and include the steps you used to verify it. For UI changes, include a screenshot with sample data. Keep credentials and personal information out of commits.

Maintained by [Hassan Ahmed](https://github.com/Hassan-A-H). The [package manifest](package.json) declares the ISC license.
