import { AppData, normalizeStored } from './lib';

export const STORAGE_KEY = 'quick-expense-tracker:v1';

export function loadData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return normalizeStored(raw ? JSON.parse(raw) : null);
  } catch (error) {
    console.warn('Could not read saved expenses:', error);
    return normalizeStored(null);
  }
}

/** Returns false when the browser refused the write (e.g. private mode / quota). */
export function saveData(data: AppData): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch (error) {
    console.warn('Could not save expenses:', error);
    return false;
  }
}
