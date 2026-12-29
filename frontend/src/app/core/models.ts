// ชนิดข้อมูลที่ตรงกับ backend (backend/src/models/index.ts และ routes/*)

export type Role = 'owner' | 'cashier';
export type Payment = 'cash' | 'card' | 'qr';

export interface User {
  id: string;
  username: string;
  role: Role;
  name?: string;
}

export interface Staff {
  _id: string;
  code: string;
  nickname?: string;
  commissionPerHour: number;
  active: boolean;
}

export interface Room {
  _id: string;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface Service {
  _id: string;
  type: string;
  hours: number;
  price: number;
  active: boolean;
}

export interface Transaction {
  _id: string;
  businessDate: string;
  roomName?: string;
  staffCode: string;
  serviceType: string;
  hours?: number;
  timeIn?: string;
  timeOut?: string;
  amount: number;
  payment: Payment;
  commission: number;
  customerCount: 0 | 1;
  note?: string;
  voidedAt?: string;
  voidReason?: string;
}

export interface NewTransaction {
  businessDate?: string;
  roomId: string;
  staffId: string;
  serviceId: string;
  timeIn: string;
  payment: Payment;
  note?: string;
}

export interface BoardRoom {
  id: string;
  name: string;
  status: 'free' | 'busy';
  staffCode?: string;
  serviceType?: string;
  hours?: number;
  timeIn?: string;
  timeOut?: string;
  minutesLeft?: number;
}

export interface BoardQueueItem {
  id: string;
  code: string;
  nickname?: string;
  customersToday: number;
  busyUntil: string | null;
  roomName: string | null;
}

export interface Board {
  date: string;
  now: string;
  rooms: BoardRoom[];
  queue: BoardQueueItem[];
}

export interface DailyRow {
  businessDate: string;
  total: number;
  customers: number;
  cash: number;
  card: number;
  qr: number;
  commission: number;
  cashBalance: number;
}

export type Totals = Omit<DailyRow, 'businessDate'>;

export interface StaffRow {
  staffCode: string;
  customers: number;
  hours: number;
  sales: number;
  commission: number;
}

export interface DailyCloseRecord {
  businessDate: string;
  expectedCash: number;
  countedCash: number;
  difference: number;
  note?: string;
  updatedAt: string;
}

export interface DailyCloseView {
  summary: DailyRow;
  staff: StaffRow[];
  expectedCash: number;
  closed: DailyCloseRecord | null;
}

export interface MonthReport {
  from: string;
  to: string;
  totals: Totals;
  averagePerDay: number;
  averagePerCustomer: number;
  days: DailyRow[];
  staff: StaffRow[];
  byWeekday: { weekday: number; average: number }[];
}
