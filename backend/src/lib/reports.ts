import { Transaction, CommissionAdjustment } from '../models/index.js';

// รายงานดึงเอกสารเฉพาะฟิลด์ที่ใช้ แล้วรวมยอดใน TypeScript
// ร้านเดียวมีไม่กี่ร้อยรายการต่อเดือน จึงเร็วพอ และอ่าน/ทดสอบง่ายกว่า aggregation pipeline
// ถ้าข้อมูลโตมาก (หลายสาขา หลายปี) ค่อยย้ายไปใช้ $group ใน MongoDB

export interface DailyRow {
  businessDate: string;
  total: number;
  customers: number;
  cash: number;
  card: number;
  qr: number;
  commission: number;
  cashBalance: number; // เงินสด − ค่าคอม (= Cash Balance ใน Total_sum)
}

export interface StaffRow {
  staffCode: string;
  customers: number;
  hours: number;
  sales: number;
  commission: number;
}

const inRange = (from: string, to: string) => ({ businessDate: { $gte: from, $lte: to } });

async function load(from: string, to: string) {
  const [tx, adj] = await Promise.all([
    Transaction.find({ ...inRange(from, to), voidedAt: null })
      .select('businessDate staffCode amount payment commission customerCount hours')
      .lean(),
    CommissionAdjustment.find(inRange(from, to)).select('businessDate staffCode amount').lean(),
  ]);
  return { tx, adj };
}

export async function dailySummary(from: string, to: string): Promise<DailyRow[]> {
  const { tx, adj } = await load(from, to);
  const days = new Map<string, DailyRow>();
  const day = (d: string) =>
    days.get(d) ??
    days.set(d, { businessDate: d, total: 0, customers: 0, cash: 0, card: 0, qr: 0, commission: 0, cashBalance: 0 }).get(d)!;

  for (const t of tx) {
    const row = day(t.businessDate);
    row[t.payment as 'cash' | 'card' | 'qr'] += t.amount;
    row.total += t.amount;
    row.customers += t.customerCount ?? 1;
    row.commission += t.commission ?? 0;
  }
  for (const a of adj) day(a.businessDate).commission += a.amount;
  for (const row of days.values()) row.cashBalance = row.cash - row.commission;
  return [...days.values()].sort((a, b) => a.businessDate.localeCompare(b.businessDate));
}

export async function staffSummary(from: string, to: string): Promise<StaffRow[]> {
  const { tx, adj } = await load(from, to);
  const rows = new Map<string, StaffRow>();
  const row = (c: string) =>
    rows.get(c) ?? rows.set(c, { staffCode: c, customers: 0, hours: 0, sales: 0, commission: 0 }).get(c)!;

  for (const t of tx) {
    const r = row(t.staffCode);
    r.sales += t.amount;
    r.commission += t.commission ?? 0;
    if ((t.customerCount ?? 1) === 1) {
      r.customers += 1;
      r.hours += t.hours ?? 0; // จ่ายสองช่องทาง: นับชั่วโมงครั้งเดียว
    }
  }
  for (const a of adj) row(a.staffCode).commission += a.amount;
  return [...rows.values()].sort((a, b) => a.staffCode.localeCompare(b.staffCode, undefined, { numeric: true }));
}

export function totals(rows: DailyRow[]) {
  return rows.reduce(
    (t, r) => ({
      total: t.total + r.total, customers: t.customers + r.customers, cash: t.cash + r.cash, card: t.card + r.card,
      qr: t.qr + r.qr, commission: t.commission + r.commission, cashBalance: t.cashBalance + r.cashBalance,
    }),
    { total: 0, customers: 0, cash: 0, card: 0, qr: 0, commission: 0, cashBalance: 0 },
  );
}
