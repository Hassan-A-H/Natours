const assert = require('node:assert/strict');
const { test } = require('node:test');
const { sampleChanges, presentTour } = require('../utils/catalogue');
const seeds = require('../dev-data/data/tours.json');
const legacy = require('../dev-data/data/legacy-catalogue.json');

test('all nine original demo tours get current copy and future dates without a reimport', () => {
  const now = new Date('2031-12-31T12:00:00Z');
  assert.equal(seeds.length, 9);
  for (const seed of seeds) {
    const original = legacy[seed._id];
    const old = {
      _id: seed._id,
      summary: original.summary,
      description: 'A custom description',
      startDates: original.dates.map((d) => new Date(d)),
    };
    const next = sampleChanges(old, now);
    assert.equal(next.summary, seed.summary);
    assert.equal(next.description, undefined);
    assert.doesNotMatch(seed.description, /lorem ipsum/i);
    assert.ok(next.startDates.every((d) => d > now));
    assert.deepEqual(sampleChanges({ ...old, ...next }, now), {});
    assert.deepEqual(sampleChanges(seed, now).startDates, next.startDates);
  }
});

test('custom copy and dates survive, with a fallback for missing dates', () => {
  const now = new Date('2031-12-31T12:00:00Z');
  const tour = {
    _id: seeds[0]._id,
    description: 'My itinerary',
    summary: 'Updated',
    startDates: [
      new Date('2034-01-01'),
      new Date('2032-04-04'),
      new Date('2030-01-01'),
    ],
  };
  assert.deepEqual(sampleChanges(tour, now), {});
  const doc = { toObject: () => ({ ...tour }) };
  assert.equal(presentTour(doc, now).nextDeparture, 'Apr 4, 2032');
  tour.startDates = [];
  assert.equal(presentTour(doc, now).nextDeparture, 'Dates pending');
});
