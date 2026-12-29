#!/usr/bin/env python3
"""
นำเข้าข้อมูลเก่าจากชีท TimeScheduleMassage (ไฟล์ .xlsx ที่ export จาก Google Sheets) → SQL สำหรับ db/schema.sql

    # MongoDB (MEAN): ได้ไฟล์ JSON แล้วนำเข้าด้วย backend
    python3 tools/import_sheets.py "TimeScheduleMassage October 2026.xlsx" --json -o oct.json
    cd backend && npm run import -- ../oct.json

    # PostgreSQL: ได้ไฟล์ SQL
    python3 tools/import_sheets.py "TimeScheduleMassage October 2026.xlsx" -o import.sql

วิธีอ่าน:
- วันที่ของแต่ละคอลัมน์ เอามาจากสูตรใน Total_sum (=(Week_N!P$19) → วันที่ 1 อยู่ Week_N คอลัมน์ P)
  จึงไม่สนหัวตารางวันที่ในแต่ละ Week ซึ่งบางเดือนพิมพ์ผิด
- แถวรายการ: หาแถวหัวตาราง (A = "Room…", B = "Name") แล้วอ่านทุกแถวถัดไป
  แต่ละวันมี 3 คอลัมน์: Cash, Credit-Card, Customer
- ค่าคอม: ตาราง "Name" ช่วงแถว 20–40 → commission_adjustments (รายวันรายคน)
- ตรวจยอดกับ Total_sum ทุกวัน (Total / Cash / Card / Comm) — ถ้าไม่ตรงจะเตือนและออกด้วย exit 1 (ใช้ --force เพื่อข้าม)

เขียนไฟล์ SQL แบบ idempotent: ลบข้อมูล source='sheet_import' ของเดือนนั้นก่อนแล้วค่อยใส่ใหม่
"""
import argparse, calendar, datetime as dt, json, re, sys
from collections import defaultdict

import openpyxl
from openpyxl.utils import column_index_from_string

DAY_RE = re.compile(r"=\(?\s*'?(Week_\d+)'?!\$?([A-Z]+)\$?\d+\s*\)?")
MONTHS = {m.lower(): i for i, m in enumerate(calendar.month_name) if m}
MONTHS.update({"febuary": 2})  # สะกดผิดในไฟล์เก่า


def num(v):
    if v is None or v == "":
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).replace(",", ""))
    except ValueError:
        return 0.0


def code(v):
    if v is None or str(v).strip() == "":
        return None
    v = num(v) if isinstance(v, (int, float)) else str(v).strip()
    return str(int(v)) if isinstance(v, float) and v.is_integer() else str(v)


