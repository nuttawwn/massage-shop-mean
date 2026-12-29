// นำเข้าข้อมูลเก่าจากชีท: รับไฟล์ JSON ที่ได้จาก tools/import_sheets.py --json
//   python3 ../tools/import_sheets.py "TimeScheduleMassage October 2026.xlsx" --json -o oct.json
//   npm run import -- oct.json
// รันซ้ำได้: ลบข้อมูล source='sheet_import' ของเดือนนั้นก่อน แล้วใส่ใหม่
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { config } from '../lib/config.js';
import { CommissionAdjustment, Room, Staff, Transaction } from '../models/index.js';
import { dailySummary, totals } from '../lib/reports.js';

interface SheetMonth {
  year: number;
  month: number;
  from: string;
  to: string;
  transactions: {
    date: string; room: string | null; staff: string; type: string; hours: number | null;
    timeIn: string | null; timeOut: string | null; amount: number; payment: 'cash' | 'card'; customerCount: 0 | 1;
  }[];
  adjustments: { date: string; staff: string; amount: number }[];
  expected: { total: number; cash: number; card: number; commission: number };
}

const files = process.argv.slice(2);
if (!files.length) {
  console.error('usage: npm run import -- month.json [more.json ...]');
  process.exit(1);
}

await mongoose.connect(config.mongoUrl);
let failed = false;

for (const file of files) {
  const months: SheetMonth[] = [JSON.parse(await readFile(file, 'utf8'))].flat();
  for (const m of months) {
    const staffCodes = new Set([...m.transactions.map((t) => t.staff), ...m.adjustments.map((a) => a.staff)]);
    for (const code of staffCodes) await Staff.updateOne({ code }, { $setOnInsert: { code, commissionPerHour: 24 } }, { upsert: true });
    for (const name of new Set(m.transactions.map((t) => t.room).filter(Boolean) as string[]))
      await Room.updateOne({ name }, { $setOnInsert: { name } }, { upsert: true });
    const staffId = new Map((await Staff.find().lean()).map((s) => [s.code, s._id]));
    const roomId = new Map((await Room.find().lean()).map((r) => [r.name, r._id]));

    const range = { businessDate: { $gte: m.from, $lte: m.to } };
    await Transaction.deleteMany({ ...range, source: 'sheet_import' });
    await CommissionAdjustment.deleteMany({ ...range, reason: 'sheet_import' });

    await Transaction.insertMany(
      m.transactions.map((t) => ({
        businessDate: t.date,
        room: t.room ? roomId.get(t.room) : undefined, roomName: t.room ?? undefined,
        staff: staffId.get(t.staff), staffCode: t.staff,
        serviceType: t.type, hours: t.hours ?? undefined,
        timeIn: t.timeIn ?? undefined, timeOut: t.timeOut ?? undefined,
        amount: t.amount, payment: t.payment, customerCount: t.customerCount,
        commission: 0, // ค่าคอมของข้อมูลเก่าเก็บใน CommissionAdjustment (ชีทบันทึกเป็นรายวันรายคน)
        source: 'sheet_import',
      })),
    );
    await CommissionAdjustment.insertMany(
      m.adjustments.map((a) => ({ businessDate: a.date, staff: staffId.get(a.staff), staffCode: a.staff, amount: a.amount, reason: 'sheet_import' })),
    );

    // ตรวจกับยอดในชีทอีกรอบหลังนำเข้า
    const t = totals(await dailySummary(m.from, m.to));
    const ok = (['total', 'cash', 'card', 'commission'] as const).every((k) => Math.abs(t[k] - m.expected[k]) < 0.5);
    failed ||= !ok;
    console.log(
      `${m.year}-${String(m.month).padStart(2, '0')}: ${m.transactions.length} payments, ${t.customers} customers, ` +
        `total ${t.total.toLocaleString()} (sheet ${m.expected.total.toLocaleString()}), commission ${t.commission.toLocaleString()} ${ok ? '✓' : '✗ ไม่ตรงกับชีท'}`,
    );
  }
}

await mongoose.disconnect();
process.exit(failed ? 1 : 0);
