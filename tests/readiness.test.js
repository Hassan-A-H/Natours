const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const databaseTest = require('../test-support/database');

databaseTest(
  'Readiness reports database availability independently of health',
  async ({ t, request }) => {
    const { db } = mongoose.connection;
    const version = process.env.GIT_SHA || 'dev';
    const healthy = await request('/ready');
    assert.equal(healthy.status, 200);
    assert.equal(healthy.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await healthy.json(), { status: 'ready', version });

    await t.test('ping errors are sanitized', async sub => {
      sub.mock.method(db, 'command', async () => {
        throw new Error('private database details');
      });
      const result = await request('/ready');
      assert.equal(result.status, 503);
      assert.deepEqual(await result.json(), { status: 'unavailable' });
      assert.equal((await request('/health')).status, 200);
    });

    await t.test(
      'an unresponsive ping has a deadline',
      { timeout: 5000 },
      async sub => {
        sub.mock.method(db, 'command', () => new Promise(() => {}));
        const result = await request('/ready');
        assert.equal(result.status, 503);
        assert.deepEqual(await result.json(), { status: 'unavailable' });
      }
    );

    assert.equal((await request('/ready')).status, 200);
  }
);
