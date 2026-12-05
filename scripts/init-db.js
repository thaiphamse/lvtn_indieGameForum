const db = require('../models/index');
const classifications = require('../configs/classifications.json');
const genres = require('../configs/genres.json');
const tags = require('../configs/tags.json');

const DEFAULT_ROLES = ['User', 'Admin'];
const DEFAULT_PAYMENT_METHODS = ['vnpay', 'paypal'];

async function seedDefaults() {
  for (const name of DEFAULT_ROLES) {
    await db.role.findOrCreate({
      where: { name },
      defaults: { name },
    });
  }

  for (const classification of classifications) {
    await db.classification.findOrCreate({
      where: { name: classification.VIName },
      defaults: {
        name: classification.VIName,
        description: classification.description,
      },
    });
  }

  for (const genre of genres) {
    await db.genre.findOrCreate({
      where: { name: genre.name },
      defaults: {
        name: genre.name,
        description: genre.description,
      },
    });
  }

  for (const tag of tags) {
    await db.tag.findOrCreate({
      where: { name: tag.name },
      defaults: {
        name: tag.name,
        description: tag.description,
      },
    });
  }

  for (const name of DEFAULT_PAYMENT_METHODS) {
    await db.payment_method.findOrCreate({
      where: { name },
      defaults: { name },
    });
  }
}

async function initDb() {
  await db.sequelize.sync();
  await seedDefaults();
  console.log('Synced db.');
}

if (require.main === module) {
  require('../configs/env');
  initDb()
    .then(() => db.sequelize.close())
    .catch((err) => {
      console.error('Failed to sync db:', err.message);
      process.exit(1);
    });
}

module.exports = { initDb, seedDefaults };
