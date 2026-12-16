// Due-date helpers for bill reminders
// Supports 3 repeat cycles:
//  - monthly: fixed day of month
//  - every28: every N days from a start date (N is user-set, default 28)
//  - first_friday: Nth weekday of every month (e.g. 1st Friday, 2nd Friday, last Sunday)

export type ReminderCycle = 'monthly' | 'every28' | 'first_friday';

export interface ReminderLike {
  dueDay: number;
  cycleType?: ReminderCycle;
  cycleStart?: string;   // ISO date (anchor for every28)
  intervalDays?: number; // every N days (default 28)
  weekOrdinal?: number;  // 1 = first, 2 = second, 3 = third, 4 = fourth, 5 = last
  weekday?: number;      // 0 = Sunday ... 6 = Saturday (default 5 = Friday)
  lastPaidMonth?: string;
  lastPaidDate?: string; // ISO date of last payment
}

export interface DueInfo {
  date: Date;       // due date/time (9:00 AM)
  overdue: boolean; // unpaid and due date fully passed
  isPaid: boolean;  // paid for the current cycle (shows in Paid list)
}

const DAY = 86400000;

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDINAL_NAMES = ['First', 'Second', 'Third', 'Fourth', 'Last'];

const dayIndex = (d: Date) =>
  Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / DAY);

const endOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

export function getIntervalDays(rem: ReminderLike): number {
  const n = Number(rem.intervalDays);
  if (!isFinite(n) || n < 1) return 28;
  return Math.min(365, Math.floor(n));
}

export function getWeekOrdinal(rem: ReminderLike): number {
  const n = Number(rem.weekOrdinal);
  if (!isFinite(n) || n < 1) return 1;
  return Math.min(5, Math.floor(n));
}

export function getWeekday(rem: ReminderLike): number {
  const n = Number(rem.weekday);
  if (!isFinite(n) || n < 0 || !Number.isInteger(n)) return 5; // Friday
  return Math.min(6, n);
}

/** Ordinal weekday of a month. ordinal 1..4 = first..fourth, 5 = last. weekday 0=Sun..6=Sat */
export function nthWeekdayOfMonth(year: number, month: number, ordinal: number, weekday: number): Date {
  const safeWeekday = ((weekday % 7) + 7) % 7;
  const safeOrdinal = ordinal === 5 ? 5 : Math.max(1, Math.min(4, ordinal));
  if (safeOrdinal === 5) {
    // Last occurrence of that weekday in the month
    const lastDay = new Date(year, month + 1, 0).getDate();
    const lastDate = new Date(year, month, lastDay, 9, 0, 0, 0);
    const back = (lastDate.getDay() - safeWeekday + 7) % 7;
    lastDate.setDate(lastDay - back);
    return lastDate;
  }
  const first = new Date(year, month, 1, 9, 0, 0, 0);
  const offset = (safeWeekday - first.getDay() + 7) % 7;
  first.setDate(1 + offset + (safeOrdinal - 1) * 7);
  return first;
}

function everyNDaysAnchor(rem: ReminderLike): Date {
  if (rem.cycleStart) {
    const d = new Date(rem.cycleStart);
    if (!isNaN(d.getTime())) {
      return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9, 0, 0, 0);
    }
  }
  const now = new Date();
  const day = Math.max(1, Math.min(28, rem.dueDay || 1));
  return new Date(now.getFullYear(), now.getMonth(), day, 9, 0, 0, 0);
}

/** Date for `offsetDays` after the anchor date, at 9:00 AM */
function dateFromAnchor(anchor: Date, offsetDays: number): Date {
  return new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + offsetDays, 9, 0, 0, 0);
}

