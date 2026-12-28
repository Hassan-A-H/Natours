// Review ownership: only the author (or an admin) may change a
// review. These tests run against a disposable MongoDB through
// test-support/database.js and make real HTTP requests with
// signed JWTs, like real visitors.

const assert = require('node:assert/strict');
const databaseTest = require('../test-support/database');

databaseTest(
  'Review permissions and tour ratings',
  async ({ t, user, tour, request, Review, Tour }) => {
    const [owner, other, admin] = await Promise.all([
      user('Author'),
      user('Reader'),
      user('Moderator', 'admin')
    ]);
    const first = await tour();
    const second = await tour(1);
    const direct = '/api/v1/reviews';
    const nested = `/api/v1/tours/${first.id}/reviews`;
    const wrong = `/api/v1/tours/${second.id}/reviews`;
    const body = {
      review: 'A great day',
      rating: 5,
      tour: second.id,
      user: other.id
    };
    let id;

    async function ratings(count, average) {
      const updated = await Tour.findById(first.id);
      assert.equal(updated.ratingsQuantity, count);
      assert.equal(updated.ratingsAverage, average);
    }

    await t.test(
      'creation uses the authenticated author and URL tour',
      async () => {
        const response = await request(nested, owner, 'POST', body);
        assert.equal(response.status, 201);
        ({ id } = (await response.json()).data.data);
        const saved = await Review.findById(id);
        assert.equal(saved.user.id, owner.id);
        assert.equal(saved.tour.toString(), first.id);
        assert.equal((await request(nested, owner, 'POST', body)).status, 409);
        await ratings(1, 5);
      }
    );
    await t.test(
      'other users and incorrect parent tours cannot change a review',
      async () => {
        const attempts = [
          [direct, other],
          [nested, other],
          [wrong, owner],
          [wrong, admin]
        ];
        await Promise.all(
          attempts.map(async ([url, actor]) => {
            const path = `${url}/${id}`;
            assert.equal(
              (await request(path, actor, 'PATCH', { rating: 1 })).status,
              404
            );
            assert.equal((await request(path, actor, 'DELETE')).status, 404);
          })
        );
        assert.equal((await request(`${wrong}/${id}`, owner)).status, 404);
        assert.equal((await Review.findById(id)).rating, 5);
        await ratings(1, 5);
      }
    );
    await t.test(
      'owner edits are validated and cannot transfer the review',
      async () => {
        const path = `${direct}/${id}`;
        const invalidEdits = [
          { user: other.id },
          { tour: second.id },
          { rating: 8 },
          {}
        ];
        await Promise.all(
          invalidEdits.map(async edit => {
            assert.equal(
              (await request(path, owner, 'PATCH', edit)).status,
              400
            );
          })
        );
        assert.equal(
          (await request(path, owner, 'PATCH', { rating: 3 })).status,
          200
        );
        await ratings(1, 3);
        const created = await request(direct, other, 'POST', {
          ...body,
          tour: first.id
        });
        assert.equal(created.status, 201);
        await ratings(2, 4);
        assert.equal((await request(path, owner, 'DELETE')).status, 204);
        await ratings(1, 5);
      }
    );
    await t.test(
      'admins can moderate and deleting the last review resets ratings',
      async () => {
        const path = `${nested}/${
          (await Review.findOne({ user: other.id })).id
        }`;
        assert.equal(
          (await request(path, admin, 'PATCH', { rating: 2 })).status,
          200
        );
        await ratings(1, 2);
        assert.equal((await request(path, admin, 'DELETE')).status, 204);
        assert.equal((await request(path, admin, 'DELETE')).status, 404);
        await ratings(0, 4.5);
      }
    );
  }
);
