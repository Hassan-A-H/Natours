const assert = require('node:assert/strict');
const databaseTest = require('../test-support/database');

databaseTest(
  'Reviews, departures and confirmed bookings',
  async ({ t, user, tour, request, Tour, Review, Booking }) => {
    const author = await user('Reviewer');
    const guest = await user('Traveller');
    const first = await tour();
    const second = await tour(1);
    const path = '/api/v1/tours/' + first.id + '/reviews';
    const review = 'The sunrise was worth the early start.';

    await t.test('the tour includes readable stops before the map loads', async () => {
      const page = await request('/tour/' + first.slug);
      assert.equal(page.status, 200);
      const html = await page.text();
      const itinerary = html.match(/<div class="route-stops">([\s\S]*?)<\/div>/);
      assert.ok(itinerary);
      for (const stop of first.locations) {
        assert.ok(itinerary[1].includes(stop.description));
        assert.ok(itinerary[1].includes('Day ' + stop.day));
      }
    });

    await t.test(
      'missing and invalid ratings cannot change statistics',
      async () => {
        for (const body of [
          { review },
          { review, rating: null },
          { review, rating: 0 },
          { review, rating: 6 },
        ]) {
          assert.equal((await request(path, author, 'POST', body)).status, 400);
        }
        assert.equal(await Review.countDocuments(), 0);
        // A text-only review from an older database remains readable.
        await Review.collection.insertOne({
          user: guest._id,
          tour: first._id,
          review: 'A quiet beach.',
        });
        const res = await request(path, author, 'POST', { review, rating: 5 });
        assert.equal(res.status, 201);
        const { id } = (await res.json()).data.data;
        const edit = await request(path + '/' + id, author, 'PATCH', {
          rating: null,
        });
        assert.equal(edit.status, 400);
        const saved = await Tour.findById(first.id);
        assert.equal(saved.ratingsQuantity, 1);
        assert.equal(saved.ratingsAverage, 5);
      },
    );

    await t.test('the tour still renders when a reviewer leaves', async () => {
      const url = '/tour/' + first.slug;
      assert.match(await (await request(url)).text(), /Reviewer/);
      assert.equal(
        (await request('/api/v1/users/deleteMe', author, 'DELETE')).status,
        204,
      );
      const page = await request(url);
      assert.equal(page.status, 200);
      const html = await page.text();
      assert.match(html, /Deleted user/);
      assert.match(html, /default\.jpg/);
      assert.ok(html.includes(review));
      assert.ok(html.includes('A quiet beach.'));
      assert.doesNotMatch(html, /Reviewer/);
    });

    await t.test(
      'My Tours shows only paid, active bookings for this account',
      async () => {
        const viewer = await user('Another');
        const order = { user: guest.id, tour: first.id, price: first.price };
        await Booking.create({ ...order, paid: false });
        await Booking.create({ ...order, user: viewer.id, paid: true });
        await Booking.create({
          ...order,
          removedAt: new Date(),
          paid: true,
          stripeSessionId: 'cs_test_gone',
        });
        await Booking.create({
          ...order,
          tour: second.id,
          price: second.price,
          paid: true,
        });
        const page = await request('/my-tours', guest);
        assert.equal(page.status, 200);
        const html = await page.text();
        assert.ok(html.includes(second.name));
        assert.ok(!html.includes(first.name));
      },
    );
    await t.test(
      'preview leaves the sample database intact and applying twice is safe',
      async () => {
        const refresh = require('../dev-data/data/refresh-demo');
        const original = require('../dev-data/data/legacy-catalogue.json')[
          first.id
        ];
        const startDates = original.dates.map((value) => new Date(value));
        const description = 'A custom route for this season.';
        await Tour.updateOne(
          { _id: first._id },
          {
            $set: { summary: original.summary, startDates, description },
          },
        );
        const now = new Date('2031-12-30T12:00:00Z');
        const collection = Tour.db.db.collection('tours');
        const before = await collection.findOne({ _id: first._id });
        const preview = await refresh(collection, { now });
        const fields = preview.find((row) => row.name === first.name).fields;
        assert.deepEqual(fields, ['summary', 'startDates']);
        assert.deepEqual(await collection.findOne({ _id: first._id }), before);
        assert.deepEqual(
          await refresh(collection, { apply: true, now }),
          preview,
        );
        const saved = await Tour.findById(first._id);
        assert.equal(saved.description, description);
        assert.ok(saved.startDates.every((value) => value > now));
        assert.deepEqual(await refresh(collection, { apply: true, now }), []);
      },
    );
  },
);