export function getDueInfo(rem: ReminderLike, now: Date = new Date()): DueInfo {
  const cycle: ReminderCycle = rem.cycleType || 'monthly';

  // ── Monthly fixed day (default) ──
  if (cycle === 'monthly') {
    const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const isPaid = rem.lastPaidMonth === currentMonth;
    const day = Math.max(1, Math.min(31, rem.dueDay || 1));
    let year = now.getFullYear();
    let month = now.getMonth();
    if (isPaid) {
      month += 1;
      if (month > 11) { month = 0; year += 1; }
    }
    const target = new Date(year, month, day, 9, 0, 0, 0);
    const overdue = !isPaid && now.getTime() > endOfDay(target).getTime();
    return { date: target, overdue, isPaid };
  }

  // ── Every N days ──
  if (cycle === 'every28') {
    const interval = getIntervalDays(rem);
    const anchor = everyNDaysAnchor(rem);
    const anchorDay = dayIndex(anchor);
    const nowDay = dayIndex(now);

    // Paid for a cycle → next due is N days after the paid occurrence
    if (rem.lastPaidDate) {
      const pd = new Date(rem.lastPaidDate);
      if (!isNaN(pd.getTime())) {
        const pDay = dayIndex(pd);
        let nextDay: number;
        if (pDay < anchorDay) {
          nextDay = anchorDay;
        } else {
          nextDay = anchorDay + (Math.floor((pDay - anchorDay) / interval) + 1) * interval;
        }
        const target = dateFromAnchor(anchor, nextDay - anchorDay);
        const isPaid = target.getTime() > now.getTime();
        const overdue = !isPaid && now.getTime() > endOfDay(target).getTime();
        return { date: target, overdue, isPaid };
      }
    }

    // Never paid
    if (nowDay < anchorDay) {
      return { date: anchor, overdue: false, isPaid: false };
    }
    const elapsed = Math.floor((nowDay - anchorDay) / interval);
    const target = dateFromAnchor(anchor, elapsed * interval);
    const overdue = now.getTime() > endOfDay(target).getTime();
    return { date: target, overdue, isPaid: false };
  }

  // ── Nth weekday of every month (e.g. 1st Friday, 2nd Friday, last Sunday) ──
  const ordinal = getWeekOrdinal(rem);
  const weekday = getWeekday(rem);
  let paidFlag = false;
  let year = now.getFullYear();
  let month = now.getMonth();

  if (rem.lastPaidDate) {
    const pd = new Date(rem.lastPaidDate);
    if (!isNaN(pd.getTime())) {
      paidFlag = true;
      const due = nthWeekdayOfMonth(pd.getFullYear(), pd.getMonth(), ordinal, weekday);
      if (dayIndex(pd) >= dayIndex(due)) {
        // Paid for that month's occurrence → next month
        year = pd.getFullYear();
        month = pd.getMonth() + 1;
        if (month > 11) { month = 0; year += 1; }
      } else {
        year = pd.getFullYear();
        month = pd.getMonth();
      }
    }
  }

  const target = nthWeekdayOfMonth(year, month, ordinal, weekday);
  const isPaid = paidFlag && target.getTime() > now.getTime();
  const overdue = !isPaid && now.getTime() > endOfDay(target).getTime();
  return { date: target, overdue, isPaid };
}

/** Next `count` due dates for notification scheduling (monthly returns []) */
export function getUpcomingCycleDates(rem: ReminderLike, count = 24, now: Date = new Date()): Date[] {
  const cycle: ReminderCycle = rem.cycleType || 'monthly';
  const dates: Date[] = [];

  if (cycle === 'every28') {
    const interval = getIntervalDays(rem);
    const anchor = everyNDaysAnchor(rem);
    const anchorDay = dayIndex(anchor);
    const nowDay = dayIndex(now);
    let k = Math.max(0, Math.floor((nowDay - anchorDay) / interval));
    while (dates.length < count) {
      const d = dateFromAnchor(anchor, k * interval);
      if (d.getTime() > now.getTime()) dates.push(d);
      k += 1;
    }
    return dates;
  }

  if (cycle === 'first_friday') {
    const ordinal = getWeekOrdinal(rem);
    const weekday = getWeekday(rem);
    let y = now.getFullYear();
    let m = now.getMonth();
    while (dates.length < count) {
      const d = nthWeekdayOfMonth(y, m, ordinal, weekday);
      if (d.getTime() > now.getTime()) dates.push(d);
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
    return dates;
  }

  return dates;
}

/** All due dates that fall in a given month (month is 0-indexed) */
export function getDueDatesInMonth(rem: ReminderLike, year: number, month: number): Date[] {
  const cycle: ReminderCycle = rem.cycleType || 'monthly';
  const start = new Date(year, month, 1, 0, 0, 0, 0);
  const end = new Date(year, month + 1, 0, 23, 59, 59, 999);

  if (cycle === 'monthly') {
    const lastDay = new Date(year, month + 1, 0).getDate();
    const day = Math.max(1, Math.min(lastDay, rem.dueDay || 1));
    return [new Date(year, month, day, 9, 0, 0, 0)];
  }

  if (cycle === 'every28') {
    const interval = getIntervalDays(rem);
    const anchor = everyNDaysAnchor(rem);
    const anchorDay = dayIndex(anchor);
    const fromDay = dayIndex(start) - 1;
    const toDay = dayIndex(end) + 1;
    const result: Date[] = [];
    let k = Math.max(0, Math.floor((fromDay - anchorDay) / interval));
    while (anchorDay + k * interval <= toDay) {
      const d = dateFromAnchor(anchor, k * interval);
      if (d.getTime() >= start.getTime() && d.getTime() <= end.getTime()) result.push(d);
      k += 1;
    }
    return result;
  }

  return [nthWeekdayOfMonth(year, month, getWeekOrdinal(rem), getWeekday(rem))];
}

/** Short text for cards and details */
export function getCycleLabel(rem: ReminderLike): string {
  const cycle: ReminderCycle = rem.cycleType || 'monthly';
  if (cycle === 'every28') return `Every ${getIntervalDays(rem)} days`;
  if (cycle === 'first_friday') {
    const ordinal = ORDINAL_NAMES[getWeekOrdinal(rem) - 1] || 'First';
    return `${ordinal} ${WEEKDAY_NAMES[getWeekday(rem)]} every month`;
  }
  return `${rem.dueDay}th every month`;
}
