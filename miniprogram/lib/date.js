const DAY = 86400000;
const pad = value => String(value).padStart(2, '0');
function parts(value) {
  const d = new Date((value === undefined ? Date.now() : Number(value)) + 8 * 3600000);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), weekday: d.getUTCDay() };
}
function dateKey(value) { const p = parts(value); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; }
function timeKey(value) { const p = parts(value); return `${pad(p.hour)}:${pad(p.minute)}`; }
function timestamp(date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return NaN;
  const a = date.split('-').map(Number), b = time.split(':').map(Number);
  if (a[0] < 2020 || a[0] > 2100 || b[0] > 23 || b[1] > 59) return NaN;
  const n = Date.UTC(a[0], a[1] - 1, a[2], b[0] - 8, b[1]);
  return dateKey(n) === date && timeKey(n) === time ? n : NaN;
}
function shiftDate(date, days) { return dateKey(timestamp(date, '12:00') + days * DAY); }
function displayDate(date) { const a = date.split('-'); return `${Number(a[1])}月${Number(a[2])}日`; }
function weekday(date) { return '日一二三四五六'[parts(timestamp(date, '12:00')).weekday]; }
function week(value) {
  const date = dateKey(value), p = parts(value);
  const start = shiftDate(date, -(p.weekday || 7) + 1);
  return Array.from({ length: 7 }, (_, i) => {
    const key = shiftDate(start, i);
    return { key, label: '一二三四五六日'[i], day: Number(key.slice(-2)), today: key === date };
  });
}
module.exports = { DAY, pad, parts, dateKey, timeKey, timestamp, shiftDate, displayDate, weekday, week };
