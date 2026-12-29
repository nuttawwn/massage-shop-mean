import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import mongoose from 'mongoose';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// Express 5 ส่ง error จาก async handler มาที่นี่เอง
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err instanceof ZodError) return res.status(400).json({ error: 'ข้อมูลไม่ถูกต้อง', details: err.issues });
  if (err instanceof mongoose.Error.ValidationError) return res.status(400).json({ error: err.message });
  if (err instanceof mongoose.Error.CastError) return res.status(400).json({ error: 'รหัสไม่ถูกต้อง' });
  if ((err as { code?: number }).code === 11000) return res.status(409).json({ error: 'ข้อมูลซ้ำ' });
  console.error(err);
  res.status(500).json({ error: 'เกิดข้อผิดพลาดในระบบ' });
}
