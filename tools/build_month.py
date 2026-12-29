#!/usr/bin/env python3
"""Build a TimeScheduleMassage month workbook from the template .xlsx.

usage: build_month.py TEMPLATE.xlsx YEAR MONTH OUT.xlsx [--master Week_5] [--day-format 'mmm"-"d']
"""
import argparse, calendar, copy, datetime as dt, re, sys
import openpyxl
from openpyxl.utils import get_column_letter as L

DAY_COLS = [7 + 3 * i for i in range(7)]          # G J M P S V Y (Mon..Sun)
MONEY_COLS = [c + k for c in DAY_COLS for k in (0, 1)]  # Cash, Credit-Card
FIRST, LAST = 50, 268                              # detail-log rows (header = row 49)

ap = argparse.ArgumentParser()
ap.add_argument("template"); ap.add_argument("year", type=int); ap.add_argument("month", type=int)
ap.add_argument("out"); ap.add_argument("--master", default="Week_5")
ap.add_argument("--day-format", default='mmm"-"d')
a = ap.parse_args()

first = dt.date(a.year, a.month, 1)
ndays = calendar.monthrange(a.year, a.month)[1]
monday0 = first - dt.timedelta(days=first.weekday())          # Monday on/before the 1st
nweeks = -(-(first.weekday() + ndays) // 7)                   # ceil -> 4..6

wb = openpyxl.load_workbook(a.template)
master = wb[a.master]
mnum = int(re.search(r"\d+", a.master).group())
staff = [master.cell(r, 2).value for r in range(4, 13)]
old_weeks = [ws for ws in wb.worksheets if re.fullmatch(r"Week_\d+", ws.title) and ws is not master]
chain = re.compile(r"\(Week_%d!(\$?[A-Z]+\$?\d+)\)\+" % (mnum - 1))

new = []
for n in range(1, nweeks + 1):
    ws = wb.copy_worksheet(master)
    ws.title = f"tmp_Week_{n}"
    ws.freeze_panes = master.freeze_panes
    ws.sheet_properties.tabColor = master.sheet_properties.tabColor
    for dv in master.data_validations.dataValidation:
        ws.add_data_validation(copy.deepcopy(dv))
    # carry-forward formulas: Week_N uses Week_{N-1}; Week_1 has none
    for row in ws.iter_rows():
        for c in row:
            if isinstance(c.value, str) and c.value.startswith("="):
                c.value = chain.sub("" if n == 1 else rf"(Week_{n-1}!\1)+", c.value)
    # staff list (summary + commission table)
    for i, s in enumerate(staff):
        ws.cell(4 + i, 2).value = s
        if i < 8:
            ws.cell(25 + i, 2).value = s
    # per-staff summary rows 4-12: clean, consistent SUMIF ranges
    for r in range(4, 13):
        for col in range(6, 28):
            x = L(col)
            ws.cell(r, col).value = f"=SUMIF($B${FIRST}:$B${LAST}, $B{r}, {x}${FIRST}:{x}${LAST})"
    # date headers (main table row 2, expense summary row 23)
    for i, col in enumerate(DAY_COLS):
        d = dt.datetime.combine(monday0 + dt.timedelta(days=7 * (n - 1) + i), dt.time())
        for r in (2, 23):
            ws.cell(r, col).value = d
            ws.cell(r, col).number_format = a.day_format
    # empty the commission table
    for r in range(25, 33):
        for col in DAY_COLS:
            ws.cell(r, col).value = 0
    # empty the detail log, rewrite its formulas
    for r in range(FIRST, LAST + 1):
        for col in range(1, 6):
            ws.cell(r, col).value = None
        ws.cell(r, 6).value = f"=SUM((E{r}-D{r}))"
        for col in DAY_COLS:
            ws.cell(r, col).value = 0
            ws.cell(r, col + 1).value = 0
            ws.cell(r, col + 2).value = f"=IF(OR({L(col)}{r}>0, {L(col+1)}{r}>0), 1, 0)"
    new.append(ws)

for ws in old_weeks + [master]:
    wb.remove(ws)
for n, ws in enumerate(new, 1):
    ws.title = f"Week_{n}"

# Total_sum: one row per day of the month (rows 3..33)
ts = wb["Total_sum"]
ts["A1"].value = f"{calendar.month_name[a.month]} {a.year}"
for d in range(1, 32):
    r = d + 2
    if d > ndays:
        for col in range(1, 8):
            ts.cell(r, col).value = None
        continue
    idx = (dt.date(a.year, a.month, d) - monday0).days
    w, c0 = idx // 7 + 1, DAY_COLS[idx % 7]
    cash, card, cust = L(c0), L(c0 + 1), L(c0 + 2)
    s = f"Week_{w}!"
    ts.cell(r, 1).value = str(d)
    for col, ref in zip(range(2, 8), [f"{cash}$19", f"{cust}$14", f"{cash}$14", f"{card}$14", f"{cash}$36", f"{cash}$37"]):
        ts.cell(r, col).value = f"=({s}{ref})"
for r in range(36, 42):                       # comment block
    ts.cell(r, 2).value = None
    ts.cell(r, 7).value = 0

wb._sheets = [ws for ws in wb.worksheets if ws.title != "Total_sum"] + [ts]
wb.active = 0
wb.save(a.out)
print(f"{calendar.month_name[a.month]} {a.year}: {nweeks} weeks, Week_1 starts Mon {monday0:%Y-%m-%d}, "
      f"last week ends {monday0 + dt.timedelta(days=7*nweeks-1):%Y-%m-%d}")
for n in range(1, nweeks + 1):
    s = monday0 + dt.timedelta(days=7 * (n - 1))
    print(f"  Week_{n}: {s:%b-%d} .. {s + dt.timedelta(days=6):%b-%d}")
