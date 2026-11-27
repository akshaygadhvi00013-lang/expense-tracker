import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const port = 4173;
const origin = process.env.APP_URL ?? `http://127.0.0.1:${port}`;
const chromeCandidates = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  process.env.CHROME_PATH,
].filter(Boolean);
const executablePath = chromeCandidates.find((path) => existsSync(path));
if (!executablePath) throw new Error('No Chrome/Chromium found. Set CHROME_PATH to a browser binary.');

let server;
let serverOutput = '';
if (!process.env.APP_URL) {
  server = spawn(resolve(root, 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--host', '127.0.0.1'], {
    cwd: root,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => { serverOutput += chunk.toString(); });
  server.stderr.on('data', (chunk) => { serverOutput += chunk.toString(); });
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function waitForServer() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try {
      const response = await fetch(origin);
      if (response.ok) return;
    } catch { /* not ready */ }
    await sleep(150);
  }
  throw new Error(`Preview server did not start:\n${serverOutput}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(`Smoke check failed: ${message}`);
}

let browser;
try {
  await waitForServer();
  browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto(origin, { waitUntil: 'networkidle0' });

  const focused = await page.evaluate(() => document.activeElement?.id);
  assert(focused === 'amountInput', `amount field is focused on open (was ${focused})`);

  await page.type('#amountInput', '12.50');
  await page.type('#noteInput', 'Smoke coffee');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#toast')?.textContent?.includes('Saved'));

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('quick-expense-tracker:v1') ?? '{}'));
  assert(saved.expenses?.length === 1, 'one expense was saved');
  assert(saved.expenses[0].amountCents === 1250, 'amount stored as 1250 cents');
  assert(saved.expenses[0].note === 'Smoke coffee', 'note stored');
  assert(/^\d{4}-\d{2}-\d{2}$/.test(saved.expenses[0].date), 'local date captured');
  assert(/^\d{2}:\d{2}$/.test(saved.expenses[0].time), 'local time captured');

  await page.reload({ waitUntil: 'networkidle0' });
  assert((await page.$eval('#dayTotal', (node) => node.textContent)) === '12.50', 'total persists after reload');
  assert((await page.$eval('#dayEntries', (node) => node.textContent)).includes('Smoke coffee'), 'entry persists after reload');

  await page.click('button[data-action="edit"]');
  await page.waitForSelector('#editDialog[open]');
  await page.$eval('#editAmount', (node) => { node.value = '20'; });
  await page.click('#editForm button[type="submit"]');
  await page.waitForFunction(() => document.querySelector('#dayTotal')?.textContent === '20.00');

  await page.click('button[data-action="delete"]');
  await page.waitForFunction(() => document.querySelector('#dayEntries')?.textContent?.includes('No expenses'));

  await page.click('#tabMonth');
  assert(await page.$eval('#panelMonth', (node) => !node.hidden), 'month panel opens');
  assert((await page.$eval('#monthTotal', (node) => node.textContent)) === '0.00', 'month total reflects deletion');

  const registration = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const registrations = await navigator.serviceWorker.getRegistrations();
    return registrations.length > 0;
  });
  assert(registration, 'service worker registered');
  const controlled = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    return Boolean(navigator.serviceWorker.controller);
  });
  if (!controlled) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller), { timeout: 15000 });
  }

  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert(Boolean(await page.$('#quickForm')), 'app shell loads while offline');
  await page.type('#amountInput', '7.25');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#toast')?.textContent?.includes('Saved'));
  const offlineSaved = await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('quick-expense-tracker:v1') ?? '{}');
    return saved.expenses?.some((item) => item.amountCents === 725);
  });
  assert(offlineSaved, 'expense saves while offline');
  await page.setOfflineMode(false);

  assert(errors.length === 0, `no runtime errors (${errors.join('; ')})`);
  console.log('Smoke test passed: quick add, persistence, edit, delete, month view, offline worker + offline entry.');
} finally {
  if (browser) await browser.close();
  if (server) {
    try { process.kill(-server.pid, 'SIGTERM'); } catch { server.kill(); }
  }
}
