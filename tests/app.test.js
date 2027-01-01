/* global fetch */
process.env.NODE_ENV = 'development';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const app = require('../app');

let server;
let baseUrl;

before(async () => {
  // Port 0 = "pick any free port" — never clashes with your running app.
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('GET /health answers ok', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.strictEqual(res.status, 200);
  const body = await res.json();
  assert.strictEqual(body.status, 'ok');
});

test('unknown route gives 404', async () => {
  const res = await fetch(`${baseUrl}/this-route-does-not-exist`);
  assert.strictEqual(res.status, 404);
});

test('GET /api/v1/users/me without login gives 401', async () => {
  const res = await fetch(`${baseUrl}/api/v1/users/me`);
  assert.strictEqual(res.status, 401);
});

test('GET /ready returns 503 when disconnected', async () => {
  const response = await fetch(`${baseUrl}/ready`);
  assert.strictEqual(response.status, 503);
  assert.deepStrictEqual(await response.json(), { status: 'unavailable' });
});
