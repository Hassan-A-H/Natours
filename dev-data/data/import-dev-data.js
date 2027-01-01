const fs = require('fs');
const { sampleChanges } = require('../../utils/catalogue');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Tour = require('../../models/tourModel');
const User = require('../../models/userModel');
const Review = require('../../models/reviewModel');

dotenv.config({ path: './config.env' });

const DB = process.env.DATABASE.replace(
  '<PASSWORD>',
  process.env.DATABASE_PASSWORD
);

mongoose
  .connect(DB)
  .then(() => console.log('Connecting to database was successful👏'));

// Read JSON file
const tours = JSON.parse(fs.readFileSync(`${__dirname}/tours.json`, 'utf8'));
const users = JSON.parse(fs.readFileSync(`${__dirname}/users.json`, 'utf8'));
const reviews = JSON.parse(
  fs.readFileSync(`${__dirname}/reviews.json`, 'utf8')
);

// Import Data into DB
const importData = async () => {
  try {
    await Tour.create(tours.map(tour => ({ ...tour, ...sampleChanges(tour) })));

    // Write through the native driver: no validation, no save hooks,
    // so the already-hashed passwords are stored exactly as they are.
    // _id strings must become real ObjectIds so populate() can match them.
    await User.collection.insertMany(
      users.map(user => ({
        ...user,
        _id: new mongoose.Types.ObjectId(user._id)
      }))
    ); 

    // Lock admin/guide accounts: seeded password is well known,
    // so replace it with a random unknown one
    const lockedPassword = await bcrypt.hash(
      crypto.randomBytes(32).toString('hex'),
      12
    );
    await User.updateMany(
      { role: { $ne: 'user' } },
      { password: lockedPassword }
    );

    // Public demo account, created normally so the
    // pre-save hook hashes its password exactly once
    await User.create({
      name: 'Demo User',
      email: 'demo@natours.dev',
      password: 'demo1234',
      passwordConfirm: 'demo1234',
      role: 'user',
      photo: 'default.jpg'
    });

    await Review.create(reviews);
    // Parallel saves can finish out of order. Recalculate once all reviews exist.
    await Promise.all(tours.map(tour =>
      Review.calcAverageRatings(new mongoose.Types.ObjectId(tour._id))
    ));

    console.log('Data successfully imported!');
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
  process.exit();
};

// Delete all Data from DB
const deleteData = async () => {
  try {
    await Tour.deleteMany();
    await User.deleteMany();
    await Review.deleteMany();
    console.log('Data successfully deleted!');
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
  process.exit();
};

// console.log(process.argv);

if (process.argv[2] === '--import') {
  importData();
} else if (process.argv[2] === '--delete') {
  deleteData();
}
