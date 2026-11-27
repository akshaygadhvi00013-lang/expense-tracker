import { describe, expect, it } from 'vitest';
import {
  Expense,
  addDays,
  addMonths,
  dailyTotalsForMonth,
  daysInMonth,
  expensesForDate,
  expensesForMonth,
  formatAmount,
  isValidDateString,
  isValidTimeString,
  monthSummary,
  normalizeStored,
  parseAmountToCents,
  toCSV,
  toLocalDate,
  toLocalTime,
  uid,
} from '../src/lib';

function expense(id: string, date: string, time: string, amountCents: number, note = ''): Expense {
  return { id, date, time, amountCents, note, createdAt: `${date}T${time}:00.000Z`, updatedAt: `${date}T${time}:00.000Z` };
}

describe('amount parsing and formatting', () => {
  it('accepts quick-entry formats', () => {
    expect(parseAmountToCents('12.5')).toBe(1250);
    expect(parseAmountToCents('12.50')).toBe(1250);
    expect(parseAmountToCents('₹ 99')).toBe(9900);
    expect(parseAmountToCents('1,234.56')).toBe(123456);
    expect(parseAmountToCents('1.234,56')).toBe(123456);
    expect(parseAmountToCents('12,5')).toBe(1250);
    expect(parseAmountToCents('1,234')).toBe(123400);
  });

  it('rounds extra decimals and rejects invalid input', () => {
    expect(parseAmountToCents('1.005')).toBe(101);
    expect(parseAmountToCents('0')).toBeNull();
    expect(parseAmountToCents('-4')).toBeNull();
    expect(parseAmountToCents('abc')).toBeNull();
    expect(parseAmountToCents('')).toBeNull();
    expect(parseAmountToCents('1.2.3')).toBeNull();
  });

  it('formats with a currency symbol and fixed decimals', () => {
    expect(formatAmount(123456, '₹')).toBe('₹1,234.56');
    expect(formatAmount(5)).toBe('0.05');
  });
});

describe('local date helpers', () => {
  it('captures local date and time', () => {
    const now = new Date(2026, 10, 27, 9, 5);
    expect(toLocalDate(now)).toBe('2026-11-27');
    expect(toLocalTime(now)).toBe('09:05');
  });

  it('validates dates and times strictly', () => {
    expect(isValidDateString('2024-02-29')).toBe(true);
    expect(isValidDateString('2023-02-29')).toBe(false);
    expect(isValidDateString('2026-13-01')).toBe(false);
    expect(isValidTimeString('23:59')).toBe(true);
    expect(isValidTimeString('24:00')).toBe(false);
    expect(isValidTimeString('9:05')).toBe(false);
  });

  it('navigates days and months', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(daysInMonth('2024-02')).toBe(29);
    expect(daysInMonth('2026-02')).toBe(28);
  });
});

describe('storage normalization', () => {
  it('repairs malformed data and sorts entries newest first', () => {
    const now = new Date(2026, 10, 27, 12, 0);
    const result = normalizeStored({
      currency: '$',
      expenses: [
        { id: 'old', amount: 5, date: '2026-11-26', time: '08:00', note: 'Tea' },
        { id: 'bad', amount: 0, date: '2026-11-26', time: '08:00' },
        { amount: 7.5, date: 'nope', time: 'bad', note: 'Taxi' },
        'junk',
      ],
    }, now);

    expect(result.currency).toBe('$');
    expect(result.expenses).toHaveLength(2);
    expect(result.expenses[0].date).toBe('2026-11-27');
    expect(result.expenses[0].time).toBe('12:00');
    expect(result.expenses[0].amountCents).toBe(750);
    expect(result.expenses[1].id).toBe('old');
  });

  it('generates unique ids', () => {
    expect(uid()).not.toBe(uid());
  });
});

describe('aggregations and export', () => {
  const expenses = [
    expense('a', '2026-11-01', '09:00', 1000, 'Coffee, milk'),
    expense('b', '2026-11-01', '18:30', 2500, 'Dinner "out"'),
    expense('c', '2026-11-03', '08:10', 500),
    expense('d', '2026-12-01', '08:10', 999),
  ];

  it('filters and sorts by date and time', () => {
    expect(expensesForDate(expenses, '2026-11-01').map((item) => item.id)).toEqual(['b', 'a']);
    expect(expensesForMonth(expenses, '2026-11')).toHaveLength(3);
  });

  it('summarizes the month', () => {
    const summary = monthSummary(expenses, '2026-11');
    expect(summary.totalCents).toBe(4000);
    expect(summary.count).toBe(3);
    expect(summary.activeDays).toBe(2);
    expect(summary.avgPerActiveDay).toBe(2000);
    expect(summary.avgPerEntry).toBe(1333);
    expect(summary.topDayCents).toBe(3500);
  });

  it('returns one daily total per day of the month', () => {
    const totals = dailyTotalsForMonth(expenses, '2026-11');
    expect(totals).toHaveLength(30);
    expect(totals[0]).toEqual({ date: '2026-11-01', cents: 3500 });
    expect(totals[2]).toEqual({ date: '2026-11-03', cents: 500 });
  });

  it('escapes CSV cells and exports decimals', () => {
    const csv = toCSV({ version: 1, currency: '$', expenses });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Coffee, milk"');
    expect(csv).toContain('"Dinner ""out"""');
    expect(csv).toContain('10.00,$');
  });
});
