import { Router } from 'express';
import { z } from 'zod';
import { dailySummary, staffSummary, totals } from '../lib/reports.js';
import { monthRange } from '../lib/time.js';
import { requireRole } from '../lib/auth.js';

export const reportsRouter = Router();

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const range = z.object({ from: dateStr, to: dateStr });

/** แทน Total_sum: หนึ่งแถวต่อวัน */
reportsRouter.get('/daily', async (req, res) => {
  const { from, to } = range.parse(req.query);
  const rows = await dailySummary(from, to);
  res.json({ rows, totals: totals(rows) });
});

/** ยอดรายพนักงาน (ลูกค้า ชั่วโมง ยอดขาย ค่าคอม) */
reportsRouter.get('/staff', async (req, res) => {
  const { from, to } = range.parse(req.query);
  res.json(await staffSummary(from, to));
});

/** Dashboard เจ้าของร้าน: สรุปเดือน + รายวัน + เฉลี่ยตามวันในสัปดาห์ */
reportsRouter.get('/month', requireRole('owner'), async (req, res) => {
  const { year, month } = z.object({ year: z.coerce.number().int(), month: z.coerce.number().int().min(1).max(12) }).parse(req.query);
  const [from, to] = monthRange(year, month);
  const [rows, staff] = await Promise.all([dailySummary(from, to), staffSummary(from, to)]);
  const t = totals(rows);
  const dow = Array.from({ length: 7 }, () => ({ total: 0, days: 0 })); // 0 = จันทร์
  for (const r of rows) {
    const d = (new Date(`${r.businessDate}T00:00:00Z`).getUTCDay() + 6) % 7;
    dow[d].total += r.total;
    dow[d].days += 1;
  }
  res.json({
    from, to, totals: t,
    averagePerDay: rows.length ? t.total / rows.length : 0,
    averagePerCustomer: t.customers ? t.total / t.customers : 0,
    days: rows, staff,
    byWeekday: dow.map((x, i) => ({ weekday: i, average: x.days ? x.total / x.days : 0 })),
  });
});
