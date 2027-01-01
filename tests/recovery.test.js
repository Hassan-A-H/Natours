const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const Email = require('../utils/email');
const databaseTest = require('../test-support/database');

databaseTest('Account recovery', async ({ t, base, user, request, User }) => {
  const account = await user('Traveller');
  const sent = [];
  t.mock.method(Email.prototype, 'newTransport', () => ({
    sendMail: async mail => sent.push(mail)
  }));
  const root = '/api/v1/users/';
  const forgot = email =>
    request(`${root}forgotpassword`, null, 'POST', { email });
  const password = 'new-test-password';
  const reset = (token, passwordConfirm = password) =>
    request(`${root}resetpassword`, null, 'PATCH', {
      token,
      password,
      passwordConfirm
    });
  let token;

  await t.test(
    'login, email link and reset form use the browser flow',
    async () => {
      assert.match(
        await (await request('/login')).text(),
        /href="\/forgot-password"/
      );
      assert.match(
        await (await request('/forgot-password')).text(),
        /id="email"/
      );
      const unknown = await forgot('absent@example.com');
      assert.equal(unknown.status, 200);
      assert.equal(sent.length, 0);
      const known = await forgot(account.email);
      assert.equal(known.status, 200);
      assert.deepEqual(await known.json(), await unknown.json());
      assert.equal(sent.length, 1);
      const link = new URL(
        sent[0].html.match(/href="([^"]+\/reset-password#[a-f0-9]{64})"/)[1]
      );
      assert.equal(link.origin, base);
      assert.ok(sent[0].text.includes(link.href));
      assert.match(sent[0].text, /10 minutes/);
      token = link.hash.slice(1);
      const page = await request(link.pathname);
      assert.equal(page.status, 200);
      const html = await page.text();
      assert.match(html, /id="passwordConfirm"/);
      assert.match(html, /passwordRecovery\.js/);
      assert.doesNotMatch(html, /bundle\.js|js\.stripe\.com/);
      assert.equal((await request('/js/passwordRecovery.js')).status, 200);
    }
  );

  await t.test(
    'only one simultaneous reset succeeds and the new password works',
    async () => {
      assert.equal((await reset(token, 'wrong')).status, 400);
      const responses = await Promise.all([reset(token), reset(token)]);
      assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]);
      assert.equal((await reset(token)).status, 400);
      const saved = await User.findById(account.id);
      assert.equal(saved.passwordResetToken, undefined);
      assert.equal(saved.passwordResetExpires, undefined);
      const login = await request(`${root}login`, null, 'POST', {
        email: account.email,
        password
      });
      assert.equal(login.status, 200);
    }
  );

  await t.test(
    'expired links fail and the original API route remains available',
    async () => {
      const current = await User.findById(account.id);
      const expired = current.createResetPasswordToken();
      current.passwordResetExpires = new Date(0);
      await current.save({ validateBeforeSave: false });
      assert.equal((await reset(expired)).status, 400);
      const valid = current.createResetPasswordToken();
      await current.save({ validateBeforeSave: false });
      const result = await request(
        `${root}resetpassword/${valid}`,
        null,
        'PATCH',
        {
          password,
          passwordConfirm: password
        }
      );
      assert.equal(result.status, 200);
    }
  );

  await t.test(
    'invalid and expired sessions return 401 in both environments',
    async () => {
      const expired = jwt.sign({ id: account.id }, process.env.JWT_SECRET, {
        expiresIn: -1
      });
      const original = process.env.NODE_ENV;

      // The same two bad sessions must be rejected in
      // development and in production
      const checkMode = async mode => {
        process.env.NODE_ENV = mode;
        const invalid = await request(`${root}me`, null, 'GET', null, {
          cookie: 'jwt=invalid'
        });
        assert.equal(invalid.status, 401);
        const stale = await request(`${root}me`, null, 'GET', null, {
          cookie: `jwt=${expired}`
        });
        assert.equal(stale.status, 401);
      };

      try {
        await checkMode('production');
        await checkMode('development');
      } finally {
        process.env.NODE_ENV = original;
      }
    }
  );
});
