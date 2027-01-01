const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const databaseTest = require('../test-support/database');

databaseTest(
  'Auth views and duplicate email',
  async ({ t, user, request, User }) => {
    const member = await user('Member');
    // Avoid the same-second race with passwordChangedAt in isLoggedIn
    await User.findByIdAndUpdate(member.id, {
      $unset: { passwordChangedAt: 1 }
    });
    const token = jwt.sign({ id: member.id }, process.env.JWT_SECRET, {
      expiresIn: '1h'
    });
    const cookie = { cookie: `jwt=${token}` };

    await t.test('guests see login and signup forms', async () => {
      assert.equal((await request('/login')).status, 200);
      assert.equal((await request('/signup')).status, 200);
    });

    await t.test(
      'logged in users are redirected away from login and signup',
      async () => {
        const login = await request('/login', null, 'GET', null, cookie);
        assert.equal(login.status, 302);
        assert.equal(login.headers.get('location'), '/');

        const signup = await request('/signup', null, 'GET', null, cookie);
        assert.equal(signup.status, 302);
        assert.equal(signup.headers.get('location'), '/');
      }
    );

    await t.test(
      'duplicate email signup names the field and value',
      async () => {
        const response = await request('/api/v1/users/signup', null, 'POST', {
          name: 'Copy Cat',
          email: member.email,
          password: 'local-test-password',
          passwordConfirm: 'local-test-password'
        });
        assert.equal(response.status, 400);
        const body = await response.json();
        assert.match(body.message, /Duplicate field value: email/);
      }
    );
  }
);
