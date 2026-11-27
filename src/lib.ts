/** Pure data helpers. No DOM access so these can be unit-tested directly. */

export interface Expense {
  id: string;
  amountCents: number;
  note: string;
  date: string; // YYYY-MM-DD in the user's local timezone
  time: string; // HH:mm in the user's local timezone
  createdAt: string; // ISO timestamp, captured by the app
  updatedAt: string; // ISO timestamp
}

export interface AppData {
  version: 1;
  currency: string;
  expenses: Expense[];
}

const CENT_LIMIT = 100_000_000_000; // 1 billion major units

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function toLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toLocalTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return probe.getUTCFullYear() === year && probe.getUTCMonth() === month - 1 && probe.getUTCDate() === day;
}

export function isValidTimeString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;
  return true;
}

export function isMonthKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return false;
  return true;
}

/** Turn free-form numeric input (e.g. "1,234.50", "12,5", "₹ 99") into integer cents. */
export function parseAmountToCents(raw: string): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/[\s\u00a0₹$€£¥]/g, '');
  if (!/^\d[\d.,]*$/.test(trimmed)) return null;

  const lastComma = trimmed.lastIndexOf(',');
  const lastDot = trimmed.lastIndexOf('.');
  const commas = lastComma >= 0 ? trimmed.split(',').length - 1 : 0;
  const dots = lastDot >= 0 ? trimmed.split('.').length - 1 : 0;

  const isGrouped = (text: string, separator: string): boolean => {
    const parts = text.split(separator);
    return parts.length > 1
      && parts[0].length > 0 && parts[0].length <= 3
      && parts.slice(1).every((part) => /^\d{3}$/.test(part));
  };

  let cleaned = trimmed;
  if (commas > 0 && dots > 0) {
    const decimalSeparator = lastComma > lastDot ? ',' : '.';
    const groupingSeparator = decimalSeparator === ',' ? '.' : ',';
    const decimalParts = trimmed.split(decimalSeparator);
    if (decimalParts.length !== 2) return null;
    const [integerPart, fractionPart = ''] = decimalParts;
    if (!fractionPart || !isGrouped(integerPart, groupingSeparator)) return null;
    cleaned = `${integerPart.split(groupingSeparator).join('')}.${fractionPart}`;
  } else if (commas > 0) {
    // "1,234" means one thousand; "12,5" means twelve point five.
    if (commas > 1) {
      if (!isGrouped(trimmed, ',')) return null;
      cleaned = trimmed.split(',').join('');
    } else if (trimmed.split(',')[1].length === 3) {
      cleaned = trimmed.split(',').join('');
    } else {
      cleaned = trimmed.replace(',', '.');
    }
  } else if (dots > 1) {
    if (!isGrouped(trimmed, '.')) return null;
    cleaned = trimmed.split('.').join('');
  }

  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const [whole, fraction = ''] = cleaned.split('.');
  let cents = Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
  if (fraction.length > 2 && Number(fraction[2]) >= 5) cents += 1;
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > CENT_LIMIT) return null;
  return cents;
}

const numberFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatAmount(cents: number, currency = ''): string {
  return `${currency}${numberFormatter.format(cents / 100)}`;
}

export function amountForInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** Defensively rebuild app data from localStorage or an imported file. */
export function normalizeStored(raw: unknown, now: Date = new Date()): AppData {
  const object = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const source = Array.isArray(raw)
    ? raw
    : Array.isArray(object.expenses) ? object.expenses : [];
  const fallbackDate = toLocalDate(now);
  const fallbackTime = toLocalTime(now);
  const expenses: Expense[] = [];

  for (const item of source) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    let cents: number | null = null;
    if (typeof row.amountCents === 'number' && Number.isSafeInteger(row.amountCents)) {
      cents = row.amountCents;
    } else if (typeof row.amount === 'number' && Number.isFinite(row.amount)) {
      cents = Math.round(row.amount * 100);
    } else if (typeof row.amount === 'string') {
      cents = parseAmountToCents(row.amount);
    }
    if (cents === null || cents <= 0 || cents > CENT_LIMIT) continue;

    const createdAt = typeof row.createdAt === 'string' ? row.createdAt : now.toISOString();
    expenses.push({
      id: typeof row.id === 'string' && row.id ? row.id : uid(),
      amountCents: cents,
      note: typeof row.note === 'string' ? row.note.trim().slice(0, 280) : '',
      date: isValidDateString(row.date) ? row.date : fallbackDate,
      time: isValidTimeString(row.time) ? row.time : fallbackTime,
      createdAt,
      updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : createdAt,
    });
  }

  const currency = typeof object.currency === 'string' ? object.currency.slice(0, 4) : '';
  return { version: 1, currency, expenses: sortExpenses(expenses) };
}