def as_time(v):
    if isinstance(v, dt.time):
        return v
    if isinstance(v, dt.datetime):
        return v.time()
    if isinstance(v, (int, float)) and 0 <= v < 1:
        m = round(v * 24 * 60)
        return dt.time(m // 60 % 24, m % 60)
    return None


def month_of(wb, path, override):
    if override:
        y, m = override.split("-")
        return int(y), int(m)
    text = f"{wb['Total_sum']['A1'].value} {path}".lower()
    y = re.search(r"20\d\d", text)
    m = next((n for name, n in MONTHS.items() if name in text), None)
    if not (y and m):
        sys.exit(f"{path}: หาเดือน/ปีไม่เจอ ใส่ --month YYYY-MM")
    return int(y.group()), m


def q(s):
    return "null" if s is None else "'" + str(s).replace("'", "''") + "'"


def parse(path, month_override=None):
    wbf = openpyxl.load_workbook(path)                    # สูตร
    wbv = openpyxl.load_workbook(path, data_only=True)    # ค่าที่คำนวณแล้ว
    year, month = month_of(wbf, path, month_override)
    ts_f, ts_v = wbf["Total_sum"], wbv["Total_sum"]

    # (sheet, cash column index) -> date, และยอดใน Total_sum ไว้ตรวจ
    colmap, expected = {}, {}
    for r in range(3, 34):
        day = ts_f.cell(r, 1).value
        f = ts_f.cell(r, 2).value
        if day is None or not isinstance(f, str):
            continue
        m = DAY_RE.match(f.replace(" ", ""))
        if not m:
            continue
        d = dt.date(year, month, int(num(day)))
        colmap[(m.group(1), column_index_from_string(m.group(2)))] = d
        expected[d] = {k: num(ts_v.cell(r, c).value) for k, c in
                       (("total", 2), ("customers", 3), ("cash", 4), ("card", 5), ("comm", 6))}

    tx, adj, warnings = [], [], []
    for (sheet, cash_col), d in sorted(colmap.items(), key=lambda kv: kv[1]):
        ws = wbv[sheet]
        # แถวหัวตารางรายการ
        hdr = next((r for r in range(30, 80)
                    if str(ws.cell(r, 1).value or "").lower().startswith("room")
                    and str(ws.cell(r, 2).value or "").strip().lower() == "name"), None)
        if hdr is None:
            warnings.append(f"{sheet}: ไม่เจอหัวตารางรายการ")
            continue
        for r in range(hdr + 1, ws.max_row + 1):
            cash, card = num(ws.cell(r, cash_col).value), num(ws.cell(r, cash_col + 1).value)
            if cash <= 0 and card <= 0:
                continue
            staff = code(ws.cell(r, 2).value)
            if staff is None:
                warnings.append(f"{sheet}!R{r} {d}: มียอดแต่ไม่มีชื่อพนักงาน")
                staff = "UNKNOWN"
            tin, tout = as_time(ws.cell(r, 4).value), as_time(ws.cell(r, 5).value)
            hours = None
            if tin and tout:
                mins = (tout.hour * 60 + tout.minute) - (tin.hour * 60 + tin.minute)
                hours = round((mins % (24 * 60)) / 60, 1) or None
            room = ws.cell(r, 1).value
            stype = str(ws.cell(r, 3).value or "Unknown").strip()
            first = True
            for amount, pay in ((cash, "cash"), (card, "card")):
                if amount > 0:   # จ่ายสองช่องทาง → 2 แถว แต่นับลูกค้า 1 คน
                    tx.append(dict(date=d, room=str(room).strip() if room else None, staff=staff,
                                   type=stype, hours=hours, tin=tin, tout=tout, amount=amount, pay=pay,
                                   cust=1 if first else 0))
                    first = False
        # ตารางค่าคอม: แถวที่ B = "Name" ช่วง 20–40
        chdr = next((r for r in range(18, 42) if str(ws.cell(r, 2).value or "").strip().lower() == "name"), None)
        if chdr:
            r = chdr + 1
            while r < chdr + 15 and code(ws.cell(r, 2).value):
                v = num(ws.cell(r, cash_col).value)
                if v:
                    adj.append(dict(date=d, staff=code(ws.cell(r, 2).value), amount=v))
                r += 1

    # ตรวจยอดกับ Total_sum
    got = defaultdict(lambda: defaultdict(float))
    for t in tx:
        g = got[t["date"]]
        g["total"] += t["amount"]; g[t["pay"]] += t["amount"]; g["customers"] += t["cust"]
    for a in adj:
        got[a["date"]]["comm"] += a["amount"]
    mismatches = []
    for d, e in sorted(expected.items()):
        g = got[d]
        for k in ("total", "cash", "card", "comm"):
            if abs(g[k] - e[k]) > 0.5:
                mismatches.append(f"{d} {k}: อ่านได้ {g[k]:g} แต่ Total_sum = {e[k]:g}")
        if abs(g["customers"] - e["customers"]) > 0.5:
            # สูตรนับลูกค้าในชีทเก่ามีบั๊ก (Week_1 อ้างแถวถัดไป) จึงแค่เตือน — ฐานข้อมูลนับจากแถวจริง
            warnings.append(f"{d} ลูกค้า: นับจากแถวได้ {g['customers']:g}, Total_sum = {e['customers']:g} (ใช้ค่าจากแถว)")
    return dict(year=year, month=month, tx=tx, adj=adj, warnings=warnings, mismatches=mismatches,
                expected_total=sum(e["total"] for e in expected.values()),
                expected={k: sum(e[k] for e in expected.values()) for k in ("total", "cash", "card", "comm")})


def to_json(res):
    y, m = res["year"], res["month"]
    hm = lambda t: t.strftime("%H:%M") if t else None
    return {
        "year": y, "month": m,
        "from": str(dt.date(y, m, 1)), "to": str(dt.date(y, m, calendar.monthrange(y, m)[1])),
        "transactions": [dict(date=str(t["date"]), room=t["room"], staff=t["staff"], type=t["type"], hours=t["hours"],
                              timeIn=hm(t["tin"]), timeOut=hm(t["tout"]), amount=t["amount"], payment=t["pay"],
                              customerCount=t["cust"]) for t in res["tx"]],
        "adjustments": [dict(date=str(a["date"]), staff=a["staff"], amount=a["amount"]) for a in res["adj"]],
        "expected": {"total": res["expected"]["total"], "cash": res["expected"]["cash"],
                     "card": res["expected"]["card"], "commission": res["expected"]["comm"]},
    }


def to_sql(res):
    y, m = res["year"], res["month"]
    first, last = dt.date(y, m, 1), dt.date(y, m, calendar.monthrange(y, m)[1])
    out = [f"-- import {calendar.month_name[m]} {y}: {len(res['tx'])} transactions, {len(res['adj'])} commission rows",
           "begin;"]
    staff = sorted({t["staff"] for t in res["tx"]} | {a["staff"] for a in res["adj"]})
    rooms = sorted({t["room"] for t in res["tx"] if t["room"]})
    out += [f"insert into staff (code) values ({q(s)}) on conflict (code) do nothing;" for s in staff]
    out += [f"insert into rooms (name) values ({q(r)}) on conflict (name) do nothing;" for r in rooms]
    out.append(f"delete from transactions where source = 'sheet_import' and business_date between '{first}' and '{last}';")
    out.append(f"delete from commission_adjustments where reason = 'sheet_import' and business_date between '{first}' and '{last}';")
    for t in res["tx"]:
        out.append(
            "insert into transactions (business_date, room_id, staff_id, service_type, hours, time_in, time_out, amount, payment, customer_count, source) "
            f"values ('{t['date']}', (select id from rooms where name = {q(t['room'])}), (select id from staff where code = {q(t['staff'])}), "
            f"{q(t['type'])}, {t['hours'] if t['hours'] else 'null'}, {q(t['tin'])}, {q(t['tout'])}, {t['amount']:g}, '{t['pay']}', {t['cust']}, 'sheet_import');")
    for a in res["adj"]:
        out.append(f"insert into commission_adjustments (business_date, staff_id, amount) values ('{a['date']}', "
                   f"(select id from staff where code = {q(a['staff'])}), {a['amount']:g});")
    out.append("commit;")
    return "\n".join(out) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("files", nargs="+")
    ap.add_argument("-o", "--out", default=None, help="ไฟล์ผลลัพธ์ (ค่าเริ่มต้น import.sql หรือ import.json)")
    ap.add_argument("--month", help="YYYY-MM ถ้าชื่อไฟล์/หัวชีทไม่บอกเดือน (ใช้ได้เมื่อมีไฟล์เดียว)")
    ap.add_argument("--force", action="store_true", help="เขียนไฟล์แม้ยอดไม่ตรง Total_sum")
    ap.add_argument("--json", action="store_true", help="เขียน JSON สำหรับ MongoDB (backend: npm run import) แทน SQL")
    a = ap.parse_args()
    a.out = a.out or ("import.json" if a.json else "import.sql")
    sql, bad = [], False
    for f in a.files:
        res = parse(f, a.month)
        total = sum(t["amount"] for t in res["tx"])
        print(f"{f}: {calendar.month_name[res['month']]} {res['year']} — {sum(t['cust'] for t in res['tx'])} ลูกค้า ({len(res['tx'])} การชำระ), "
              f"ยอด {total:,.0f} (Total_sum {res['expected_total']:,.0f}), ค่าคอม {len(res['adj'])} แถว")
        for w in res["warnings"]:
            print("  ! " + w)
        for mm in res["mismatches"]:
            print("  ✗ " + mm)
        bad |= bool(res["mismatches"])
        sql.append(to_json(res) if a.json else to_sql(res))
    if bad and not a.force:
        sys.exit("ยอดไม่ตรงกับ Total_sum — ตรวจไฟล์ หรือใช้ --force")
    with open(a.out, "w", encoding="utf-8") as f:
        if a.json:
            json.dump(sql if len(sql) > 1 else sql[0], f, ensure_ascii=False, indent=1)
        else:
            f.write("\n".join(sql))
    print(f"→ {a.out}")


if __name__ == "__main__":
    main()
