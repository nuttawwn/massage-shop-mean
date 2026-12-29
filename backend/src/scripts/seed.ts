// ข้อมูลตั้งต้นจาก Template ของชีท — แก้ให้ตรงกับร้านจริงก่อนใช้งาน
// รันซ้ำได้: ใช้ upsert ไม่สร้างซ้ำ
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { config } from '../lib/config.js';
import { Room, Service, Staff, User } from '../models/index.js';

const STAFF = ['24', '29', '36', '46', '58', '79'];
const ROOMS = Array.from({ length: 10 }, (_, i) => `Room${i + 1}`);
// ราคาที่เห็นในชีทจริง; ประเภท/ชั่วโมงอื่นเพิ่มเอง (TODO)
const SERVICES: [string, number, number][] = [
  ['Thai', 1, 78], ['Thai', 2, 138],
  ['Oil', 1, 88], ['Oil', 1.5, 128], ['Oil', 2, 158],
  ['Pro', 1.5, 98], ['Pro', 3, 200],
];

await mongoose.connect(config.mongoUrl);

for (const code of STAFF) await Staff.updateOne({ code }, { $setOnInsert: { code, commissionPerHour: 24 } }, { upsert: true });
for (const [i, name] of ROOMS.entries()) await Room.updateOne({ name }, { $setOnInsert: { name, sortOrder: i + 1 } }, { upsert: true });
for (const [type, hours, price] of SERVICES) await Service.updateOne({ type, hours }, { $setOnInsert: { type, hours, price } }, { upsert: true });

const users: [string | undefined, string | undefined, 'owner' | 'cashier', string][] = [
  [process.env.SEED_OWNER_USERNAME, process.env.SEED_OWNER_PASSWORD, 'owner', 'เจ้าของร้าน'],
  [process.env.SEED_CASHIER_USERNAME, process.env.SEED_CASHIER_PASSWORD, 'cashier', 'แคชเชียร์'],
];
for (const [username, password, role, name] of users) {
  if (!username || !password) continue;
  const exists = await User.exists({ username: username.toLowerCase() });
  if (!exists) await User.create({ username, passwordHash: await bcrypt.hash(password, 10), role, name });
  console.log(`user ${username} (${role}) ${exists ? 'มีอยู่แล้ว' : 'สร้างแล้ว'}`);
}

console.log(`seed: staff ${await Staff.countDocuments()}, rooms ${await Room.countDocuments()}, services ${await Service.countDocuments()}`);
await mongoose.disconnect();
