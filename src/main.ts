import './styles.css';
import {
  Expense,
  addDays,
  addMonths,
  amountForInput,
  dailyTotalsForMonth,
  displayDate,
  expensesForDate,
  expensesForMonth,
  formatAmount,
  isValidDateString,
  isValidTimeString,
  isMonthKey,
  monthSummary,
  normalizeStored,
  parseAmountToCents,
  sortExpenses,
  sumCents,
  toCSV,
  toLocalDate,
  toLocalTime,
  uid,
} from './lib';
import { STORAGE_KEY, loadData, saveData } from './storage';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const quickForm = el<HTMLFormElement>('quickForm');
const amountInput = el<HTMLInputElement>('amountInput');
const noteInput = el<HTMLInputElement>('noteInput');
const amountError = el<HTMLElement>('amountError');
const amountPrefix = el<HTMLElement>('amountPrefix');
const timeSummary = el<HTMLElement>('timeSummary');
const editTimeToggle = el<HTMLInputElement>('editTimeToggle');
const dateTimeFields = el<HTMLElement>('dateTimeFields');
const dateInput = el<HTMLInputElement>('dateInput');
const timeInput = el<HTMLInputElement>('timeInput');

const tabToday = el<HTMLButtonElement>('tabToday');
const tabMonth = el<HTMLButtonElement>('tabMonth');
const panelToday = el<HTMLElement>('panelToday');
const panelMonth = el<HTMLElement>('panelMonth');

const dayPicker = el<HTMLInputElement>('dayPicker');
const dayTotal = el<HTMLElement>('dayTotal');
const dayCount = el<HTMLElement>('dayCount');
const dayEntries = el<HTMLElement>('dayEntries');

const monthPicker = el<HTMLInputElement>('monthPicker');
const monthTotal = el<HTMLElement>('monthTotal');
const monthCount = el<HTMLElement>('monthCount');
const monthDays = el<HTMLElement>('monthDays');
const avgPerDay = el<HTMLElement>('avgPerDay');
const avgPerEntry = el<HTMLElement>('avgPerEntry');
const topDay = el<HTMLElement>('topDay');
const monthChart = el<HTMLElement>('monthChart');
const monthEntries = el<HTMLElement>('monthEntries');

const exportBtn = el<HTMLButtonElement>('exportBtn');
const exportMenu = el<HTMLElement>('exportMenu');
const importInput = el<HTMLInputElement>('importInput');
const settingsBtn = el<HTMLButtonElement>('settingsBtn');
const settingsDialog = el<HTMLDialogElement>('settingsDialog');
const currencySelect = el<HTMLSelectElement>('currencySelect');

const editDialog = el<HTMLDialogElement>('editDialog');
const editForm = el<HTMLFormElement>('editForm');
const editId = el<HTMLInputElement>('editId');
const editAmount = el<HTMLInputElement>('editAmount');
const editAmountError = el<HTMLElement>('editAmountError');
const editNote = el<HTMLInputElement>('editNote');
const editDate = el<HTMLInputElement>('editDate');
const editTime = el<HTMLInputElement>('editTime');

const toast = el<HTMLElement>('toast');
const toastMsg = el<HTMLElement>('toastMsg');
const toastAction = el<HTMLButtonElement>('toastAction');

let data = loadData();
let view: 'today' | 'month' = 'today';
let selectedDate = toLocalDate(new Date());
let selectedMonth = selectedDate.slice(0, 7);
let toastTimer: number | undefined;
let toastCallback: (() => void) | null = null;

function persist(): boolean {
  const saved = saveData(data);
  if (!saved) {
    showToast('Could not save on this device — please export a backup');
  }
  return saved;
}

