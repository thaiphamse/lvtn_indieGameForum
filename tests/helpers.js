const bcrypt = require('bcrypt');
const request = require('supertest');
const env = require('../configs/env');
const db = require('../models/index');
const app = require('../app');
const { seedDefaults } = require('../scripts/init-db');

let userSeq = 0;
let projectSeq = 0;

function assertTestDatabase(dbName) {
  if (!dbName || !dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to reset database "${dbName || ''}": database name must end with "_test"`,
    );
  }
}

async function resetDb({ seed = true } = {}) {
  assertTestDatabase(env.DB_NAME);
  assertTestDatabase(db.sequelize.config.database);

  await db.sequelize.query('SET FOREIGN_KEY_CHECKS = 0');
  try {
    await db.sequelize.sync({ force: true });
  } finally {
    await db.sequelize.query('SET FOREIGN_KEY_CHECKS = 1');
  }

  userSeq = 0;
  projectSeq = 0;

  if (seed) {
    await seedDefaults();
  }
}

async function createUser({
  role = 'User',
  username,
  password = 'Password123!',
  email,
  name,
  isActive = true,
} = {}) {
  const normalizedRole = role.toLowerCase() === 'admin' ? 'Admin' : 'User';
  const [roleRow] = await db.role.findOrCreate({
    where: { name: normalizedRole },
    defaults: { name: normalizedRole },
  });

  const seq = ++userSeq;
  const finalUsername = username || `u${seq}`;
  const finalEmail = email || `${finalUsername}@test.local`;
  const passwordHash = await bcrypt.hash(password, 4);

  const user = await db.user.create({
    name: name || `Test User ${seq}`,
    username: finalUsername,
    password: passwordHash,
    email: finalEmail,
    isActive,
    roleId: roleRow.id,
  });

  return { user, password };
}

async function loginAs(user, password) {
  const agent = request.agent(app);
  const res = await agent
    .post('/auth/login/password')
    .type('form')
    .send({ username: user.username, password });

  if (res.status !== 303) {
    throw new Error(`loginAs failed for "${user.username}" with HTTP ${res.status}`);
  }

  return agent;
}

async function createProject(owner, attrs = {}) {
  const { coverImage = true, ...projectAttrs } = attrs;

  let classificationId = projectAttrs.classificationId;
  if (!classificationId) {
    const [classification] = await db.classification.findOrCreate({
      where: { name: 'Trò chơi' },
      defaults: { name: 'Trò chơi', description: 'Default test classification' },
    });
    classificationId = classification.id;
  }

  let genreId = projectAttrs.genreId;
  if (!genreId) {
    const [genre] = await db.genre.findOrCreate({
      where: { name: 'Hành động' },
      defaults: { name: 'Hành động', description: 'Default test genre' },
    });
    genreId = genre.id;
  }

  const seq = ++projectSeq;
  const project = await db.project.create({
    name: `Test Project ${seq}`,
    short_description: `Short description ${seq}`,
    long_description: `<p>Long description ${seq}</p>`,
    isPublic: true,
    price: 0,
    releaseStatus: 'Đã phát hành',
    project_folder_id: `test-folder-${seq}`,
    userId: owner.id,
    classificationId,
    genreId,
    ...projectAttrs,
  });

  if (coverImage) {
    await db.image.create({
      url: `https://example.com/cover-${project.id}.png`,
      projectId: project.id,
      isCoverImage: true,
      isCoverImageLarge: false,
    });
  }

  return project;
}

async function closeDb() {
  await db.sequelize.close();
}

module.exports = {
  app,
  db,
  assertTestDatabase,
  resetDb,
  createUser,
  loginAs,
  createProject,
  closeDb,
};
