import { Router } from 'express';
import { z } from 'zod';
import { DailyClose, Room, Staff, Transaction } from '../models/index.js';
import { dailySummary, staffSummary } from '../lib/reports.js';
import { nowInShop, span, toMinutes, todayInShop } from '../lib/time.js';
import { requireRole } from '../lib/auth.js';

export const operationsRouter = Router();

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeStr = z.string().regex(/^\d{2}:\d{2}$/);

/**
 * บอร์ดห้อง + คิวพนักงาน
 * - ห้อง: ว่าง / มีลูกค้า (พร้อมเวลาที่เหลือ)
 * - คิว: พนักงานที่ว่าง เรียงจากคนที่รับลูกค้าน้อยที่สุดวันนี้ (วนคิว)
 */
operationsRouter.get('/board', async (req, res) => {
  const date = dateStr.parse(req.query.date ?? todayInShop());
  const now = timeStr.parse(req.query.now ?? nowInShop());
  const nowMin = toMinutes(now);
  const [rooms, staff, tx] = await Promise.all([
    Room.find({ active: true }).sort({ sortOrder: 1, name: 1 }).lean(),
    Staff.find({ active: true }).lean(),
    Transaction.find({ businessDate: date, voidedAt: null, customerCount: 1 }).lean(),
  ]);
  // นาทีที่เหลือ หรือ null ถ้าไม่ได้อยู่ในช่วงเวลา (รองรับรายการที่เลยเที่ยงคืน)
  const minutesLeft = (t: (typeof tx)[number]): number | null => {
    if (!t.timeIn || !t.timeOut) return null;
    const [a, b] = span(t.timeIn, t.timeOut);
    for (const n of [nowMin, nowMin + 1440]) if (a <= n && n < b) return b - n;
    return null;
  };
  const ongoing = tx.filter((t) => minutesLeft(t) !== null);
  res.json({
    date, now,
    rooms: rooms.map((r) => {
      const t = ongoing.find((x) => String(x.room) === String(r._id));
      return t
        ? { id: r._id, name: r.name, status: 'busy', staffCode: t.staffCode, serviceType: t.serviceType, hours: t.hours, timeIn: t.timeIn, timeOut: t.timeOut, minutesLeft: minutesLeft(t)! }
        : { id: r._id, name: r.name, status: 'free' };
    }),
    queue: staff
      .map((s) => {
        const busy = ongoing.find((x) => String(x.staff) === String(s._id));
        return {
          id: s._id, code: s.code, nickname: s.nickname,
          customersToday: tx.filter((x) => String(x.staff) === String(s._id)).length,
          busyUntil: busy?.timeOut ?? null, roomName: busy?.roomName ?? null,
        };
      })
      .sort((a, b) => Number(!!a.busyUntil) - Number(!!b.busyUntil) || a.customersToday - b.customersToday || a.code.localeCompare(b.code, undefined, { numeric: true })),
  });
});

/** ข้อมูลหน้าปิดยอด: สรุปวัน + ค่าคอมรายคน + การปิดยอดที่บันทึกแล้ว (ถ้ามี) */
operationsRouter.get('/daily-close/:date', async (req, res) => {
  const date = dateStr.parse(req.params.date);
  const [[day], staff, closed] = await Promise.all([dailySummary(date, date), staffSummary(date, date), DailyClose.findOne({ businessDate: date }).lean()]);
  const summary = day ?? { businessDate: date, total: 0, customers: 0, cash: 0, card: 0, qr: 0, commission: 0, cashBalance: 0 };
  res.json({ summary, staff, expectedCash: summary.cashBalance, closed });
});

/** ปิดยอด: เงินที่ควรมีคำนวณที่เซิร์ฟเวอร์ ไม่เชื่อค่าจากหน้าจอ */
operationsRouter.post('/daily-close', async (req, res) => {
  const body = z.object({ businessDate: dateStr, countedCash: z.number().min(0), note: z.string().max(500).optional() }).parse(req.body);
  const existing = await DailyClose.findOne({ businessDate: body.businessDate });
  if (existing && req.user?.role !== 'owner') return res.status(409).json({ error: 'วันนี้ปิดยอดแล้ว ให้เจ้าของร้านแก้ไข' });
  const [day] = await dailySummary(body.businessDate, body.businessDate);
  const expectedCash = day?.cashBalance ?? 0;
  const doc = await DailyClose.findOneAndUpdate(
    { businessDate: body.businessDate },
    { expectedCash, countedCash: body.countedCash, difference: body.countedCash - expectedCash, note: body.note, closedBy: req.user?.id },
    { upsert: true, new: true, runValidators: true },
  );
  res.status(existing ? 200 : 201).json(doc);
});

operationsRouter.get('/daily-close', requireRole('owner'), async (req, res) => {
  const { from, to } = z.object({ from: dateStr, to: dateStr }).parse(req.query);
  res.json(await DailyClose.find({ businessDate: { $gte: from, $lte: to } }).sort({ businessDate: 1 }).lean());
});