function showToast(message: string, actionLabel?: string, action?: () => void): void {
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastMsg.textContent = message;
  toastCallback = action ?? null;
  if (actionLabel && action) {
    toastAction.textContent = actionLabel;
    toastAction.hidden = false;
  } else {
    toastAction.hidden = true;
  }
  toast.hidden = false;
  toast.classList.remove('toast-pop');
  void toast.offsetWidth;
  toast.classList.add('toast-pop');
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
    toastCallback = null;
  }, 6000);
}

toastAction.addEventListener('click', () => {
  const callback = toastCallback;
  toast.hidden = true;
  toastCallback = null;
  callback?.();
});

function applyCurrency(): void {
  amountPrefix.textContent = data.currency;
  document.querySelectorAll<HTMLElement>('.edit-currency').forEach((node) => {
    node.textContent = data.currency;
  });
  currencySelect.value = data.currency;
}

function createEntryNodes(expenses: Expense[]): HTMLElement[] {
  return expenses.map((expense) => {
    const row = document.createElement('div');
    row.className = 'entry';

    const main = document.createElement('div');
    main.className = 'entry-main';
    const amount = document.createElement('div');
    amount.className = 'entry-amount';
    amount.textContent = formatAmount(expense.amountCents, data.currency);
    const note = document.createElement('div');
    note.className = 'entry-note';
    note.textContent = expense.note || 'No note';
    main.append(amount, note);

    const meta = document.createElement('time');
    meta.className = 'entry-meta';
    meta.dateTime = `${expense.date}T${expense.time}`;
    meta.textContent = `${expense.date} · ${expense.time}`;

    const actions = document.createElement('div');
    actions.className = 'entry-actions';
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'row-btn';
    editButton.dataset.action = 'edit';
    editButton.dataset.id = expense.id;
    editButton.title = 'Edit entry';
    editButton.setAttribute('aria-label', 'Edit entry');
    editButton.textContent = '✎';
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'row-btn danger';
    deleteButton.dataset.action = 'delete';
    deleteButton.dataset.id = expense.id;
    deleteButton.title = 'Delete entry';
    deleteButton.setAttribute('aria-label', 'Delete entry');
    deleteButton.textContent = '×';
    actions.append(editButton, deleteButton);

    row.append(main, meta, actions);
    return row;
  });
}

function renderEntries(container: HTMLElement, expenses: Expense[], groupByDate: boolean): void {
  container.replaceChildren();
  if (!expenses.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No expenses here yet — add one above.';
    container.append(empty);
    return;
  }

  if (!groupByDate) {
    container.append(...createEntryNodes(expenses));
    return;
  }

  const groups = new Map<string, Expense[]>();
  for (const expense of expenses) {
    const list = groups.get(expense.date) ?? [];
    list.push(expense);
    groups.set(expense.date, list);
  }

  for (const [date, list] of groups) {
    const group = document.createElement('section');
    group.className = 'day-group';
    const head = document.createElement('div');
    head.className = 'day-group-head';
    const label = document.createElement('strong');
    label.textContent = displayDate(date);
    const subtotal = document.createElement('span');
    subtotal.textContent = formatAmount(sumCents(list), data.currency);
    head.append(label, subtotal);
    group.append(head, ...createEntryNodes(list));
    container.append(group);
  }
}

function renderDay(): void {
  dayPicker.value = selectedDate;
  const expenses = expensesForDate(data.expenses, selectedDate);
  dayTotal.textContent = formatAmount(sumCents(expenses), data.currency);
  dayCount.textContent = String(expenses.length);
  renderEntries(dayEntries, expenses, false);
}

