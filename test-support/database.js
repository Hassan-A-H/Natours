// Test harness for database-backed integration tests.
//
// Without TEST_MONGO_PORT these tests skip themselves, so plain
// `npm test` works anywhere. With it, each test file gets its own
// randomly named database on 127.0.0.1, dropped afterwards. The
// application's DATABASE and config.env are never used, so real
// data cannot be touched by a test run.

const { test } = require('node:test');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const tours = require('../dev-data/data/tours.json');

const port = process.env.TEST_MONGO_PORT;
const skip = port ? false : 'Set TEST_MONGO_PORT to run with local MongoDB';

module.exports = (name, run) =>
  test(name, { skip }, async t => {
    if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
      throw new Error('TEST_MONGO_PORT must be a local TCP port');
    }
    Object.assign(process.env, {
      NODE_ENV: 'production',
      JWT_SECRET: randomUUID(),
      JWT_EXPIRES_IN: '1h',
      JWT_COOKIE_EXPIRES_IN: '1',
      STRIPE_SECRET_KEY: 'sk_test_local_fixture',
      EMAIL_FROM: 'test@example.com'
    });
    // The app is required only after the test environment above
    // is set, because app.js reads it while loading.
    // eslint-disable-next-line global-require
    const app = require('../app');
    const { User, Tour } = mongoose.models;
    // Never use the application's DATABASE or load config.env.
    const dbName = `natours_test_${randomUUID().replaceAll('-', '')}`;
    await mongoose.connect(`mongodb://127.0.0.1:${port}/${dbName}`, {
      serverSelectionTimeoutMS: 10000
    });
    let server;
    t.after(async () => {
      try {
        if (server) await new Promise(resolve => server.close(resolve));
        if (mongoose.connection.name === dbName)
          await mongoose.connection.dropDatabase();
      } finally {
        await mongoose.disconnect();
      }
    });
    await Promise.all(
      Object.values(mongoose.models).map(model => model.init())
    );
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}`;
    process.env.APP_URL = base;

    function user(userName, role = 'user', email = `${userName}@example.com`) {
      const password = randomUUID();
      return User.create({
        name: userName,
        email,
        role,
        password,
        passwordConfirm: password
      });
    }
    function tour(i = 0) {
      return Tour.create({ ...tours[i], guides: [] });
    }
    function request(path, actor, method = 'GET', body, headers = {}) {
      headers = { ...headers };
      if (actor) {
        const token = jwt.sign({ id: actor.id }, process.env.JWT_SECRET, {
          expiresIn: '1h'
        });
        headers.authorization = `Bearer ${token}`;
      }
      if (body && typeof body === 'object') {
        headers['content-type'] = 'application/json';
        body = JSON.stringify(body);
      }
      // Node 20 provides fetch globally; the lint config predates it.
      // eslint-disable-next-line no-undef
      return fetch(`${base}${path}`, {
        method,
        headers,
        body,
        redirect: 'manual'
      });
    }
    await run({ t, base, user, tour, request, ...mongoose.models });
  });
