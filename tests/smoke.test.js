const request = require('supertest');
const {
  app,
  db,
  assertTestDatabase,
  resetDb,
  createUser,
  loginAs,
  createProject,
  closeDb,
} = require('./helpers');

function extractHotProjectsHtml(html) {
  const match = html.match(/<div class="carousel-inner">([\s\S]*?)<\/section>/);
  return match ? match[1] : '';
}

afterAll(async () => {
  await closeDb();
});

describe('Test database guard', () => {
  it('uses indiegameforum_test and rejects non-_test database names', () => {
    expect(db.sequelize.config.database).toBe('indiegameforum_test');
    expect(() => assertTestDatabase('indiegameforum')).toThrow(/_test/);
    expect(() => assertTestDatabase('')).toThrow(/_test/);
    expect(() => assertTestDatabase('indiegameforum_test')).not.toThrow();
  });

  it('throws in resetDb if Sequelize database name does not end with _test', async () => {
    const originalDb = db.sequelize.config.database;
    db.sequelize.config.database = 'indiegameforum';
    try {
      await expect(resetDb()).rejects.toThrow(/_test/);
    } finally {
      db.sequelize.config.database = originalDb;
    }
  });
});

describe('Smoke routes', () => {
  it('renders GET / with HTTP 200 even on a completely empty database', async () => {
    await resetDb({ seed: false });
    const res = await request(app).get('/');
    expect(res.status).toBe(200);
  });

  describe('with seeded defaults', () => {
    beforeEach(async () => {
      await resetDb();
    });

    it('returns 200 for public pages /, /project/all, /forum, /login', async () => {
      for (const route of ['/', '/project/all', '/forum', '/login']) {
        const res = await request(app).get(route);
        expect(res.status, `expected 200 for ${route}`).toBe(200);
      }
    });

    it('redirects unauthenticated GET /user/projects to /login', async () => {
      const res = await request(app).get('/user/projects');
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('/login');
    });

    it('allows an authenticated user via createUser + loginAs to access GET /user/projects', async () => {
      const { user, password } = await createUser({ role: 'User' });
      const agent = await loginAs(user, password);

      const res = await agent.get('/user/projects');
      expect(res.status).toBe(200);
    });
  });
});

describe('Home page hotProject banner', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('falls back to latest public projects when no payments exist', async () => {
    const { user: dev } = await createUser({ role: 'User' });
    await createProject(dev, { name: 'Private Draft Game', isPublic: false });
    await createProject(dev, { name: 'Public Alpha Game', isPublic: true });
    await createProject(dev, { name: 'Public Beta Game', isPublic: true });

    const res = await request(app).get('/');
    expect(res.status).toBe(200);

    const hotHtml = extractHotProjectsHtml(res.text);
    expect(hotHtml).toContain('Public Alpha Game');
    expect(hotHtml).toContain('Public Beta Game');
    expect(hotHtml).not.toContain('Private Draft Game');
  });

  it('shows purchased projects in hotProject when payments exist', async () => {
    const { user: dev } = await createUser({ role: 'User' });
    const { user: buyer } = await createUser({ role: 'User' });
    const purchased = await createProject(dev, {
      name: 'Purchased Hit Game',
      isPublic: true,
      price: 50000,
    });
    await createProject(dev, {
      name: 'Unpurchased Indie Game',
      isPublic: true,
      price: 50000,
    });

    const vnpay = await db.payment_method.findOne({ where: { name: 'vnpay' } });
    await db.payment.create({
      userId: buyer.id,
      projectId: purchased.id,
      transactionId: 'test-txn-hot-1',
      status: 'Success',
      dateOfPayment: new Date(),
      amount: 50000,
      lastPrice: 50000,
      paymentMethodId: vnpay.id,
    });

    const res = await request(app).get('/');
    expect(res.status).toBe(200);

    const hotHtml = extractHotProjectsHtml(res.text);
    expect(hotHtml).toContain('Purchased Hit Game');
    expect(hotHtml).not.toContain('Unpurchased Indie Game');
  });
});