function renderMonth(): void {
  if (!isMonthKey(selectedMonth)) selectedMonth = selectedDate.slice(0, 7);
  monthPicker.value = selectedMonth;
  const summary = monthSummary(data.expenses, selectedMonth);
  monthTotal.textContent = formatAmount(summary.totalCents, data.currency);
  monthCount.textContent = String(summary.count);
  monthDays.textContent = String(summary.activeDays);
  avgPerDay.textContent = formatAmount(summary.avgPerActiveDay, data.currency);
  avgPerEntry.textContent = formatAmount(summary.avgPerEntry, data.currency);
  topDay.textContent = formatAmount(summary.topDayCents, data.currency);

  monthChart.replaceChildren();
  const days = dailyTotalsForMonth(data.expenses, selectedMonth);
  const max = days.reduce((highest, day) => Math.max(highest, day.cents), 0);
  days.forEach((day, index) => {
    const dayNumber = index + 1;
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'bar-cell';
    cell.dataset.date = day.date;
    cell.title = `${displayDate(day.date)}: ${formatAmount(day.cents, data.currency)}`;
    cell.setAttribute('aria-label', cell.title);

    const track = document.createElement('span');
    track.className = 'bar-track';
    const bar = document.createElement('span');
    bar.className = 'bar';
    bar.style.height = day.cents && max ? `${Math.max(8, Math.round((day.cents / max) * 100))}%` : '0%';
    track.append(bar);

    const label = document.createElement('span');
    label.className = 'bar-label';
    label.textContent = dayNumber === 1 || dayNumber % 5 === 0 ? String(dayNumber) : '';
    cell.append(track, label);
    monthChart.append(cell);
  });

  renderEntries(monthEntries, expensesForMonth(data.expenses, selectedMonth), true);
}

function renderAll(): void {
  applyCurrency();
  renderDay();
  renderMonth();
}

function setView(next: 'today' | 'month'): void {
  view = next;
  const today = view === 'today';
  tabToday.classList.toggle('active', today);
  tabMonth.classList.toggle('active', !today);
  tabToday.setAttribute('aria-selected', String(today));
  tabMonth.setAttribute('aria-selected', String(!today));
  panelToday.hidden = !today;
  panelMonth.hidden = today;
  const url = new URL(window.location.href);
  url.searchParams.set('view', view);
  window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
}

function refreshTimeInputs(): void {
  const now = new Date();
  dateInput.value = toLocalDate(now);
  timeInput.value = toLocalTime(now);
}

function resetQuickForm(): void {
  quickForm.reset();
  amountError.textContent = '';
  editTimeToggle.checked = false;
  dateTimeFields.hidden = true;
  timeSummary.textContent = 'Date & time are captured when you save';
  refreshTimeInputs();
}

quickForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const amountCents = parseAmountToCents(amountInput.value);
  if (amountCents === null) {
    amountError.textContent = 'Enter an amount greater than zero (up to 2 decimals).';
    amountInput.focus();
    amountInput.select();
    return;
  }
  amountError.textContent = '';

  const now = new Date();
  let date = toLocalDate(now);
  let time = toLocalTime(now);
  if (editTimeToggle.checked) {
    if (!isValidDateString(dateInput.value) || !isValidTimeString(timeInput.value)) {
      timeSummary.textContent = 'Choose a valid date and time';
      return;
    }
    date = dateInput.value;
    time = timeInput.value;
  }

  const expense: Expense = {
    id: uid(),
    amountCents,
    note: noteInput.value.trim().slice(0, 280),
    date,
    time,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  data.expenses = sortExpenses([...data.expenses, expense]);
  const saved = persist();

  selectedDate = date;
  selectedMonth = date.slice(0, 7);
  resetQuickForm();
  renderAll();
  showToast(
    `Saved ${formatAmount(amountCents, data.currency)}${saved ? '' : ' · not stored on this device'}`,
    'Undo',
    () => {
      data.expenses = data.expenses.filter((item) => item.id !== expense.id);
      persist();
      renderAll();
      showToast('Entry removed');
    },
  );
  amountInput.focus();
});

editTimeToggle.addEventListener('change', () => {
  if (editTimeToggle.checked) {
    if (!dateInput.value) refreshTimeInputs();
    dateTimeFields.hidden = false;
    timeSummary.textContent = 'Using your chosen date & time';
    dateInput.focus();
  } else {
    dateTimeFields.hidden = true;
    timeSummary.textContent = 'Date & time are captured when you save';
    amountInput.focus();
  }
});

