const crypto = require('crypto');
const querystring = require('qs');
const paypal = require('paypal-rest-sdk');
const env = require('../configs/env');
const ggdrive = require('../services/google.clound/index');
const transporter = require('../services/nodemailer/index');
const { db, resetDb, createUser, loginAs, createProject, closeDb } = require('./helpers');

function signVnpayParams(params, secret = env.VNP_HASH_SECRET) {
  const sorted = {};
  const keys = Object.keys(params)
    .map((key) => encodeURIComponent(key))
    .sort();
  for (const key of keys) {
    sorted[key] = encodeURIComponent(params[key]).replace(/%20/g, '+');
  }
  const signData = querystring.stringify(sorted, { encode: false });
  const hash = crypto
    .createHmac('sha512', secret)
    .update(Buffer.from(signData, 'utf-8'))
    .digest('hex');
  return { ...params, vnp_SecureHash: hash };
}

async function createVersionFor(project, versionNumber = '1.0') {
  return db.version.create({
    projectId: project.id,
    version_number: versionNumber,
    versionFolderId: `folder-${project.id}-${versionNumber}`,
  });
}

describe('Task 0.4 — Payments & Email OTP', () => {
  let shareFileSpy;
  let sendMailSpy;
  let paypalCreateSpy;
  let paypalExecuteSpy;

  beforeEach(async () => {
    await resetDb();

    shareFileSpy = vi.spyOn(ggdrive, 'shareFile').mockResolvedValue({
      status: 200,
      fileId: 'mock-folder-id',
      data: { webViewLink: 'https://drive.example/mock' },
    });

    sendMailSpy = vi.spyOn(transporter, 'sendMail').mockImplementation((mailOptions, cb) => {
      const info = { response: '250 OK' };
      if (typeof cb === 'function') {
        cb(null, info);
      }
      return Promise.resolve(info);
    });

    paypalCreateSpy = vi.spyOn(paypal.payment, 'create').mockImplementation((payload, cb) => {
      cb(null, {
        id: 'PAYID-TEST-DEFAULT',
        links: [
          {
            rel: 'approval_url',
            href: 'https://www.sandbox.paypal.com/cgi-bin/webscr?cmd=_express-checkout&token=EC-TEST',
          },
        ],
      });
    });

    paypalExecuteSpy = vi
      .spyOn(paypal.payment, 'execute')
      .mockImplementation((paymentId, _payload, cb) => {
        cb(null, {
          id: paymentId,
          transactions: [{ amount: { total: '2.00', currency: 'USD' } }],
        });
      });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await closeDb();
  });

  describe('POST /user/payment/free/:id', () => {
    it('returns 403 and creates no payment when project price > 0', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const paidProject = await createProject(dev, {
        name: 'Paid RPG',
        price: 100000,
        isPublic: true,
      });
      await createVersionFor(paidProject);

      const agent = await loginAs(buyer, password);
      const res = await agent.post(`/user/payment/free/${paidProject.id}`);

      expect(res.status).toBe(403);
      expect(await db.payment.count()).toBe(0);
      expect(shareFileSpy).not.toHaveBeenCalled();
      expect(sendMailSpy).not.toHaveBeenCalled();
    });

    it('returns 403 and creates no payment when free project is not public', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const privateFree = await createProject(dev, {
        name: 'Private Free Game',
        price: 0,
        isPublic: false,
      });
      await createVersionFor(privateFree);

      const agent = await loginAs(buyer, password);
      const res = await agent.post(`/user/payment/free/${privateFree.id}`);

      expect(res.status).toBe(403);
      expect(await db.payment.count()).toBe(0);
    });

    it('creates a payment and renders redirectURL=/user/libary for public price=0 project', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const freeProject = await createProject(dev, {
        name: 'Free Platformer',
        price: 0,
        isPublic: true,
      });
      await createVersionFor(freeProject);

      const agent = await loginAs(buyer, password);
      const res = await agent.post(`/user/payment/free/${freeProject.id}`);

      expect(res.status).toBe(200);
      expect(res.text).toContain('href="/user/libary"');

      const payments = await db.payment.findAll({
        where: { userId: buyer.id, projectId: freeProject.id },
      });
      expect(payments).toHaveLength(1);
      expect(payments[0].status).toBe('Success');
      expect(Number(payments[0].lastPrice)).toBe(0);
      expect(shareFileSpy).toHaveBeenCalledTimes(1);
      expect(sendMailSpy).toHaveBeenCalledTimes(1);
    });

    it('allows free claim when paid public project has an active 100% discount', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const promoProject = await createProject(dev, {
        name: 'Promo 100 Game',
        price: 50000,
        isPublic: true,
      });
      await createVersionFor(promoProject);

      const now = Date.now();
      await db.discount.create({
        projectId: promoProject.id,
        discountValuePercent: 100,
        startDate: new Date(now - 60 * 60 * 1000),
        endDate: new Date(now + 60 * 60 * 1000),
      });

      const agent = await loginAs(buyer, password);
      const res = await agent.post(`/user/payment/free/${promoProject.id}`);

      expect(res.status).toBe(200);
      expect(res.text).toContain('href="/user/libary"');
      expect(
        await db.payment.count({ where: { userId: buyer.id, projectId: promoProject.id } }),
      ).toBe(1);
    });

    it('rejects free claim with 403 when 100% discount is expired', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const expiredPromo = await createProject(dev, {
        name: 'Expired Promo Game',
        price: 50000,
        isPublic: true,
      });
      await createVersionFor(expiredPromo);

      const now = Date.now();
      await db.discount.create({
        projectId: expiredPromo.id,
        discountValuePercent: 100,
        startDate: new Date(now - 2 * 60 * 60 * 1000),
        endDate: new Date(now - 60 * 60 * 1000),
      });

      const agent = await loginAs(buyer, password);
      const res = await agent.post(`/user/payment/free/${expiredPromo.id}`);

      expect(res.status).toBe(403);
      expect(await db.payment.count()).toBe(0);
    });
  });

  describe('VNPay payment & return verification', () => {
    async function initiateVnpay(agent, projectId) {
      const initRes = await agent.post(`/user/payment/vnpay/pay/${projectId}`);
      expect(initRes.status).toBe(302);
      const redirectUrl = new URL(initRes.headers.location);
      const txnRef = redirectUrl.searchParams.get('vnp_TxnRef');
      const vnpAmount = redirectUrl.searchParams.get('vnp_Amount');
      return { txnRef, vnpAmount, redirectUrl };
    }

    it('charges the same price the pay page shows for scheduled and active discounts', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const day = 24 * 60 * 60 * 1000;
      const scheduled = await createProject(dev, { name: 'Scheduled Sale', price: 100000 });
      const active = await createProject(dev, { name: 'Active Sale', price: 100000 });
      await db.discount.create({
        projectId: scheduled.id,
        discountValuePercent: 50,
        startDate: new Date(Date.now() + day),
        endDate: new Date(Date.now() + 2 * day),
      });
      await db.discount.create({
        projectId: active.id,
        discountValuePercent: 50,
        startDate: new Date(Date.now() - day),
        endDate: new Date(Date.now() + day),
      });
      const agent = await loginAs(buyer, password);

      const scheduledPage = await agent.get(`/project/${scheduled.id}/pay`);
      expect(scheduledPage.text).not.toContain('50.000');
      expect(Number((await initiateVnpay(agent, scheduled.id)).vnpAmount) / 100).toBe(100000);

      const activePage = await agent.get(`/project/${active.id}/pay`);
      expect(activePage.text).toContain('50.000');
      expect(Number((await initiateVnpay(agent, active.id)).vnpAmount) / 100).toBe(50000);
    });

    it('generates UUID-based vnp_TxnRef without hyphens and stores per-session orders', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer1, password: pw1 } = await createUser({ role: 'User' });
      const { user: buyer2, password: pw2 } = await createUser({ role: 'User' });
      const project1 = await createProject(dev, { name: 'VNPay Game 1', price: 50000 });
      const project2 = await createProject(dev, { name: 'VNPay Game 2', price: 80000 });
      await createVersionFor(project1);
      await createVersionFor(project2);

      const agent1 = await loginAs(buyer1, pw1);
      const agent2 = await loginAs(buyer2, pw2);

      // Both users start checkout concurrently before either returns
      const order1 = await initiateVnpay(agent1, project1.id);
      const order2 = await initiateVnpay(agent2, project2.id);

      expect(order1.txnRef).toMatch(/^[0-9a-f]{32}$/i);
      expect(order2.txnRef).toMatch(/^[0-9a-f]{32}$/i);
      expect(order1.txnRef).not.toBe(order2.txnRef);

      // Buyer 1 finishes AFTER Buyer 2 initiated — must still receive Project 1 & Buyer 1 email
      const params1 = signVnpayParams({
        vnp_Amount: order1.vnpAmount,
        vnp_OrderInfo: `Thanh toan ${order1.txnRef}`,
        vnp_ResponseCode: '00',
        vnp_TransactionNo: 'VNP-TXN-1001',
        vnp_TransactionStatus: '00',
        vnp_TxnRef: order1.txnRef,
      });

      const res1 = await agent1.get('/user/order/vnpay_return/').query(params1);
      expect(res1.status).toBe(200);

      const payment1 = await db.payment.findOne({ where: { transactionId: 'VNP-TXN-1001' } });
      expect(payment1).not.toBeNull();
      expect(Number(payment1.projectId)).toBe(project1.id);
      expect(payment1.userId).toBe(buyer1.id);
      expect(sendMailSpy).toHaveBeenCalledTimes(1);
      expect(sendMailSpy.mock.calls[0][0].to).toBe(buyer1.email);
    });

    it('does not create payment when vnp_ResponseCode is 24 (cancelled)', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const project = await createProject(dev, { name: 'VNPay Cancel Game', price: 50000 });
      await createVersionFor(project);

      const agent = await loginAs(buyer, password);
      const { txnRef, vnpAmount } = await initiateVnpay(agent, project.id);

      const params = signVnpayParams({
        vnp_Amount: vnpAmount,
        vnp_OrderInfo: `Thanh toan ${txnRef}`,
        vnp_ResponseCode: '24',
        vnp_TransactionNo: 'VNP-TXN-CANCEL',
        vnp_TransactionStatus: '02',
        vnp_TxnRef: txnRef,
      });

      const res = await agent.get('/user/order/vnpay_return/').query(params);
      expect(res.status).toBe(200);
      expect(await db.payment.count()).toBe(0);
      expect(sendMailSpy).not.toHaveBeenCalled();

      // Also rejects when vnp_ResponseCode is 00 but vnp_TransactionStatus is not 00
      const partialFailParams = signVnpayParams({
        vnp_Amount: vnpAmount,
        vnp_OrderInfo: `Thanh toan ${txnRef}`,
        vnp_ResponseCode: '00',
        vnp_TransactionNo: 'VNP-TXN-STATUS-FAIL',
        vnp_TransactionStatus: '02',
        vnp_TxnRef: txnRef,
      });
      const res2 = await agent.get('/user/order/vnpay_return/').query(partialFailParams);
      expect(res2.status).toBe(200);
      expect(await db.payment.count()).toBe(0);
      expect(sendMailSpy).not.toHaveBeenCalled();
    });

    it('does not create payment when vnp_SecureHash signature is invalid', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const project = await createProject(dev, { name: 'VNPay BadSig Game', price: 50000 });
      await createVersionFor(project);

      const agent = await loginAs(buyer, password);
      const { txnRef, vnpAmount } = await initiateVnpay(agent, project.id);

      const params = signVnpayParams(
        {
          vnp_Amount: vnpAmount,
          vnp_OrderInfo: `Thanh toan ${txnRef}`,
          vnp_ResponseCode: '00',
          vnp_TransactionNo: 'VNP-TXN-BADSIG',
          vnp_TransactionStatus: '00',
          vnp_TxnRef: txnRef,
        },
        'wrong-secret-key',
      );

      const res = await agent.get('/user/order/vnpay_return/').query(params);
      expect(res.status).toBe(200);
      expect(await db.payment.count()).toBe(0);
      expect(sendMailSpy).not.toHaveBeenCalled();
    });

    it('does not create payment when vnp_Amount does not match saved pending order amount', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const project = await createProject(dev, { name: 'VNPay Tamper Game', price: 50000 });
      await createVersionFor(project);

      const agent = await loginAs(buyer, password);
      const { txnRef } = await initiateVnpay(agent, project.id);

      const params = signVnpayParams({
        vnp_Amount: String(1000 * 100), // tampered amount (1,000 VND instead of 50,000 VND)
        vnp_OrderInfo: `Thanh toan ${txnRef}`,
        vnp_ResponseCode: '00',
        vnp_TransactionNo: 'VNP-TXN-TAMPER',
        vnp_TransactionStatus: '00',
        vnp_TxnRef: txnRef,
      });

      const res = await agent.get('/user/order/vnpay_return/').query(params);
      expect(res.status).toBe(200);
      expect(await db.payment.count()).toBe(0);
      expect(sendMailSpy).not.toHaveBeenCalled();
    });

    it('creates exactly 1 payment and sends 1 email on valid return, and is idempotent on replay', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const project = await createProject(dev, { name: 'VNPay Valid Game', price: 50000 });
      await createVersionFor(project);

      const agent = await loginAs(buyer, password);
      const { txnRef, vnpAmount } = await initiateVnpay(agent, project.id);

      const params = signVnpayParams({
        vnp_Amount: vnpAmount,
        vnp_OrderInfo: `Thanh toan ${txnRef}`,
        vnp_ResponseCode: '00',
        vnp_TransactionNo: 'VNP-TXN-VALID-1',
        vnp_TransactionStatus: '00',
        vnp_TxnRef: txnRef,
      });

      const firstRes = await agent.get('/user/order/vnpay_return/').query(params);
      expect(firstRes.status).toBe(200);
      expect(await db.payment.count()).toBe(1);
      expect(sendMailSpy).toHaveBeenCalledTimes(1);
      expect(shareFileSpy).toHaveBeenCalledTimes(1);

      // Replaying the exact same return URL must not duplicate payment or email
      const replayRes = await agent.get('/user/order/vnpay_return/').query(params);
      expect(replayRes.status).toBe(200);
      expect(await db.payment.count()).toBe(1);
      expect(sendMailSpy).toHaveBeenCalledTimes(1);
      expect(shareFileSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('PayPal payment & execute callback', () => {
    it('isolates concurrent PayPal orders per session by paymentId', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer1, password: pw1 } = await createUser({ role: 'User' });
      const { user: buyer2, password: pw2 } = await createUser({ role: 'User' });
      const project1 = await createProject(dev, { name: 'PayPal Game 1', price: 50000 });
      const project2 = await createProject(dev, { name: 'PayPal Game 2', price: 100000 });
      await createVersionFor(project1);
      await createVersionFor(project2);

      let createCount = 0;
      paypalCreateSpy.mockImplementation((_payload, cb) => {
        createCount += 1;
        cb(null, {
          id: `PAYID-CONCURRENT-${createCount}`,
          links: [
            {
              rel: 'approval_url',
              href: `https://www.sandbox.paypal.com/checkout?token=TOKEN-${createCount}`,
            },
          ],
        });
      });

      const agent1 = await loginAs(buyer1, pw1);
      const agent2 = await loginAs(buyer2, pw2);

      const init1 = await agent1.post(`/user/payment/paypal/pay/${project1.id}`);
      const init2 = await agent2.post(`/user/payment/paypal/pay/${project2.id}`);
      expect(init1.status).toBe(302);
      expect(init2.status).toBe(302);

      const res1 = await agent1
        .get('/user/payment/paypal/success')
        .query({ paymentId: 'PAYID-CONCURRENT-1', PayerID: 'PAYER-1' });
      expect(res1.status).toBe(200);

      const payment1 = await db.payment.findOne({ where: { transactionId: 'PAYID-CONCURRENT-1' } });
      expect(payment1).not.toBeNull();
      expect(Number(payment1.projectId)).toBe(project1.id);
      expect(payment1.userId).toBe(buyer1.id);
      expect(sendMailSpy).toHaveBeenCalledTimes(1);
      expect(paypalExecuteSpy).toHaveBeenCalledTimes(1);

      // Replaying PayPal success callback must be idempotent (no 2nd execute/payment/email)
      const replayRes = await agent1
        .get('/user/payment/paypal/success')
        .query({ paymentId: 'PAYID-CONCURRENT-1', PayerID: 'PAYER-1' });
      expect(replayRes.status).toBe(200);
      expect(await db.payment.count()).toBe(1);
      expect(paypalExecuteSpy).toHaveBeenCalledTimes(1);
      expect(sendMailSpy).toHaveBeenCalledTimes(1);
    });

    it('renders failure page without throwing when paypal.payment.execute fails', async () => {
      const { user: dev } = await createUser({ role: 'User' });
      const { user: buyer, password } = await createUser({ role: 'User' });
      const project = await createProject(dev, { name: 'PayPal Fail Game', price: 50000 });
      await createVersionFor(project);

      paypalCreateSpy.mockImplementation((_payload, cb) => {
        cb(null, {
          id: 'PAYID-EXEC-FAIL',
          links: [
            { rel: 'approval_url', href: 'https://www.sandbox.paypal.com/checkout?token=FAIL' },
          ],
        });
      });

      paypalExecuteSpy.mockImplementation((_paymentId, _payload, cb) => {
        const err = new Error('PayPal execute rejected');
        err.response = { name: 'PAYMENT_ALREADY_DONE' };
        cb(err);
      });

      const agent = await loginAs(buyer, password);
      const initRes = await agent.post(`/user/payment/paypal/pay/${project.id}`);
      expect(initRes.status).toBe(302);

      const res = await agent
        .get('/user/payment/paypal/success')
        .query({ paymentId: 'PAYID-EXEC-FAIL', PayerID: 'PAYER-FAIL' });

      expect(res.status).toBe(400);
      expect(res.text).toContain('thất bại');
      expect(await db.payment.count()).toBe(0);
      expect(sendMailSpy).not.toHaveBeenCalled();
    });
  });

  describe('Email verification OTP (session-scoped with 10-minute TTL)', () => {
    it('stores OTP in session per user, activates on matching code, and rejects wrong or expired code', async () => {
      const { user: user1, password: pw1 } = await createUser({ role: 'User', isActive: false });
      const { user: user2, password: pw2 } = await createUser({ role: 'User', isActive: false });

      const agent1 = await loginAs(user1, pw1);
      const agent2 = await loginAs(user2, pw2);

      // Both users request OTP concurrently
      const get1 = await agent1.get(`/user/${user1.id}/verify/email`);
      expect(get1.status).toBe(200);
      const mail1Text = sendMailSpy.mock.calls[0][0].text;
      const otp1 = mail1Text.match(/\b(\d{6})\b/)?.[1];
      expect(otp1).toMatch(/^\d{6}$/);

      const get2 = await agent2.get(`/user/${user2.id}/verify/email`);
      expect(get2.status).toBe(200);
      const mail2Text = sendMailSpy.mock.calls[1][0].text;
      const otp2 = mail2Text.match(/\b(\d{6})\b/)?.[1];
      expect(otp2).toMatch(/^\d{6}$/);

      // Wrong code does not activate user1
      const wrongRes = await agent1
        .post(`/user/${user1.id}/verify/email`)
        .type('form')
        .send({ code: '000000' });
      expect(wrongRes.status).toBe(200);
      await user1.reload();
      expect(user1.isActive).toBe(false);

      // User1's own OTP still works even after User2 requested a different OTP
      const okRes1 = await agent1
        .post(`/user/${user1.id}/verify/email`)
        .type('form')
        .send({ code: otp1 });
      expect(okRes1.status).toBe(200);
      await user1.reload();
      expect(user1.isActive).toBe(true);

      // A code sent to user2 cannot activate another account
      const { user: user3 } = await createUser({ role: 'User', isActive: false });
      const crossRes = await agent2
        .post(`/user/${user3.id}/verify/email`)
        .type('form')
        .send({ code: otp2 });
      expect(crossRes.status).toBe(200);
      await user3.reload();
      expect(user3.isActive).toBe(false);

      // Expired OTP (> 10 minutes) is rejected for user2
      const realNow = Date.now();
      vi.spyOn(Date, 'now').mockReturnValue(realNow + 11 * 60 * 1000);
      const expiredRes = await agent2
        .post(`/user/${user2.id}/verify/email`)
        .type('form')
        .send({ code: otp2 });
      expect(expiredRes.status).toBe(200);
      await user2.reload();
      expect(user2.isActive).toBe(false);
    });
  });
});
