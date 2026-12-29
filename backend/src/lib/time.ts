// เวลาแบบ 'HH:mm' ↔ นาที; ร้านเปิดเลยเที่ยงคืนได้ จึงรองรับเวลาออก < เวลาเข้า

export const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export const fromMinutes = (mins: number): string => {
  const m = ((Math.round(mins) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export const addHours = (hhmm: string, hours: number): string => fromMinutes(toMinutes(hhmm) + hours * 60);

/** ช่วงเวลาในหน่วยนาทีนับจากเที่ยงคืนของวันทำการ (ออกหลังเที่ยงคืน = เกิน 1440) */
export const span = (timeIn: string, timeOut: string): [number, number] => {
  const a = toMinutes(timeIn);
  let b = toMinutes(timeOut);
  if (b <= a) b += 1440;
  return [a, b];
};

export const overlaps = (x: [number, number], y: [number, number]) => x[0] < y[1] && y[0] < x[1];

/** วันที่ปัจจุบันในเขตเวลาร้าน (Asia/Bangkok) แบบ 'YYYY-MM-DD' */
export const todayInShop = (now = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(now);

export const nowInShop = (now = new Date()): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }).format(now);

export const monthRange = (year: number, month: number): [string, string] => {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, '0');
  return [`${year}-${mm}-01`, `${year}-${mm}-${String(last).padStart(2, '0')}`];
};
