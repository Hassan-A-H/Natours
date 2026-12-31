const assert = require('node:assert/strict');
const databaseTest = require('../test-support/database');
const stripe = require('../utils/stripe');

databaseTest(
  'Stripe test checkout',
  async ({ t, base, user, tour, request, Booking }) => {
    const customer = await user('Guest');
    const admin = await user('Staff', 'admin');
    const trip = await tour();
    const path = `/api/v1/bookings/checkout-session/${trip.id}`;
    const secret = 'whsec_local_test_only';
    const id = 'cs_test_fixture';
    const url = 'https://example.com/checkout';
    let session;
    t.mock.method(stripe.checkout.sessions, 'create', async options => {
      session = {
        id,
        livemode: false,
        mode: options.mode,
        payment_status: 'paid',
        metadata: options.metadata,
        client_reference_id: options.client_reference_id,
        currency: options.line_items[0].price_data.currency,
        amount_total: options.line_items[0].price_data.unit_amount
      };
      assert.equal(options.success_url, `${base}/my-tours?checkout=return`);
      assert.equal(options.cancel_url, `${base}/tour/${trip.slug}`);
      return { ...session, url };
    });

    function deliver(
      changes = {},
      type = 'checkout.session.completed',
      signingKey = secret
    ) {
      const payload = JSON.stringify(
        {
          id: 'evt_local',
          type,
          livemode: false,
          data: { object: { ...session, ...changes } }
        },
        null,
        2
      );
      const signature = stripe.webhooks.generateTestHeaderString({
        payload,
        secret: signingKey
      });
      return request('/webhook-checkout', null, 'POST', payload, {
        'content-type': 'application/json',
        'stripe-signature': signature
      });
    }

    await t.test(
      'checkout needs configuration and quotes the database price',
      async () => {
        delete process.env.STRIPE_WEBHOOK_SECRET;
        assert.equal((await request(path, customer)).status, 503);
        process.env.STRIPE_WEBHOOK_SECRET = secret;
        const response = await request(path, customer);
        assert.equal(response.status, 200);
        assert.deepEqual((await response.json()).session, { id, url });
        assert.equal(session.metadata.user, customer.id);
        assert.equal(session.metadata.tour, trip.id);
        assert.equal(session.amount_total, trip.price * 100);
      }
    );

    await t.test(
      'browser navigation, invalid signatures and unpaid events never book',
      async sub => {
        const query = new URLSearchParams({
          user: customer.id,
          tour: trip.id,
          price: '1'
        });
        assert.equal((await request(`/?${query}`)).status, 200);
        assert.equal(
          (await request('/my-tours?checkout=return', customer)).status,
          200
        );
        assert.equal(
          (await deliver({}, undefined, 'whsec_different')).status,
          400
        );
        assert.equal((await deliver({ payment_status: 'unpaid' })).status, 200);
        assert.equal(
          (await deliver({}, 'checkout.session.expired')).status,
          200
        );
        assert.equal((await deliver({ metadata: {} })).status, 200);
        const logger = sub.mock.method(console, 'error', () => {});
        assert.equal((await deliver({ amount_total: 1 })).status, 500);
        assert.equal(logger.mock.callCount(), 1);
        assert.equal(await Booking.countDocuments(), 0);
      }
    );

    await t.test(
      'concurrent deliveries and delayed confirmations book exactly once',
      async () => {
        const responses = await Promise.all([deliver(), deliver(), deliver()]);
        responses.forEach(response => assert.equal(response.status, 200));
        assert.equal(
          (await deliver({}, 'checkout.session.async_payment_succeeded'))
            .status,
          200
        );
        assert.equal(await Booking.countDocuments(), 1);
        const saved = await Booking.findOne({ stripeSessionId: id });
        assert.equal(saved.price, trip.price);
        assert.equal(saved.user.id, customer.id);
        assert.equal(saved.tour.id, trip.id);
        assert.equal(saved.paid, true);
        assert.match(
          await (await request('/my-tours', customer)).text(),
          new RegExp(trip.name)
        );
        const delayed = { id: 'cs_test_delayed' };
        assert.equal(
          (await deliver(delayed, 'checkout.session.async_payment_succeeded'))
            .status,
          200
        );
        assert.equal(await Booking.countDocuments(), 2);
      }
    );

    await t.test(
      'staff removal survives redelivery and manual bookings still work',
      async () => {
        const saved = await Booking.findOne({ stripeSessionId: id });
        const bookings = '/api/v1/bookings';
        const receipt = `${bookings}/${saved.id}`;
        assert.equal(
          (await request(receipt, admin, 'PATCH', { stripeSessionId: 'other' }))
            .status,
          400
        );
        assert.equal((await request(receipt, admin, 'DELETE')).status, 204);
        assert.equal((await deliver()).status, 200);
        assert.equal((await request(receipt, admin)).status, 404);
        assert.equal(await Booking.countDocuments({ stripeSessionId: id }), 1);
        const manual = { tour: trip.id, user: customer.id, price: trip.price };
        assert.equal(
          (await request(bookings, admin, 'POST', manual)).status,
          201
        );
        assert.equal(
          (await request(bookings, admin, 'POST', manual)).status,
          201
        );
        assert.equal((await Booking.find()).length, 3);
      }
    );
  }
);
