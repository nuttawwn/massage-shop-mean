// ทดสอบ API ทั้งเส้นทางหลักกับฐานข้อมูลจริง (ใช้ฐานข้อมูลแยก *_test)
//   MONGO_URL=mongodb://localhost:27017/massage_shop npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { createApp } from './app.js';
import { Room, Service, Staff, User, Transaction, DailyClose, CommissionAdjustment } from './models/index.js';

const base = process.env.MONGO_URL ?? 'mongodb://localhost:27017/massage_shop';
const url = base.replace(/\/([^/?]+)(\?|$)/, '/$1_test$2');
const app = createApp();
const DATE = '2026-12-26';
let token = '';
let cashierToken = '';
const ids: Record<string, string> = {};
const auth = () => ({ Authorization: `Bearer ${token}` });

before(async () => {
  await mongoose.connect(url);
  await Promise.all([User, Staff, Room, Service, Transaction, DailyClose, CommissionAdjustment].map((m) => m.deleteMany({})));
  await User.create({ username: 'owner', passwordHash: await bcrypt.hash('pw', 4), role: 'owner' });
  await User.create({ username: 'cashier', passwordHash: await bcrypt.hash('pw', 4), role: 'cashier' });
  const [s24, s46] = await Staff.create([{ code: '24' }, { code: '46', commissionPerHour: 30 }]);
  const [r1, r2] = await Room.create([{ name: 'Room1', sortOrder: 1 }, { name: 'Room2', sortOrder: 2 }]);
  const [thai2, oil1] = await Service.create([{ type: 'Thai', hours: 2, price: 138 }, { type: 'Oil', hours: 1, price: 88 }]);
  Object.assign(ids, { s24: s24.id, s46: s46.id, r1: r1.id, r2: r2.id, thai2: thai2.id, oil1: oil1.id });
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('login: wrong password → 401, right → token', async () => {
  await request(app).post('/api/auth/login').send({ username: 'owner', password: 'x' }).expect(401);
  const res = await request(app).post('/api/auth/login').send({ username: 'OWNER', password: 'pw' }).expect(200);
  assert.equal(res.body.user.role, 'owner');
  token = res.body.token;
  cashierToken = (await request(app).post('/api/auth/login').send({ username: 'cashier', password: 'pw' })).body.token;
});

test('API ต้องล็อกอิน', async () => {
  await request(app).get('/api/staff').expect(401);
});

test('บันทึกรายการ: ราคา เวลาออก ค่าคอม คำนวณที่เซิร์ฟเวอร์', async () => {
  const res = await request(app).post('/api/transactions').set(auth())
    .send({ businessDate: DATE, roomId: ids.r1, staffId: ids.s24, serviceId: ids.thai2, timeIn: '14:30', payment: 'cash' })
    .expect(201);
  assert.equal(res.body.amount, 138);
  assert.equal(res.body.timeOut, '16:30');
  assert.equal(res.body.commission, 48); // 2 ชม × 24
  assert.equal(res.body.staffCode, '24');
});

test('ห้องซ้อนเวลา → 409', async () => {
  const res = await request(app).post('/api/transactions').set(auth())
    .send({ businessDate: DATE, roomId: ids.r1, staffId: ids.s46, serviceId: ids.oil1, timeIn: '15:00', payment: 'cash' })
    .expect(409);
  assert.match(res.body.error, /Room1/);
});

test('พนักงานติดลูกค้าอยู่ → 409', async () => {
  await request(app).post('/api/transactions').set(auth())
    .send({ businessDate: DATE, roomId: ids.r2, staffId: ids.s24, serviceId: ids.oil1, timeIn: '16:00', payment: 'cash' })
    .expect(409);
});

test('รายการเลยเที่ยงคืน + ค่าคอมตามเรทพนักงาน', async () => {
  const res = await request(app).post('/api/transactions').set(auth())
    .send({ businessDate: DATE, roomId: ids.r2, staffId: ids.s46, serviceId: ids.oil1, timeIn: '23:30', payment: 'card' })
    .expect(201);
  assert.equal(res.body.timeOut, '00:30');
  assert.equal(res.body.commission, 30);
});

test('ข้อมูลไม่ถูกต้อง → 400', async () => {
  await request(app).post('/api/transactions').set(auth()).send({ roomId: 'x' }).expect(400);
});

test('บอร์ดห้อง: ห้องที่มีลูกค้า + คิวพนักงาน', async () => {
  const res = await request(app).get(`/api/board?date=${DATE}&now=15:10`).set(auth()).expect(200);
  const r1 = res.body.rooms.find((r: { name: string }) => r.name === 'Room1');
  assert.equal(r1.status, 'busy');
  assert.equal(r1.minutesLeft, 80);
  assert.equal(res.body.rooms.find((r: { name: string }) => r.name === 'Room2').status, 'free');
  assert.equal(res.body.queue[0].code, '46'); // ว่าง → ขึ้นก่อน
  assert.equal(res.body.queue.at(-1).busyUntil, '16:30');
  const late = await request(app).get(`/api/board?date=${DATE}&now=00:10`).set(auth()).expect(200);
  assert.equal(late.body.rooms.find((r: { name: string }) => r.name === 'Room2').minutesLeft, 20);
});

test('รายงานรายวัน = Total_sum', async () => {
  const res = await request(app).get(`/api/reports/daily?from=${DATE}&to=${DATE}`).set(auth()).expect(200);
  assert.deepEqual(res.body.rows[0], {
    businessDate: DATE, total: 226, customers: 2, cash: 138, card: 88, qr: 0, commission: 78, cashBalance: 60,
  });
});

test('ปิดยอด: เงินที่ควรมีคำนวณที่เซิร์ฟเวอร์, แคชเชียร์ปิดซ้ำไม่ได้', async () => {
  const c = { Authorization: `Bearer ${cashierToken}` };
  const res = await request(app).post('/api/daily-close').set(c).send({ businessDate: DATE, countedCash: 55, note: 'ทอนผิด' }).expect(201);
  assert.equal(res.body.expectedCash, 60);
  assert.equal(res.body.difference, -5);
  await request(app).post('/api/daily-close').set(c).send({ businessDate: DATE, countedCash: 60 }).expect(409);
  await request(app).post('/api/daily-close').set(auth()).send({ businessDate: DATE, countedCash: 60 }).expect(200);
  const view = await request(app).get(`/api/daily-close/${DATE}`).set(c).expect(200);
  assert.equal(view.body.closed.difference, 0);
  assert.equal(view.body.staff.length, 2);
});

test('ยกเลิกรายการ: ไม่ลบ และไม่นับในรายงาน', async () => {
  const list = await request(app).get(`/api/transactions?date=${DATE}`).set(auth()).expect(200);
  const card = list.body.find((t: { payment: string }) => t.payment === 'card');
  await request(app).patch(`/api/transactions/${card._id}/void`).set(auth()).send({ reason: 'กดผิด' }).expect(200);
  await request(app).patch(`/api/transactions/${card._id}/void`).set(auth()).send({ reason: 'ซ้ำ' }).expect(404);
  const res = await request(app).get(`/api/reports/daily?from=${DATE}&to=${DATE}`).set(auth());
  assert.equal(res.body.rows[0].total, 138);
  assert.equal(await Transaction.countDocuments(), 2);
});

test('รายงานเดือน: เฉพาะเจ้าของร้าน', async () => {
  await request(app).get('/api/reports/month?year=2026&month=12').set({ Authorization: `Bearer ${cashierToken}` }).expect(403);
  const res = await request(app).get('/api/reports/month?year=2026&month=12').set(auth()).expect(200);
  assert.equal(res.body.totals.total, 138);
  assert.equal(res.body.byWeekday[5].average, 138); // 26 ธ.ค. 2026 = วันเสาร์
});

test('แก้ข้อมูลหลัก: แคชเชียร์ไม่ได้, เจ้าของได้', async () => {
  await request(app).post('/api/staff').set({ Authorization: `Bearer ${cashierToken}` }).send({ code: '99' }).expect(403);
  await request(app).post('/api/staff').set(auth()).send({ code: '99' }).expect(201);
  await request(app).post('/api/staff').set(auth()).send({ code: '99' }).expect(409);
});
