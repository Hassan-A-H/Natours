const mongoose = require('mongoose');
const { sampleChanges } = require('../../utils/catalogue');
const seeds = require('./tours.json');

async function refreshDemo(
  collection,
  { apply = false, now = new Date() } = {},
) {
  const ids = seeds.map((seed) => new mongoose.Types.ObjectId(seed._id));
  const pending = [];
  for await (const tour of collection.find({ _id: { $in: ids } })) {
    const changes = sampleChanges(tour, now);
    const fields = Object.keys(changes);
    if (!fields.length) continue;
    pending.push({ name: tour.name, fields });
    if (!apply) continue;

    // Only update fields that still match the values we just read.
    const expected = { _id: tour._id };
    for (const key of fields) expected[key] = tour[key];
    const result = await collection.updateOne(expected, { $set: changes });
    if (result.matchedCount !== 1) {
      throw new Error(
        `${tour.name} changed during the refresh. Preview again.`,
      );
    }
  }
  return pending;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== '--apply')) {
    throw new Error('Use npm run demo:refresh with an optional -- --apply.');
  }
  const apply = args.length === 1;
  require('dotenv').config({ path: './config.env', quiet: true });
  const { DATABASE, DATABASE_PASSWORD } = process.env;
  if (!DATABASE) throw new Error('Set DATABASE in config.env first.');
  const url = DATABASE.replace('<PASSWORD>', () => DATABASE_PASSWORD || '');
  await mongoose.connect(url, { serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;
  console.log(
    `${apply ? 'Applying changes to' : 'Preview for'} ${db.databaseName}`,
  );
  const rows = await refreshDemo(db.collection('tours'), { apply });
  for (const row of rows) console.log(`${row.name} — ${row.fields.join(', ')}`);
  console.log(`${rows.length} tours ${apply ? 'updated' : 'would change'}.`);
}

if (require.main === module) {
  main()
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = refreshDemo;
