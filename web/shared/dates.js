// Dates as YYYY-MM-DD, always India time. Works in the browser and in Node.

const DAY = 86400000;
const utc = (iso) => Date.parse(`${iso}T00:00:00Z`);

export const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
/** Minutes past midnight in India, for comparing with a "19:30" time. */
export const minutesNow = (now = new Date()) => {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(now).split(':').map(Number);
  return (h % 24) * 60 + m;
};
export const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const addDays = (iso, n) => new Date(utc(iso) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / DAY);
/** 0 = Sunday. */
export const weekday = (iso) => new Date(utc(iso)).getUTCDay();
export const range = (from, n) => Array.from({ length: n }, (_, i) => addDays(from, i));
export const monthStart = (iso) => `${iso.slice(0, 7)}-01`;
export const addMonths = (iso, n) => {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 10);
};

const fmt = (iso, opt) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opt }).format(new Date(utc(iso)));
export const dayMonth = (iso) => fmt(iso, { day: 'numeric', month: 'short' });
export const dayMonthLong = (iso) => fmt(iso, { day: 'numeric', month: 'long' });
export const weekdayName = (iso, length = 'short') => fmt(iso, { weekday: length });
export const monthYear = (iso) => fmt(iso, { month: 'long', year: 'numeric' });
export const monthName = (iso) => fmt(iso, { month: 'long' });

/** Working days are Monday to Saturday, as on the site. */
export function addWorkingDays(iso, n) {
  let d = iso;
  const step = n < 0 ? -1 : 1;
  for (let left = Math.abs(n); left > 0; ) {
    d = addDays(d, step);
    if (weekday(d) !== 0) left--;
  }
  return d;
}

/** The last day to order something so that it arrives the day before `date`, even at the slow end. */
export function orderBy(date, days, madeToOrder = false) {
  const slow = (madeToOrder ? days.madeToOrder[1] : days.dispatch[1]) + days.delivery[1];
  return addWorkingDays(addDays(date, -1), -slow);
}

/** When something ordered on `date` should arrive: [earliest, latest]. */
export function arrives(date, days, madeToOrder = false) {
  const d = madeToOrder ? days.madeToOrder : days.dispatch;
  return [addWorkingDays(date, d[0] + days.delivery[0]), addWorkingDays(date, d[1] + days.delivery[1])];
}

/** The next gifting day within `within` days of `date`. */
export const nextDay = (days, date, within = 45) => days.find((d) => d.date >= date && daysBetween(date, d.date) <= within) ?? null;
