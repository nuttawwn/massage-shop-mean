# ระบบร้านนวด — MEAN Stack

ระบบหน้าร้านสำหรับร้านนวด ใช้แทนการจดกระดาษแล้วพิมพ์ลง Google Sheet (`TimeScheduleMassage <Month> <Year>`)

| ชั้น | ใช้อะไร |
|---|---|
| **M**ongoDB | ฐานข้อมูล (Mongoose 8) |
| **E**xpress | REST API (Express 5 + Zod ตรวจข้อมูล + JWT ล็อกอิน) |
| **A**ngular | หน้าเว็บ (Angular 22, standalone components + signals) |
| **N**ode.js | 20 ขึ้นไป (ทดสอบบน 22) |

ต้นแบบหน้าจอ: https://claude.ai/artifact/HP7KpfYMNx26cE71xGD6gU

## โครงสร้าง

```
backend/                 Express API (TypeScript)
  src/models/            Mongoose schema: Staff, Room, Service, Transaction, CommissionAdjustment, DailyClose, User
  src/routes/            auth, master (พนักงาน/ห้อง/บริการ), transactions, operations (บอร์ด/ปิดยอด), reports
  src/lib/               ล็อกอิน, รายงาน, เวลา (รองรับเลยเที่ยงคืน), error handler
  src/scripts/seed.ts    ข้อมูลตั้งต้น + ผู้ใช้ owner / cashier
  src/scripts/import.ts  นำเข้าข้อมูลเก่าจากชีท (JSON) → MongoDB แล้วตรวจยอดกับชีทอีกรอบ
  src/api.test.ts        ทดสอบ API 13 เคส
frontend/                Angular app
  src/app/core/          api service, auth (token + guard + interceptor), ชนิดข้อมูล
  src/app/layout/        เมนูด้านซ้าย
  src/app/pages/         login, entry (บันทึกรายการ), board (ห้อง & คิว), close (ปิดยอด), dashboard (รายงาน)
tools/
  import_sheets.py       อ่านไฟล์ .xlsx ของชีทเก่า → JSON (หรือ SQL)
  build_month.py         สร้างชีทเดือนใหม่จาก Template (ใช้ช่วงที่ยังทำคู่กับชีท)
docker-compose.yml       MongoDB สำหรับเครื่อง dev
```

## เริ่มใช้งาน (เครื่อง dev)

ต้องมี Node.js 20+, Python 3 (สำหรับนำเข้าชีทเก่า) และ MongoDB (Docker หรือ MongoDB Atlas ฟรี)

```bash
# 1) ฐานข้อมูล
docker compose up -d                  # หรือใช้ MongoDB Atlas แล้วใส่ URL ใน backend/.env

# 2) backend
cd backend
cp .env.example .env                  # แก้ JWT_SECRET และรหัสผ่านเริ่มต้น
npm install
npm run seed                          # สร้างพนักงาน ห้อง ราคา และผู้ใช้ owner / cashier
npm run dev                           # http://localhost:3000/api

# 3) frontend (เปิด terminal ใหม่)
cd frontend
npm install
npm start                             # http://localhost:4200  (ส่ง /api ไป backend ผ่าน proxy.conf.json)
```

ล็อกอินด้วยผู้ใช้ใน `.env` (ค่าเริ่มต้น `owner` / `owner1234`) แล้วเปลี่ยนรหัสผ่านก่อนใช้จริง

## นำเข้าข้อมูลเก่าจาก Google Sheet

1. ใน Google Sheets: File → Download → Microsoft Excel (.xlsx) ทีละเดือน ใส่โฟลเดอร์ `exports/`
   (ชื่อไฟล์ต้องมีชื่อเดือนกับปี เช่น `TimeScheduleMassage October 2026.xlsx`)
2. แปลงเป็น JSON แล้วนำเข้า:

```bash
pip install openpyxl
python3 tools/import_sheets.py exports/*.xlsx --json -o exports/import.json
cd backend && npm run import -- ../exports/import.json
```

