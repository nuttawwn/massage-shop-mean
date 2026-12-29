import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/index.js';
import { requireAuth, signToken } from '../lib/auth.js';

export const authRouter = Router();

const loginBody = z.object({ username: z.string().min(1), password: z.string().min(1) });

authRouter.post('/login', async (req, res) => {
  const { username, password } = loginBody.parse(req.body);
  const user = await User.findOne({ username: username.toLowerCase(), active: true });
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    return res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
  }
  const me = { id: String(user._id), username: user.username, role: user.role as 'owner' | 'cashier', name: user.name ?? undefined };
  res.json({ token: signToken(me), user: me });
});

authRouter.get('/me', requireAuth, (req, res) => res.json(req.user));
