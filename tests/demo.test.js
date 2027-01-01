const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const Email = require('../utils/email');
const databaseTest = require('../test-support/database');

databaseTest(
  'Public demo and ordinary accounts',
  async ({ t, base, user, request, User }) => {
    const demo = await user('Demo', 'user', 'demo@natours.dev');
    const root = '/api/v1/users/';
    const original = await User.findById(demo.id).select('+password');
    const email = 'personal@example.com';
    const password = 'local-test-password';
    const sent = [];
    t.mock.method(Email.prototype, 'newTransport', () => ({
      sendMail: async mail => sent.push(mail)
    }));
    const recovery = t.mock.method(
      Email.prototype,
      'sendPasswordReset',
      async () => {}
    );

    function profileForm(actor) {
      const token = jwt.sign({ id: actor.id }, process.env.JWT_SECRET, {
        expiresIn: '1h'
      });
      const data = new URLSearchParams({
        name: 'Updated',
        email: 'updated@example.com'
      });
      return request('/submit-user-data', null, 'POST', data.toString(), {
        cookie: `jwt=${token}`,
        'content-type': 'application/x-www-form-urlencoded'
      });
    }

    await t.test('the HTML profile route blocks the demo cookie', async () => {
      const response = await profileForm(demo);
      assert.equal(response.status, 403);
      assert.match(response.headers.get('content-type'), /text\/html/);
      const saved = await User.findById(demo.id);
      assert.equal(saved.name, original.name);
      assert.equal(saved.email, original.email);
    });

    await t.test(
      'API profile, password, recovery and deactivation guards are active',
      async () => {
        const edit = await request(`${root}updateMe`, demo, 'PATCH', { email });
        assert.equal(edit.status, 403);
        const change = await request(`${root}updateMyPassword`, demo, 'PATCH', {
          password,
          passwordConfirm: password,
          passwordCurrent: 'unused'
        });
        assert.equal(change.status, 403);
        assert.equal(
          (await request(`${root}deleteMe`, demo, 'DELETE')).status,
          403
        );
        const forgot = await request(`${root}forgotpassword`, null, 'POST', {
          email: '  DEMO@NATOURS.DEV '
        });
        assert.equal(forgot.status, 403);
        assert.equal(recovery.mock.callCount(), 0);
        const saved = await User.findById(demo.id).select('+active +password');
        assert.equal(saved.email, original.email);
        assert.equal(saved.active, true);
        assert.equal(saved.password, original.password);
        assert.equal(saved.passwordResetToken, undefined);
        const token = saved.createResetPasswordToken();
        await saved.save({ validateBeforeSave: false });
        const result = await request(`${root}resetpassword`, null, 'PATCH', {
          token,
          password,
          passwordConfirm: password
        });
        assert.equal(result.status, 403);
        assert.equal(
          (await User.findById(demo.id).select('+password')).password,
          original.password
        );
      }
    );

    await t.test(
      'signup stores the normal role and personal profile updates work',
      async () => {
        const response = await request(`${root}signup`, null, 'POST', {
          name: 'Personal',
          email,
          password,
          passwordConfirm: password,
          role: 'admin'
        });
        assert.equal(response.status, 201);
        assert.equal(sent.length, 1);
        assert.equal(sent[0].to, email);
        assert.ok(sent[0].text.includes(`${base}/me`));
        assert.ok(sent[0].html.includes(`href="${base}/me"`));
        const personal = await User.findOne({ email });
        assert.equal(personal.role, 'user');
        assert.equal((await profileForm(personal)).status, 200);
        const updated = await User.findById(personal.id);
        assert.equal(updated.name, 'Updated');
        assert.equal(updated.email, 'updated@example.com');
      }
    );
  }
);