- **หาวันที่จากสูตรใน `Total_sum`:** ไม่พลาดแม้หัววันที่ในชีทจะพิมพ์ผิด
- **ตรวจยอดกับ `Total_sum` สองรอบ:** รอบแรกตอนอ่านไฟล์ รอบสองหลังลง MongoDB ถ้าไม่ตรงจะแจ้งว่าผิดวันไหน
- **รันซ้ำได้:** ลบข้อมูลที่นำเข้าไว้ของเดือนนั้นก่อน แล้วค่อยใส่ใหม่
- **ทดสอบกับ October 2026 แล้ว:** 156 ลูกค้า, ยอด 17,442, ค่าคอม 5,568 ตรงกับชีท

> โฟลเดอร์ `exports/`, ไฟล์ `.xlsx` และ `import*.json` อยู่ใน `.gitignore` เพราะเป็นข้อมูลจริงของร้าน

## API หลัก

| Method | Path | ใช้ทำอะไร | สิทธิ์ |
|---|---|---|---|
| POST | `/api/auth/login` | ล็อกอิน → JWT | – |
| GET | `/api/staff` `/api/rooms` `/api/services` | ข้อมูลหลัก | ทุกคน |
| POST/PUT | `/api/staff` `/api/rooms` `/api/services` | เพิ่ม/แก้ข้อมูลหลัก | owner |
| GET | `/api/transactions?date=` | รายการของวัน | ทุกคน |
| POST | `/api/transactions` | บันทึกรายการ (ราคา, เวลาออก, ค่าคอม คำนวณที่เซิร์ฟเวอร์ และกันห้อง/พนักงานซ้อนเวลา) | ทุกคน |
| PATCH | `/api/transactions/:id/void` | ยกเลิกรายการ (ไม่ลบ) | ทุกคน |
| GET | `/api/board` | สถานะห้อง + คิวพนักงาน | ทุกคน |
| GET/POST | `/api/daily-close` | ปิดยอดประจำวัน (แคชเชียร์ปิดได้ครั้งเดียว เจ้าของแก้ได้) | ทุกคน |
| GET | `/api/reports/daily` `/api/reports/staff` | รายงานรายวัน / รายพนักงาน | ทุกคน |
| GET | `/api/reports/month?year=&month=` | Dashboard รายเดือน | owner |

## ชีทเดิม → MongoDB

| ในชีท | ใน MongoDB |
|---|---|
| รายชื่อพนักงาน (B4:B12) | `staff` (code, commissionPerHour) |
| dropdown ห้อง | `rooms` |
| ประเภท + ราคา | `services` (type, hours, price) |
| แถวรายการ (แถว 50+) | `transactions` 1 เอกสาร/การชำระ |
| ตารางค่าคอม (แถว 25–32) | `transactions.commission` (รายการใหม่) / `commissionadjustments` (ข้อมูลเก่า) |
| Com / Cash (แถว 36–37) | `dailycloses` |
| Total_sum | `GET /api/reports/daily` |
| Week_1–Week_6 | ไม่ต้องมีแล้ว ใช้ช่วงวันที่แทน |

## ทดสอบ

```bash
cd backend && npm test           # ใช้ฐานข้อมูลแยก <ชื่อ>_test แล้วลบทิ้งเมื่อจบ
cd backend && npm run typecheck
cd frontend && npm run build
```

## ขั้นต่อไป

- [ ] นำเข้าชีทเก่าทุกเดือน (2024 – ปัจจุบัน)
- [ ] หน้าตั้งค่าสำหรับ owner: แก้ราคา / พนักงาน / ห้อง / ผู้ใช้ (API มีแล้ว)
- [ ] เปลี่ยนรหัสผ่านผู้ใช้
- [ ] ส่งยอดปิดวันลง Google Sheet เป็นข้อมูลสำรอง (Google Sheets API)
- [ ] แจ้งยอดปิดวันทาง LINE (Messaging API)
- [ ] PWA สำหรับแท็บเล็ตหน้าร้าน
- [ ] Deploy: MongoDB Atlas + backend (Render / Railway / VPS) + frontend (Netlify / Vercel / nginx)