function handleEntryAction(event: MouseEvent): void {
  const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
  if (!button) return;
  const id = button.dataset.id;
  if (!id) return;
  if (button.dataset.action === 'edit') {
    openEditDialog(id);
  } else if (button.dataset.action === 'delete') {
    const index = data.expenses.findIndex((expense) => expense.id === id);
    if (index < 0) return;
    const [expense] = data.expenses.splice(index, 1);
    persist();
    renderAll();
    showToast('Entry deleted', 'Undo', () => {
      data.expenses.splice(Math.min(index, data.expenses.length), 0, expense);
      data.expenses = sortExpenses(data.expenses);
      persist();
      renderAll();
      showToast('Entry restored');
    });
  }
}

dayEntries.addEventListener('click', handleEntryAction);
monthEntries.addEventListener('click', handleEntryAction);

function openEditDialog(id: string): void {
  const expense = data.expenses.find((item) => item.id === id);
  if (!expense) return;
  editId.value = expense.id;
  editAmount.value = amountForInput(expense.amountCents);
  editNote.value = expense.note;
  editDate.value = expense.date;
  editTime.value = expense.time;
  editAmountError.textContent = '';
  editDialog.showModal();
  editAmount.focus();
  editAmount.select();
}

el<HTMLButtonElement>('editCancel').addEventListener('click', () => editDialog.close());

editForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const amountCents = parseAmountToCents(editAmount.value);
  if (amountCents === null) {
    editAmountError.textContent = 'Enter an amount greater than zero.';
    editAmount.focus();
    return;
  }
  if (!isValidDateString(editDate.value) || !isValidTimeString(editTime.value)) {
    editAmountError.textContent = 'Choose a valid date and time.';
    return;
  }
  const expense = data.expenses.find((item) => item.id === editId.value);
  if (!expense) {
    editDialog.close();
    return;
  }
  expense.amountCents = amountCents;
  expense.note = editNote.value.trim().slice(0, 280);
  expense.date = editDate.value;
  expense.time = editTime.value;
  expense.updatedAt = new Date().toISOString();
  data.expenses = sortExpenses(data.expenses);
  persist();
  selectedDate = expense.date;
  selectedMonth = expense.date.slice(0, 7);
  renderAll();
  editDialog.close();
  showToast('Entry updated');
});

tabToday.addEventListener('click', () => setView('today'));
tabMonth.addEventListener('click', () => setView('month'));

el<HTMLButtonElement>('prevDay').addEventListener('click', () => {
  selectedDate = addDays(selectedDate, -1);
  renderDay();
});
el<HTMLButtonElement>('nextDay').addEventListener('click', () => {
  selectedDate = addDays(selectedDate, 1);
  renderDay();
});
el<HTMLButtonElement>('todayBtn').addEventListener('click', () => {
  selectedDate = toLocalDate(new Date());
  renderDay();
});
dayPicker.addEventListener('change', () => {
  if (isValidDateString(dayPicker.value)) {
    selectedDate = dayPicker.value;
  }
  renderDay();
});

el<HTMLButtonElement>('prevMonth').addEventListener('click', () => {
  selectedMonth = addMonths(selectedMonth, -1);
  renderMonth();
});
el<HTMLButtonElement>('nextMonth').addEventListener('click', () => {
  selectedMonth = addMonths(selectedMonth, 1);
  renderMonth();
});
el<HTMLButtonElement>('thisMonthBtn').addEventListener('click', () => {
  selectedMonth = toLocalDate(new Date()).slice(0, 7);
  renderMonth();
});
monthPicker.addEventListener('change', () => {
  if (isMonthKey(monthPicker.value)) selectedMonth = monthPicker.value;
  renderMonth();
});
monthChart.addEventListener('click', (event) => {
  const cell = (event.target as Element).closest<HTMLButtonElement>('button[data-date]');
  if (!cell || !isValidDateString(cell.dataset.date)) return;
  selectedDate = cell.dataset.date;
  setView('today');
  renderDay();
});

