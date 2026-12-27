// Tests for the access-control rules: signup must never accept
// a role from the client, and the shared demo account must
// refuse account-changing requests. No database is needed:
// User.create and the welcome email are replaced with fakes.

process.env.NODE_ENV = 'development';
process.env.JWT_SECRET = 'test-secret';
process.env.JWT_EXPIRES_IN = '1d';
process.env.JWT_COOKIE_EXPIRES_IN = 1;

const { test } = require('node:test');
const assert = require('node:assert');

const User = require('../models/userModel');
const Email = require('../utils/email');
const authController = require('../controllers/authController');

test('signup ignores a role sent by the client', async () => {
  //1) Replace the database write and the welcome email with
  //   fakes that only record what signup tried to create

  let createdWith;
  const originalCreate = User.create;
  const originalWelcome = Email.prototype.sendWelcomeEmail;

  User.create = async data => {
    createdWith = data;
    return { ...data, _id: '507f1f77bcf86cd799439011' };
  };
  Email.prototype.sendWelcomeEmail = async () => {};

  try {
    //2) Simulate a signup request that tries to become admin

    const req = {
      body: {
        name: 'Mallory',
        email: 'mallory@example.com',
        password: 'password123',
        passwordConfirm: 'password123',
        role: 'admin'
      },
      protocol: 'http',
      get: () => 'localhost:3000'
    };
    const res = {
      cookie() {},
      status() {
        return this;
      },
      json() {}
    };

    await authController.signup(req, res, err => {
      if (err) throw err;
    });

    //3) The role must not reach User.create at all, so the
    //   schema default ('user') is what gets saved

    assert.strictEqual(createdWith.role, undefined);
  } finally {
    User.create = originalCreate;
    Email.prototype.sendWelcomeEmail = originalWelcome;
  }
});

test('demo account cannot be changed', () => {
  // The guard must pass a 403 error to next() for the demo user

  const req = { user: { email: 'demo@natours.dev' } };
  let passedError;
  authController.protectDemoAccount(req, {}, err => {
    passedError = err;
  });
  assert.ok(passedError);
  assert.strictEqual(passedError.statusCode, 403);
});

test('normal account passes the demo guard', () => {
  // Every other user continues without an error

  const req = { user: { email: 'someone@example.com' } };
  let passedError = 'not called';
  authController.protectDemoAccount(req, {}, err => {
    passedError = err;
  });
  assert.strictEqual(passedError, undefined);
});

test('demo password recovery is blocked for any email casing', async () => {
  // The guard must see through uppercase/space variations,
  // because the database stores emails lowercase

  const req = { body: { email: '  DEMO@NATOURS.DEV  ' } };
  let passedError;
  await authController.forgotpassword(req, {}, err => {
    passedError = err;
  });
  assert.ok(passedError);
  assert.strictEqual(passedError.statusCode, 403);
});

test('demo password reset completion is blocked', async () => {
  // Even if a reset token exists, saving a new password
  // for the demo account must be refused

  const originalFindOne = User.findOne;
  let saved = false;
  User.findOne = async () => ({
    email: 'demo@natours.dev',
    save: async () => {
      saved = true;
    }
  });

  try {
    const req = {
      params: { token: 'any-token' },
      body: { password: 'newpassword123', passwordConfirm: 'newpassword123' }
    };
    let passedError;
    await authController.resetPassword(req, {}, err => {
      passedError = err;
    });
    assert.ok(passedError);
    assert.strictEqual(passedError.statusCode, 403);
    assert.strictEqual(saved, false);
  } finally {
    User.findOne = originalFindOne;
  }
});
