const { createHash } = require('node:crypto');
const seeds = require('../dev-data/data/tours.json');
const legacy = require('../dev-data/data/legacy-catalogue.json');
const samples = new Map(seeds.map((tour) => [tour._id, tour]));
const label = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

function nextSeason(dates, now) {
  return dates
    .map((value) => {
      const date = new Date(value);
      date.setUTCFullYear(now.getUTCFullYear());
      if (date <= now) date.setUTCFullYear(now.getUTCFullYear() + 1);
      return date;
    })
    .sort((a, b) => a - b);
}

// Only the bundled sample itineraries recur annually. Never invent dates for
// a custom tour or replace a schedule that an administrator has edited.
function sampleChanges(tour, now = new Date()) {
  const id = String(tour._id);
  const seed = samples.get(id);
  if (!seed) return {};
  const old = legacy[id];
  const changes = {};
  if (tour.summary === old.summary) changes.summary = seed.summary;
  // Match the exact old placeholder, preserving any hand-edited description.
  if (
    createHash('sha256')
      .update(tour.description || '')
      .digest('hex') === old.originalDescription
  ) {
    changes.description = seed.description;
  }
  if (tour.locations?.some((stop) => stop.description === 'West Key')) {
    changes.locations = tour.locations.map((stop) =>
      stop.description === 'West Key'
        ? { ...stop, description: 'Key West' }
        : stop,
    );
  }
  const dates = (tour.startDates || []).map((d) => new Date(d).toISOString());
  const original = old.dates;
  const sameSeason = (values) =>
    values
      .map((d) => d.slice(4))
      .sort()
      .join();
  if (
    dates.join() === original.join() ||
    (sameSeason(dates) === sameSeason(seed.startDates) &&
      dates.some((day) => new Date(day) <= now))
  ) {
    const upcoming = nextSeason(seed.startDates, now);
    if (dates.join() !== upcoming.map((d) => d.toISOString()).join())
      changes.startDates = upcoming;
  }
  return changes;
}

function presentTour(doc, now = new Date()) {
  const tour = doc.toObject({ virtuals: true });
  Object.assign(tour, sampleChanges(tour, now));
  const next = tour.startDates
    ?.filter((date) => date > now)
    .sort((a, b) => a - b)[0];
  tour.nextDeparture = next ? label.format(next) : 'Dates pending';
  return tour;
}

module.exports = { sampleChanges, presentTour };