function closeMenu(): void {
  exportMenu.hidden = true;
  exportBtn.setAttribute('aria-expanded', 'false');
}

exportBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  const open = exportMenu.hidden;
  exportMenu.hidden = !open;
  exportBtn.setAttribute('aria-expanded', String(open));
});

document.addEventListener('click', (event) => {
  if (!exportMenu.hidden && !(event.target as Element).closest('.menu-wrap')) closeMenu();
});

function download(filename: string, contents: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function backupName(extension: string): string {
  return `expenses-${toLocalDate(new Date())}.${extension}`;
}

exportMenu.addEventListener('click', async (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  closeMenu();
  if (action === 'export-json') {
    download(backupName('json'), JSON.stringify(data, null, 2), 'application/json');
    showToast('JSON backup downloaded');
  } else if (action === 'export-csv') {
    download(backupName('csv'), toCSV(data), 'text/csv;charset=utf-8');
    showToast('CSV export downloaded');
  } else if (action === 'import-json') {
    importInput.click();
  }
});

el<HTMLButtonElement>('footerExport').addEventListener('click', () => {
  download(backupName('json'), JSON.stringify(data, null, 2), 'application/json');
  showToast('JSON backup downloaded');
});

importInput.addEventListener('change', async () => {
  const file = importInput.files?.[0];
  importInput.value = '';
  if (!file) return;
  try {
    const parsed: unknown = JSON.parse(await file.text());
    const imported = normalizeImported(parsed);
    if (!window.confirm(`Replace current data with ${imported.expenses.length} imported entries?`)) return;
    data = imported;
    persist();
    selectedDate = toLocalDate(new Date());
    selectedMonth = selectedDate.slice(0, 7);
    renderAll();
    showToast(`Imported ${imported.expenses.length} entries`);
  } catch (error) {
    console.warn('Import failed:', error);
    showToast('That file could not be imported');
  }
});

// Import accepts a normal app backup or a plain array of expenses; the shared
// normalizer validates and repairs both shapes.
function normalizeImported(parsed: unknown) {
  const object = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>) : {};
  return normalizeStored({ ...object, version: 1 });
}

settingsBtn.addEventListener('click', () => {
  currencySelect.value = data.currency;
  settingsDialog.showModal();
});

currencySelect.addEventListener('change', () => {
  data.currency = currencySelect.value;
  persist();
  applyCurrency();
  renderDay();
  renderMonth();
});

el<HTMLButtonElement>('clearDataBtn').addEventListener('click', () => {
  if (!window.confirm('Delete every saved expense? Export a backup first if you might need it.')) return;
  data.expenses = [];
  persist();
  renderAll();
  settingsDialog.close();
  showToast('All entries cleared');
});

document.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  const altShortcut = event.altKey && event.shiftKey && key === 'e';
  const cmdShortcut = (event.metaKey || event.ctrlKey) && event.shiftKey && key === 'e';
  if (altShortcut || cmdShortcut) {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    amountInput.focus();
    amountInput.select();
  } else if (event.key === 'Escape' && document.activeElement === amountInput && amountInput.value) {
    amountInput.value = '';
    noteInput.value = '';
  }
});

window.addEventListener('storage', (event) => {
  if (event.key !== STORAGE_KEY) return;
  data = loadData();
  renderAll();
  showToast('Expenses updated in another tab');
});

window.addEventListener('pageshow', () => {
  amountInput.focus();
});

const requestedView = new URL(window.location.href).searchParams.get('view');
if (requestedView === 'month') setView('month');
else if (requestedView === 'today') setView('today');
refreshTimeInputs();
renderAll();
requestAnimationFrame(() => amountInput.focus());

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch((error) => console.warn('Service worker registration failed:', error));
  });
}
