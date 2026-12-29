import { Schema, model, Types, type InferSchemaType } from 'mongoose';

// ---------- master data ------------------------------------------------

const staffSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, trim: true }, // เลขพนักงานในชีท เช่น '24'
    nickname: { type: String, trim: true },
    commissionPerHour: { type: Number, required: true, default: 24, min: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
export const Staff = model('Staff', staffSchema);

const roomSchema = new Schema({
  name: { type: String, required: true, unique: true, trim: true }, // 'Room1' …
  sortOrder: { type: Number, default: 0 },
  active: { type: Boolean, default: true },
});
export const Room = model('Room', roomSchema);

const serviceSchema = new Schema({
  type: { type: String, required: true, trim: true }, // Thai, Oil, Pro …
  hours: { type: Number, required: true, min: 0.5 },
  price: { type: Number, required: true, min: 0 },
  active: { type: Boolean, default: true },
});
serviceSchema.index({ type: 1, hours: 1 }, { unique: true });
export const Service = model('Service', serviceSchema);

// ---------- daily operations ------------------------------------------

export const PAYMENT_METHODS = ['cash', 'card', 'qr'] as const;

// 1 เอกสาร = 1 การชำระ (ลูกค้าจ่าย เงินสด+บัตร = 2 เอกสาร, เอกสารที่สอง customerCount = 0)
const transactionSchema = new Schema(
  {
    businessDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ }, // วันทำการ 'YYYY-MM-DD'
    room: { type: Types.ObjectId, ref: 'Room' },
    roomName: String, // snapshot
    staff: { type: Types.ObjectId, ref: 'Staff', required: true },
    staffCode: { type: String, required: true }, // snapshot — รายงานไม่ต้อง $lookup
    service: { type: Types.ObjectId, ref: 'Service' },
    serviceType: { type: String, required: true }, // snapshot ณ ตอนขาย
    hours: Number,
    timeIn: { type: String, match: /^\d{2}:\d{2}$/ },
    timeOut: { type: String, match: /^\d{2}:\d{2}$/ },
    amount: { type: Number, required: true, min: 0 },
    payment: { type: String, enum: PAYMENT_METHODS, required: true },
    commission: { type: Number, default: 0 },
    customerCount: { type: Number, enum: [0, 1], default: 1 },
    note: String,
    source: { type: String, enum: ['app', 'sheet_import'], default: 'app' },
    createdBy: { type: Types.ObjectId, ref: 'User' },
    voidedAt: Date, // ยกเลิกรายการ: ไม่ลบ แต่ทำเครื่องหมาย
    voidReason: String,
  },
  { timestamps: true },
);
transactionSchema.index({ businessDate: 1, voidedAt: 1 });
transactionSchema.index({ staff: 1, businessDate: 1 });
export const Transaction = model('Transaction', transactionSchema);
export type TransactionDoc = InferSchemaType<typeof transactionSchema>;

// ค่าคอมที่ไม่ผูกกับรายการเดียว: ข้อมูลเก่าจากชีท, โบนัส, หักเงิน
const commissionAdjustmentSchema = new Schema(
  {
    businessDate: { type: String, required: true },
    staff: { type: Types.ObjectId, ref: 'Staff', required: true },
    staffCode: { type: String, required: true },
    amount: { type: Number, required: true },
    reason: { type: String, default: 'sheet_import' },
  },
  { timestamps: true },
);
commissionAdjustmentSchema.index({ businessDate: 1 });
export const CommissionAdjustment = model('CommissionAdjustment', commissionAdjustmentSchema);

// ปิดยอดประจำวัน
const dailyCloseSchema = new Schema(
  {
    businessDate: { type: String, required: true, unique: true },
    expectedCash: { type: Number, required: true }, // เงินสดรับ − ค่าคอม
    countedCash: { type: Number, required: true },
    difference: { type: Number, required: true }, // counted − expected
    note: String,
    closedBy: { type: Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
export const DailyClose = model('DailyClose', dailyCloseSchema);

// ---------- users ------------------------------------------------------

export const ROLES = ['owner', 'cashier'] as const;
export type Role = (typeof ROLES)[number];

const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, trim: true, lowercase: true },
    passwordHash: { type: String, required: true },
    name: String,
    role: { type: String, enum: ROLES, required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
export const User = model('User', userSchema);
