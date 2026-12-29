import { Router } from 'express';
import { z } from 'zod';
import { Room, Service, Staff } from '../models/index.js';
import { requireRole } from '../lib/auth.js';

// ข้อมูลหลัก: พนักงาน / ห้อง / บริการ — ทุกคนอ่านได้, เจ้าของร้านแก้ได้
export const masterRouter = Router();

const staffBody = z.object({
  code: z.string().trim().min(1),
  nickname: z.string().trim().optional(),
  commissionPerHour: z.number().min(0).default(24),
  active: z.boolean().default(true),
});
const roomBody = z.object({ name: z.string().trim().min(1), sortOrder: z.number().int().default(0), active: z.boolean().default(true) });
const serviceBody = z.object({ type: z.string().trim().min(1), hours: z.number().min(0.5), price: z.number().min(0), active: z.boolean().default(true) });

masterRouter.get('/staff', async (_req, res) => {
  const list = await Staff.find().lean();
  res.json(list.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })));
});
masterRouter.post('/staff', requireRole('owner'), async (req, res) => res.status(201).json(await Staff.create(staffBody.parse(req.body))));
masterRouter.put('/staff/:id', requireRole('owner'), async (req, res) =>
  res.json(await Staff.findByIdAndUpdate(req.params.id, staffBody.partial().parse(req.body), { new: true, runValidators: true })),
);

masterRouter.get('/rooms', async (_req, res) => res.json(await Room.find().sort({ sortOrder: 1, name: 1 }).lean()));
masterRouter.post('/rooms', requireRole('owner'), async (req, res) => res.status(201).json(await Room.create(roomBody.parse(req.body))));
masterRouter.put('/rooms/:id', requireRole('owner'), async (req, res) =>
  res.json(await Room.findByIdAndUpdate(req.params.id, roomBody.partial().parse(req.body), { new: true, runValidators: true })),
);

masterRouter.get('/services', async (_req, res) => res.json(await Service.find().sort({ type: 1, hours: 1 }).lean()));
masterRouter.post('/services', requireRole('owner'), async (req, res) => res.status(201).json(await Service.create(serviceBody.parse(req.body))));
masterRouter.put('/services/:id', requireRole('owner'), async (req, res) =>
  res.json(await Service.findByIdAndUpdate(req.params.id, serviceBody.partial().parse(req.body), { new: true, runValidators: true })),
);
