const mongoose = require('mongoose');

module.exports = async function readiness(req, res) {
  res.set('Cache-Control', 'no-store');
  const { connection } = mongoose;
  const unavailable = () => res.status(503).json({ status: 'unavailable' });
  if (connection.readyState !== 1 || !connection.db) return unavailable();

  let timer;
  try {
    const result = await Promise.race([
      connection.db.command({ ping: 1 }, { timeoutMS: 1500 }),
      new Promise(resolve => {
        timer = setTimeout(() => resolve(null), 2000);
      })
    ]);
    if (!result || result.ok !== 1) return unavailable();
    return res
      .status(200)
      .json({ status: 'ready', version: process.env.GIT_SHA || 'dev' });
  } catch {
    return unavailable();
  } finally {
    clearTimeout(timer);
  }
};