export function sortExpenses(expenses: Expense[]): Expense[] {
  return [...expenses].sort((a, b) => {
    const byDate = b.date.localeCompare(a.date);
    if (byDate !== 0) return byDate;
    const byTime = b.time.localeCompare(a.time);
    if (byTime !== 0) return byTime;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function addDays(dateString: string, delta: number): string {
  const [year, month, day] = dateString.split('-').map(Number);
  const date = new Date(year, month - 1, day + delta, 12);
  return toLocalDate(date);
}

export function addMonths(monthKey: string, delta: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1 + delta, 1, 12);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

export function daysInMonth(monthKey: string): number {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month, 0).getDate();
}

export function expensesForDate(expenses: Expense[], date: string): Expense[] {
  return sortExpenses(expenses.filter((expense) => expense.date === date));
}

export function expensesForMonth(expenses: Expense[], monthKey: string): Expense[] {
  return sortExpenses(expenses.filter((expense) => expense.date.startsWith(`${monthKey}-`)));
}

export function sumCents(expenses: Expense[]): number {
  return expenses.reduce((total, expense) => total + expense.amountCents, 0);
}

export function dailyTotalsForMonth(expenses: Expense[], monthKey: string): Array<{ date: string; cents: number }> {
  const totals = new Map<string, number>();
  for (const expense of expenses) {
    if (!expense.date.startsWith(`${monthKey}-`)) continue;
    totals.set(expense.date, (totals.get(expense.date) ?? 0) + expense.amountCents);
  }
  return Array.from({ length: daysInMonth(monthKey) }, (_, index) => {
    const date = `${monthKey}-${pad2(index + 1)}`;
    return { date, cents: totals.get(date) ?? 0 };
  });
}

export interface MonthSummary {
  totalCents: number;
  count: number;
  activeDays: number;
  avgPerActiveDay: number;
  avgPerEntry: number;
  topDayCents: number;
}

export function monthSummary(expenses: Expense[], monthKey: string): MonthSummary {
  const inMonth = expensesForMonth(expenses, monthKey);
  const totals = dailyTotalsForMonth(inMonth, monthKey);
  const activeDays = totals.filter((day) => day.cents > 0).length;
  const totalCents = sumCents(inMonth);
  return {
    totalCents,
    count: inMonth.length,
    activeDays,
    avgPerActiveDay: activeDays ? Math.round(totalCents / activeDays) : 0,
    avgPerEntry: inMonth.length ? Math.round(totalCents / inMonth.length) : 0,
    topDayCents: totals.reduce((max, day) => Math.max(max, day.cents), 0),
  };
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCSV(data: AppData): string {
  const header = ['id', 'date', 'time', 'amount', 'currency', 'note', 'createdAt', 'updatedAt'];
  const rows = sortExpenses(data.expenses).map((expense) => [
    expense.id,
    expense.date,
    expense.time,
    amountForInput(expense.amountCents),
    data.currency,
    expense.note,
    expense.createdAt,
    expense.updatedAt,
  ]);
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

export function displayDate(dateString: string): string {
  const [year, month, day] = dateString.split('-').map(Number);
  return new Date(year, month - 1, day, 12).toLocaleDateString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}
