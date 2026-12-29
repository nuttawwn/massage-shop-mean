import { Router } from 'express';
import { z } from 'zod';
import { Room, Service, Staff, Transaction, PAYMENT_METHODS } from '../models/index.js';
import { addHours, overlaps, span, todayInShop } from '../lib/time.js';
import { HttpError } from '../lib/errors.js';

export const transactionsRouter = Router();

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeStr = z.string().regex(/^\d{2}:\d{2}$/);
const objectId = z.string().regex(/^[0-9a-f]{24}$/i);

const createBody = z.object({
  businessDate: dateStr.optional(), // ไม่ส่ง = วันนี้ (เวลาไทย)
  roomId: objectId,
  staffId: objectId,
  serviceId: objectId,
  timeIn: timeStr,
  payment: z.enum(PAYMENT_METHODS),
  note: z.string().max(500).optional(),
});

/** รายการของวัน */
transactionsRouter.get('/', async (req, res) => {
  const date = dateStr.parse(req.query.date ?? todayInShop());
  const includeVoided = req.query.includeVoided === 'true';
  const list = await Transaction.find({ businessDate: date, ...(includeVoided ? {} : { voidedAt: null }) })
    .sort({ timeIn: 1, createdAt: 1 })
    .lean();
  res.json(list);
});

/**
 * บันทึกรายการ: ราคา ชั่วโมง เวลาออก และค่าคอม คำนวณที่เซิร์ฟเวอร์จากข้อมูลหลัก
 * (หน้าร้านส่งมาแค่ ห้อง / พนักงาน / บริการ / เวลาเข้า / วิธีชำระ)
 */
transactionsRouter.post('/', async (req, res) => {
  const body = createBody.parse(req.body);
  const businessDate = body.businessDate ?? todayInShop();
  const [room, staff, service] = await Promise.all([
    Room.findById(body.roomId), Staff.findById(body.staffId), Service.findById(body.serviceId),
  ]);
  if (!room?.active) throw new HttpError(400, 'ไม่พบห้องนี้');
  if (!staff?.active) throw new HttpError(400, 'ไม่พบพนักงานนี้');
  if (!service?.active) throw new HttpError(400, 'ไม่พบบริการนี้');

  const timeOut = addHours(body.timeIn, service.hours);
  const mine = span(body.timeIn, timeOut);

  // กันจองห้องซ้อน และพนักงานคนเดียวรับลูกค้าสองคนพร้อมกัน
  const sameDay = await Transaction.find({ businessDate, voidedAt: null, customerCount: 1 }).lean();
  for (const t of sameDay) {
    if (!t.timeIn || !t.timeOut) continue;
    if (!overlaps(mine, span(t.timeIn, t.timeOut))) continue;
    if (String(t.room) === String(room._id)) throw new HttpError(409, `${room.name} มีลูกค้า ${t.timeIn}–${t.timeOut}`);
    if (String(t.staff) === String(staff._id)) throw new HttpError(409, `พนักงาน #${staff.code} ติดลูกค้า ${t.timeIn}–${t.timeOut}`);
  }

  const doc = await Transaction.create({
    businessDate,
    room: room._id, roomName: room.name,
    staff: staff._id, staffCode: staff.code,
    service: service._id, serviceType: service.type, hours: service.hours,
    timeIn: body.timeIn, timeOut,
    amount: service.price,
    payment: body.payment,
    commission: service.hours * staff.commissionPerHour,
    note: body.note,
    createdBy: req.user?.id,
  });
  res.status(201).json(doc);
});

/** ยกเลิกรายการ (ไม่ลบ) */
transactionsRouter.patch('/:id/void', async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(1, 'ใส่เหตุผล') }).parse(req.body);
  const doc = await Transaction.findOneAndUpdate(
    { _id: objectId.parse(req.params.id), voidedAt: null },
    { voidedAt: new Date(), voidReason: reason },
    { new: true },
  );
  if (!doc) throw new HttpError(404, 'ไม่พบรายการ หรือยกเลิกไปแล้ว');
  res.json(doc);
});
