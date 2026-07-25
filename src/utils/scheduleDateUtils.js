const SYDNEY_TZ = 'Australia/Sydney';

export function sydneyToday() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: SYDNEY_TZ }));
}

export function sydneyTodayStr() {
  return sydneyToday().toISOString().slice(0, 10);
}

export function toSydneyDate(dateInput) {
  if (!dateInput) return null;
  try {
    const sydneyLocalStr = new Date(dateInput + 'T00:00:00').toLocaleString('en-US', { timeZone: SYDNEY_TZ });
    return new Date(sydneyLocalStr).toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

export function sydneyFormatted(dateStr) {
  try {
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: SYDNEY_TZ });
  } catch {
    return dateStr;
  }
}

export function sydneyLongFormatted(dateStr) {
  try {
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: SYDNEY_TZ });
  } catch {
    return dateStr;
  }
}

export function sydneyISO(d) {
  if (!d) return '';
  return new Date(new Date(d).toLocaleString('en-US', { timeZone: SYDNEY_TZ })).toISOString().slice(0, 10);
}

export function firstOfMonth() {
  const today = sydneyToday();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function tomorrowStr() {
  const t = sydneyToday();
  t.setDate(t.getDate() + 1);
  return t.toISOString().slice(0, 10);
}

export function sevenDaysFromNow() {
  const t = sydneyToday();
  t.setDate(t.getDate() + 6);
  return t.toISOString().slice(0, 10);
}

export function weekStartEnd(offsetWeeks = 0) {
  const t = sydneyToday();
  const day = t.getDay();
  const diff = t.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(t.setDate(diff + offsetWeeks * 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { start: monday.toISOString().slice(0, 10), end: sunday.toISOString().slice(0, 10) };
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
