# Natours

[![CI](https://github.com/Hassan-A-H/Natours/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/Hassan-A-H/Natours/actions/workflows/ci.yml)
![Node.js 24](https://img.shields.io/badge/Node.js-24-31744b)
![Mongoose 9](https://img.shields.io/badge/Mongoose-9-8b3030)
![Stripe test mode](https://img.shields.io/badge/Stripe-test%20mode-5145bb)

Natours helps travellers compare guided tours, explore stops on a map and try a booking with Stripe Checkout. One Express app serves both the website and a REST API for tours, users, reviews and bookings.

[**Open the live demo**](https://natours-eehj.onrender.com/) · [Architecture](#architecture) · [Deployment](#deployment) · [Run locally](#run-locally) · [Docker](#quick-start-with-docker) · [API](#try-the-api) · [Development](#development) · [Tests](#automated-tests) · [Roadmap](#roadmap) · [Changelog](#changelog)

## Live demo

[Sign in](https://natours-eehj.onrender.com/login) with the shared demo account. After a period of inactivity, the first request can take about a minute while the [Render service wakes up](https://render.com/docs/free).

| Email | Password |
| --- | --- |
| `demo@natours.dev` | `demo1234` |

1. Open [The Forest Hiker](https://natours-eehj.onrender.com/tour/the-forest-hiker) and explore the route, guides and reviews.
2. Select **Book tour now!**. In Stripe test mode, use the [Visa test card](https://docs.stripe.com/testing) `4242 4242 4242 4242`, a future expiry date and any three-digit CVC.
3. Return to [My Tours](https://natours-eehj.onrender.com/my-tours) to see the shared account's bookings.

> **Demo only.** Use fictional details and never enter a real payment card. Other visitors share this account. The app blocks changes to the demo profile and password, password recovery and account deactivation. A test booking appears after Stripe confirms payment. Refresh **My Tours** if the event arrives after your return.

![Tour catalogue showing The Sea Explorer, The Wine Taster and The Forest Hiker with prices, dates and ratings](docs/screenshots/catalogue-v1.1.png)

## Features

| Area | What you can do |
| --- | --- |
| Tour catalogue | Compare price, difficulty, group size and duration. Open a tour to see its itinerary, guides, photos, reviews and Mapbox markers. |
| Search API | Filter and sort tours, select fields, paginate results and find starting points within a radius. |
| Accounts | Sign up, log in, change or reset a password, update a profile photo and view paid, active bookings at `/my-tours`. |
| Reviews | Users can post a review with a rating from 1 to 5. Reviews stay visible under “Deleted user” if the author deactivates their account. Only the author or an admin can edit or remove a review. A compound index limits each user to one review per tour. Model hooks recalculate the tour's rating. |
| Bookings | Start Stripe Checkout in test mode. A signed paid event creates the booking. Admins and lead guides can manage bookings through the API. |
| Reporting | Summarize highly rated tours by difficulty or request a monthly departure plan for a given year. |

## Technology stack

| Layer | Tools |
| --- | --- |
| Website | Pug templates, CSS, browser JavaScript, Axios, Parcel 2 and Mapbox GL JS |
| Server | Node.js 24, Express 4, JWT authentication, bcrypt, Multer and Sharp |
| Data | MongoDB, Mongoose 9 and MongoDB Atlas for the hosted demo |
| Integrations | Stripe Checkout in test mode and Nodemailer with SMTP |
| Delivery | Node.js test runner, GitHub Actions, Docker, GitHub Container Registry (GHCR) and Render |

## Architecture

A browser request to `/tour/the-forest-hiker` looks up a tour by slug and renders a Pug page. An API request to `/api/v1/tours/:id` looks up a tour by ID and returns JSON. Both paths use the same Mongoose models.

```mermaid
flowchart TD
    Browser[Browser] -->|Page request| Pages[Express page routes]
    Browser -->|API request| API[Express API routes]
    Browser -->|Map tiles| Maps[Mapbox]
    Pages --> Controllers[Controllers]
    API --> Controllers
    Controllers --> Models[Mongoose models]
    Models --> DB[(MongoDB)]
    Controllers -->|Create session| Stripe[Stripe Checkout]
    Stripe -->|Signed payment event| Controllers
    Controllers -->|Account email| Mail[Nodemailer]
```

<details>
<summary><strong>Where to find the code</strong></summary>

| Location | Responsibility |
| --- | --- |
| [`server.js`](server.js) and [`app.js`](app.js) | Load configuration, connect to MongoDB, register middleware and mount routers. |
| [`routes/`](routes/) | Match requests and apply authentication and role checks. |
| [`controllers/`](controllers/) | Handle page rendering, API responses, uploads and checkout sessions. [Shared handlers](controllers/handlerFactory.js) cover common database operations. |
| [`models/`](models/) | Define tours, users, reviews and bookings. Tours use a `2dsphere` index for location queries. Reviews and bookings each reference a tour and a user. |
| [`views/`](views/) and [`public/`](public/) | Render Pug pages and emails. Parcel bundles browser code for forms, Axios requests, maps and checkout. Multer and Sharp process uploaded photos. |
| [`utils/`](utils/) and [`dev-data/data/`](dev-data/data/) | Provide query helpers, error handling, email delivery, sample records and the importer. |

</details>

## Deployment

The [GitHub Actions workflow](.github/workflows/ci.yml) installs dependencies, runs ESLint, builds the browser bundle and runs tests on pull requests and pushes to `master`. Pull requests also build the Docker image locally on the runner. Only a successful test job on a push to `master` can start publishing and deployment. Merging a pull request into `master` triggers that push.

```mermaid
flowchart TD
    PR[Pull request] --> Test[Install, lint, build and test]
    Push[Push to master] --> Test
    Test -->|Failure| Stop[Stop the workflow]
    Test -->|Pull request passes| Review[Report result on PR]
    Test -->|Master passes| Build[Build Docker image]
    Build --> GHCR[Publish to GHCR]
    GHCR --> Hook[Deploy SHA tag to Render]
    Hook --> Verify[Verify release SHA and MongoDB readiness]
```

1. **Build and publish.** The [Dockerfile](Dockerfile) embeds the commit SHA in `GIT_SHA`. The workflow publishes `ghcr.io/hassan-a-h/natours` with both the commit SHA and `latest` tags.
2. **Deploy.** The workflow supplies the SHA-tagged image to Render through the `RENDER_DEPLOY_HOOK` GitHub Actions secret.
3. **Verify.** The job checks `/health` and `/ready` up to 30 times, waiting 10 seconds between attempts. Both responses must identify the deployed commit and the database ping must succeed. A failed check flags the deployment without rolling it back.

For a separate deployment, store runtime secrets in Render and the deploy hook in GitHub Actions. Use a dedicated Atlas account scoped to the demo database.

The [health endpoint](app.js) reports the running app version and returns `dev` by default locally. The separate [readiness endpoint](controllers/readinessController.js) returns HTTP 200 after a successful MongoDB ping or HTTP 503 when disconnected, timed out or unavailable. See [workflow runs](https://github.com/Hassan-A-H/Natours/actions/workflows/ci.yml) for deployment history.

## Run locally

Use Bash, Git, sed and OpenSSL for the shared setup. Choose [Docker Compose](#quick-start-with-docker) or [Node.js and MongoDB](#run-with-nodejs). Run all commands from the repository root after cloning.

```bash
git clone https://github.com/Hassan-A-H/Natours.git
cd Natours
```

### Create the configuration

If you already have a clone, start here. The following command uses [`.env.example`](.env.example) to create a private `config.env` with a fresh JWT secret and a local development database. It leaves an existing file untouched.

```bash
if [ ! -e config.env ]; then
  (
    umask 077
    secret=$(openssl rand -hex 32) &&
    sed -e "s/^JWT_SECRET=.*/JWT_SECRET=$secret/" \
        -e 's|^DATABASE=.*|DATABASE=mongodb://127.0.0.1:27017/natours_dev|' \
        .env.example > config.env
  )
fi
```

Check the values before importing. Keep `PORT=3000` for the examples below. Never commit `config.env`. The template contains placeholders for optional services.

A fresh import creates **9 tours, 21 users and 60 reviews**. The 21 users include 20 sample accounts and the shared demo user. The [importer](dev-data/data/import-dev-data.js) replaces the passwords of seeded privileged accounts with a random password. Run the import only once per empty development database.

### Quick start with Docker

With Docker Engine and Compose v2 installed, start the services and wait for the database connection message.

```bash
docker compose up --build -d
docker compose logs -f app
```

Press **Ctrl+C** to exit the log viewer. The services continue running. For a new, empty volume, load the sample data inside the app container.

```bash
docker compose exec app node dev-data/data/import-dev-data.js --import
curl -fsS http://localhost:3000/health
curl -fsS http://localhost:3000/ready
```

Open [the catalogue](http://localhost:3000/). The [Compose file](compose.yaml) builds from local source, sets `NODE_ENV=production` and overrides `DATABASE` with `mongodb://mongo:27017/natours`. MongoDB 7.0 uses a new volume named `natours-data-v7`. Your previous MongoDB 5 volume `natours-data` stays intact. The new volume starts empty. To keep custom data, plan a separate database migration. Never mount the older data files directly into the new container.

```bash
docker compose down
```

This stops the stack and keeps the data. Use `docker compose up -d` to restart it. Skip the import when reusing the volume.

### Run with Node.js

Use [nvm](https://github.com/nvm-sh/nvm) to select the version in [`.nvmrc`](.nvmrc). Start a local MongoDB instance on port 27017 or configure a separate Atlas development database. This path was checked with Node.js 24.24.0, npm 11 and MongoDB 7.0.24.

```bash
nvm install
nvm use
npm ci
npm run build:js
npm run lint
npm test
```

**Optional Atlas configuration.** In `config.env`, replace the database settings below with your own values. Keep the literal `<PASSWORD>` marker in the URI. [The server](server.js) and importer substitute the URI-encoded password.

```dotenv
DATABASE=mongodb+srv://YOUR_USER:<PASSWORD>@YOUR_CLUSTER/natours_dev?retryWrites=true&w=majority
DATABASE_PASSWORD=YOUR_ENCODED_PASSWORD
```

After confirming `DATABASE` points to an **empty development database**, run the importer once.

```bash
node dev-data/data/import-dev-data.js --import
```

Start the server and open [The Forest Hiker](http://localhost:3000/tour/the-forest-hiker). Use the demo account above to sign in without configuring email.

```bash
npm start
```

### Existing demo databases

The website displays the next departure in UTC. The nine sample tours follow an annual schedule. The [catalogue helper](utils/catalogue.js) recognises the original sample text and dates when rendering pages. Custom tours with no future date show “Dates pending”. Browsing never writes to the database.

API queries and reports read stored values. To align them with the website, first check the target database in `config.env` and preview the proposed changes.

```bash
npm run demo:refresh
```

After reviewing the preview and backing up the target database, run `npm run demo:refresh -- --apply` to update matching sample fields. This optional command only touches the nine sample tour IDs. It leaves bookings, users and reviews alone. Repeat the preview to confirm zero pending changes. Skip the importer on an existing database.

### Optional services

Browsing tours and querying the public API work without email or Stripe credentials. Restart the server after changing `config.env`.

| Service | Configuration |
| --- | --- |
| Public origin | Set `APP_URL` to the site origin, such as `http://localhost:3000` locally or `https://natours-eehj.onrender.com` on Render. In production, the app can also use `RENDER_EXTERNAL_URL` if `APP_URL` is unset. |
| Email in all environments | Configure `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USERNAME`, `EMAIL_PASSWORD` and `EMAIL_FROM` for SMTP. Use a test inbox for development. Signup sends a welcome email before it returns the login token. |
| Mapbox | The browser reads a public token in [`public/js/mapbox.js`](public/js/mapbox.js). To use your own, update `mapboxgl.accessToken` and run `npm run build:js`. |
| Stripe | Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` for the same test environment. See the [webhook setup](#stripe-test-checkout). |

Recreate the Compose app after changing its environment. Never use live Stripe credentials for this demo.

### Stripe test checkout

1. Set `APP_URL` to the public site origin and use the test secret key (`sk_test_…`). Keep both Stripe secrets on the server.
2. In [Stripe Webhooks](https://docs.stripe.com/webhooks), add an HTTPS destination at `https://natours-eehj.onrender.com/webhook-checkout` for this demo, or use your own deployment origin. Subscribe to `checkout.session.completed` and `checkout.session.async_payment_succeeded` in the same test environment. Use snapshot events with the Checkout Session object.
3. Set `STRIPE_WEBHOOK_SECRET` to that destination's signing secret (`whsec_…`). For local development run `stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded --forward-to localhost:3000/webhook-checkout` and use the CLI listener's own signing secret locally. Restart the app. Checkout returns 503 if either key is missing.
4. Start a **new** checkout in Natours. Verify a successful delivery in Stripe and refresh **My Tours**. Resending the event should leave one booking. Sessions created before the webhook rollout lack the required metadata and need separate reconciliation.

The webhook verifies the raw request with the Stripe SDK and accepts paid test sessions with matching tour, user, currency and quoted amount. A unique sparse index on `stripeSessionId` preserves existing manual bookings. Staff removal hides a Stripe booking and retains its receipt to prevent replay. The browser return only displays tours. If a valid payment returns HTTP 500, inspect the event ID in the server logs and check its references before redelivery.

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
<summary><strong>API routes and access rules</strong></summary>

Use `GET /health` for liveness and version, and `GET /ready` for MongoDB readiness. All paths in this table start with `/api/v1`. Protected routes accept the `jwt` cookie or an `Authorization: Bearer <token>` header. The API rate limit is 100 requests per IP address per hour.

| Method | Path | Access |
| --- | --- | --- |
| GET | `/tours`, `/tours/:id`, `/tours/top-5-cheap`, `/tours/tour-stats` | Public |
| GET | `/tours/tours-within/:distance/center/:latlng/unit/:unit`, `/tours/distance/:latlng/unit/:unit` | Public |
| POST | `/users/signup`, `/users/login`, `/users/forgotpassword` | Public |
| PATCH | `/users/resetpassword` or `/users/resetpassword/:token` | Send `password` and `passwordConfirm` with a valid `token` in the body or legacy path. |
| GET | `/users/logout` | Public, signs the user out |
| GET | `/users/me`, `/reviews`, `/reviews/:id`, `/tours/:tourId/reviews` | Signed in |
| PATCH | `/users/updateMe`, `/users/updateMyPassword` | Signed in with a personal account |
| DELETE | `/users/deleteMe` | Signed in with a personal account, deactivates the account |
| POST | `/tours/:tourId/reviews` or `/reviews` | User. Include `review` and `rating` (1–5). Supply `tour` on the direct route. The session determines the author. |
| PATCH, DELETE | `/reviews/:id` or `/tours/:tourId/reviews/:id` | Author or admin. Edit only `review` and `rating`. A missing or unauthorized review returns 404. |
| GET | `/bookings/checkout-session/:tourId` | Signed in |
| GET | `/tours/monthly-plan/:year` | Guide, lead guide or admin |
| POST | `/tours`, `/bookings` | Lead guide or admin |
| PATCH, DELETE | `/tours/:id`, `/bookings/:id` | Lead guide or admin |
| GET | `/bookings`, `/bookings/:id` | Lead guide or admin |
| GET | `/users`, `/users/:id` | Admin |
| PATCH, DELETE | `/users/:id` | Admin |

Use `latitude,longitude` in the URL and `mi` or `km` for distance. MongoDB stores GeoJSON coordinates in the reverse order. For additional query options, see [`utils/apiFeatures.js`](utils/apiFeatures.js).

</details>

## Development

| Command | Purpose |
| --- | --- |
| `npm test` | Run smoke and authentication tests. Set `TEST_MONGO_PORT` for integration tests. |
| `docker compose up --build` | Build and run the local app and MongoDB in the foreground. |
| `npm start` | Run the Express server with Node.js. |
| `npm run watch:js` | Rebuild browser JavaScript as files change. Run in a second terminal. |
| `npm run build:js` | Build the browser bundle once from [`public/js/index.js`](public/js/index.js). |
| `npm run dev` | Restart the server on changes with Node's watch mode. |
| `npm run start:prod` | Run the server with production settings. |
| `npm run debug` | Start Node with the inspector enabled. |
| `npm audit` | Check the locked dependency tree for published advisories. Use `npm audit --omit=dev` for the runtime dependencies. |
| `npm run lint` | Check server, browser and test code with ESLint. |
| `npm run demo:refresh` | Preview sample catalogue changes without writing. |

Parcel writes `public/build/index.js`. Rebuild after a clean install or a browser source change. Git ignores generated files. The [Dockerfile](Dockerfile) builds the bundle in its own stage and copies it into the runtime image, which only installs production dependencies.

### Automated tests

Run `npm test` after `npm ci`. The [smoke suite](tests/app.test.js) starts Express on a temporary port without connecting to MongoDB.

| Request | Expected result |
| --- | --- |
| `GET /health` | HTTP 200 and `status: "ok"` |
| `GET /ready` | HTTP 503 without MongoDB, HTTP 200 with a successful ping |
| `GET /this-route-does-not-exist` | HTTP 404 |
| `GET /api/v1/users/me` without credentials | HTTP 401 |

[Authentication unit tests](tests/auth.test.js) check signup and demo rules without a database. Integration tests exercise Express routes with temporary data.

| Test file | What it verifies |
| --- | --- |
| [Authentication pages](tests/auth-views.test.js) | Guest forms, signed-in redirects and duplicate email feedback. |
| [Catalogue](tests/catalogue.test.js) | Annual demo schedules, custom fields and missing dates. |
| [Tour lifecycle](tests/tour-lifecycle.test.js) | Deactivated authors, required ratings, paid bookings and repeatable catalogue updates. |
| [Demo account](tests/demo.test.js) | Signup saves the ordinary role. The shared account cannot change its profile through the form or API, reset its password or deactivate itself. Personal profile edits work. |
| [Reviews](tests/reviews.test.js) | Two users, administrator moderation, direct and nested routes, unique reviews and rating updates. |
| [Recovery](tests/recovery.test.js) | Email link and page, single-use token, expired links, password login and invalid sessions. The transport captures email in memory. |
| [Checkout](tests/checkout.test.js) | Signed test events, incorrect amounts, retries, concurrent deliveries, delayed payment and staff removal. The suite makes no Stripe API calls. |
| [Readiness](tests/readiness.test.js) | A successful ping, a failing ping, a stalled connection and recovery. |

GitHub Actions starts MongoDB 7 for the integration tests. For the same checks locally, use a disposable MongoDB instance on a free port.

```bash
docker run --rm -d --name natours-mongo-test -p 127.0.0.1:27195:27017 mongo:7.0
TEST_MONGO_PORT=27195 npm test
docker stop natours-mongo-test
```

With the port set, each integration test file creates and drops its own randomly named database on loopback. The helper ignores `config.env` and `DATABASE`. Without a port, Node reports those tests as skipped.

### Manual checks

After a change, run the [API examples](#try-the-api) and check the affected flow locally.

- **Catalogue** — A fresh import shows nine cards. Open **Details** and check the itinerary, reviews and map.
- **Account** — With a test SMTP inbox, register at `/signup`, check the welcome message, then open `/me` and `/my-tours`. Log out and sign back in.
- **Recovery** — From `/login`, select **Forgot your password?** for a personal test account. Follow the link within 10 minutes, change the password and sign in again. Reusing the link should fail. The [automated flow](tests/recovery.test.js) captures the email locally.
- **Checkout** — With a test key, open a tour and start checkout. Cancelling should return to that tour. After a successful test checkout, check `/my-tours`.

### Troubleshooting

| Symptom | What to check |
| --- | --- |
| Server exits while reading `DATABASE` | Run from the repository root and check the filename `config.env` and the `DATABASE` entry. |
| Empty catalogue | Confirm the importer and server use the same database. Look for an import error before running it again. |
| Password reset email is missing | Use a personal test account and verify the sender, transport and `APP_URL`. Check the server logs for delivery errors. |
| Test checkout returns 503 | Check the [Stripe setup](#stripe-test-checkout) and the configured public origin. |
| Deployment shows the new commit but fails verification | Check `/ready` and the server's MongoDB connectivity. |
| Signup reports an email error | The account may already exist because it is saved before email delivery. Check the SMTP settings, restart the app and try logging in. |
| Browser still shows old behaviour | Edit source modules in `public/js/`, run `npm run build:js` and reload the page. |

## Known limitations

- The public demo uses a shared account and sample data. Keep personal information out of it.
- Checkout supports test payments only. Refunds, disputes and reconciliation of older sessions are outside the automated flow.
- A database ping checks connectivity. The catalogue, email delivery and a complete hosted test checkout still need smoke testing.

## Roadmap

### Public demo safeguards

- [x] Assign ordinary user roles on the server during signup and test the rule.
- [x] Protect the shared account from profile changes, password resets and deactivation.
- [x] Exercise the HTML profile form and API with demo and personal accounts in CI.
- [x] Enforce review ownership for edits and deletions, with explicit administrator permissions.

### Payment, recovery and deployment checks

- [x] Verify signed Stripe webhook events and create each paid booking only once.
- [x] Expand automated coverage for authorization, ratings, payment confirmation and repeated events.
- [x] Align the password reset email with its route and test invalid sessions in development and production.
- [x] Add a database readiness check alongside the version endpoint.
### Catalogue and maintenance

- [x] Handle missing review authors, require ratings and limit My Tours to active paid bookings.
- [x] Update sample itineraries and test the layout from 320 to 1366 pixels.
- [x] Move local development and CI to Node.js 24, MongoDB 7 and Parcel 2.

## Changelog

<!-- Keep the newest entry first. Link changes to their commit or PR. Refresh setup, API examples and screenshots when their behaviour changes. -->

### 1.1.0 · 2027-01-01

- [Redirect signed-in users away from login and signup and identify duplicate fields in errors](https://github.com/Hassan-A-H/Natours/pull/10).
- [Stack cards on small screens](https://github.com/Hassan-A-H/Natours/pull/11). Extended the responsive layout to forms, tour details and account pages.
- Kept reviews readable after account deactivation, excluded unrated reviews from recalculated totals and filtered My Tours by payment status.
- Replaced placeholder itineraries, added recurring sample departures and connected the footer links.
- Migrated model hooks to Mongoose 9 and added plain-text versions of the welcome and password reset emails.
- Updated the build, local database and test workflow. See [release notes and upgrade instructions](docs/releases/v1.1.0.md).

### 2026-12-28

- [Closed demo account gaps in profile updates and password recovery](https://github.com/Hassan-A-H/Natours/pull/3). Added permanent HTTP regression tests for signup, demo restrictions and personal profile edits.
- Restricted review changes to authors and admins and added database-backed checks to CI.
- Added `/ready` and made deployment verification require a successful MongoDB ping from the expected version.
- Moved Stripe test bookings to verified webhooks and added [payment and repeat delivery tests](tests/checkout.test.js).
- Added a password recovery form and single-use email links. Invalid sessions now return HTTP 401 in both environments.

### 2026-12-27

- [Automated Render deployment](https://github.com/Hassan-A-H/Natours/commit/32efb303d6e19c1e6ce553944c75ceb14ec683b7) and added live version verification for the [hosted demo](https://natours-eehj.onrender.com/).
- [Completed the Mongoose 5 to 8 migration](https://github.com/Hassan-A-H/Natours/commit/7687344334cd23cc9767b279996fd4d9bafd5e9c) and [fixed the importer](https://github.com/Hassan-A-H/Natours/commit/29b3a12de6e9a8ca3f4c77fa9011a26c923bdcbb) to avoid hashing fixture passwords twice, lock privileged seed accounts and create the demo user.
- Fixed [production error handling and logout navigation](https://github.com/Hassan-A-H/Natours/commit/85fc9129daae682c3b7ef333812d4446a4637f4f) and [reviewer names](https://github.com/Hassan-A-H/Natours/commit/a10983853073535287d058033ed29e3d3846e493) on tour pages.

### 2026-12-22 to 2026-12-24

- Added [Docker Compose](https://github.com/Hassan-A-H/Natours/commit/b43d50e1446cce1e5e347eebea3dbb4adeaef5ec), [API smoke tests](https://github.com/Hassan-A-H/Natours/commit/7d127322c8d7dd00eb9e1f0c3567b0f110fd6dde), [GitHub Actions](https://github.com/Hassan-A-H/Natours/commit/f47083ac5b83831cddebb41cad73b79d9b7cc119) and [container publishing](https://github.com/Hassan-A-H/Natours/commit/cc1a104ac78a6c7c7adcadb416d012a5dd6d052c).

### 2026-12-21

- Added the [environment template and health endpoint](https://github.com/Hassan-A-H/Natours/commit/ae66e22d5375a72008183c0588516b791ed9cc66) and [improved navigation on narrow screens](https://github.com/Hassan-A-H/Natours/commit/bd37fa15271a4953ca6739c4ae94362a0fc1c0ed).

### 2026-12-20

- [Updated Stripe Checkout](https://github.com/Hassan-A-H/Natours/commit/0388e378cd2ab8c4478653ad11abd20714d17ed0) to use payment mode, inline price data and a redirect to the hosted session URL.
- [Fixed signup](https://github.com/Hassan-A-H/Natours/commit/c9b74d650571ea4fddbee61f914f340ddfe816e1) so the handler runs when the form is submitted.
- [Updated Mapbox and the content security policy](https://github.com/Hassan-A-H/Natours/commit/06b0b07cdfa54cee3c06ae49ada9b9cd89b4d8e1) for maps, fonts and Stripe.
- [Pinned Node.js 20](https://github.com/Hassan-A-H/Natours/commit/c8444c6a1d845f7421bcb5f6d9e9121d5f727ee4) for local development.

## Contributing

Create a focused branch, describe the change and include the steps you used to verify it. For UI changes, include a screenshot with sample data. Keep credentials and personal information out of commits.

Maintained by [Hassan Ahmed](https://github.com/Hassan-A-H). The [package manifest](package.json) declares the ISC license.
