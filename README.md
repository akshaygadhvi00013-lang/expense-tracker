# Expense Tracker · Quick Add

A small, offline-ready expense tracker built for one thing: logging a payment in seconds. Opening the app (including from a home-screen shortcut or bookmark) lands on the Quick Expense form with the **Amount** field already focused. Type the amount, optionally add a note, press **Enter**, and you're done.

## Start logging immediately

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually <http://localhost:5173>). Type an amount and press **Enter**.

For a production/offline build:

```bash
npm run build
npm run preview
```

`npm run preview` serves the built app at <http://localhost:4173>.

## Add to your home screen / desktop

The app is a PWA (manifest, icons, service worker), so it installs like a native app.

**iPhone / iPad (Safari)**
1. Open the app URL in Safari.
2. Tap **Share** → **Add to Home Screen**.
3. Confirm the name (`Expenses`) and tap **Add**.
4. Tap the new icon: the Amount field is ready for typing.

**Android (Chrome)**
1. Open the app URL in Chrome.
2. Tap the **⋮** menu → **Install app** or **Add to Home screen**.
3. Open `Expenses` from the launcher.

**Desktop (Chrome / Edge)**
1. Open the app URL.
2. Click the **install** icon in the address bar (or **⋮ → Cast, save, and share → Install page as app**).
3. Optionally create a desktop shortcut to the installed app.
4. Press **Alt + Shift + E** (or **⌘/Ctrl + Shift + E**) anywhere in the app to jump back to the Amount field.

A plain bookmark also works: the default view is always the quick-add form. Bookmark `?view=month` if you want a monthly dashboard shortcut instead.

## Privacy & offline guarantees

- **Local only:** Expenses live in `localStorage` under `quick-expense-tracker:v1`. There is no database, API, analytics, telemetry, or third-party script. Expense data is never transmitted off the device.
- **Enforced at deployment:** `vercel.json` applies a same-origin Content Security Policy (`connect-src 'self'`, `script-src 'self'`, no external images/fonts) plus `no-referrer`, `nosniff`, and a permissions policy disabling camera, microphone, geolocation, and payment APIs.
- **Offline-first:** The service worker precaches the app shell, icons, and manifest, then serves cached responses immediately and revalidates in the background. Once installed, opening the app works with or without a network connection. `sw.js` is served with `max-age=0, must-revalidate` so updates still arrive; hashed assets are immutable.

## What it does

- **Quick entry:** Amount + Note, Enter-to-save, big save button, instant confirmation with **Undo**.
- **Automatic timestamp:** Date/time are captured at submit time in your local timezone. Enable **Edit time** only when you need to backdate an entry.
- **Today view:** Total for the selected day, entry count, and any date via the date picker or prev/next buttons.
- **Month view:** Month total, entry count, active days, averages, highest day, a tap-able daily bar chart, and entries grouped by day.
- **Manage entries:** Edit or delete any row; deletions are undoable.
- **Persistence:** Data lives in `localStorage` under `quick-expense-tracker:v1`, validated on load, and synced across open tabs. JSON/CSV export and JSON import are in the **Export** menu.
- **Offline:** A service worker caches the app shell after the first successful load.

## Deployment

Source: <https://github.com/akshaygadhvi00013-lang/expense-tracker>

The repo is connected to Vercel (project `expense-tracker`) using `vercel.json` (Vite preset, `npm run build`, `dist` output). Every push to `main` builds and deploys automatically to <https://expense-tracker-pi-one-90.vercel.app>. To deploy manually:

```bash
vercel --prod
```

The deployed app is static-only; no environment variables, serverless functions, or data services are involved.

## Verification

```bash
npm run typecheck   # TypeScript strict check
npm test            # unit tests for parsing, dates, totals, export
npm run build       # production bundle
npm run smoke       # real Chrome: focus, save, reload, edit, delete, month view, service worker
```

`npm run smoke` needs Google Chrome or Chromium installed; set `CHROME_PATH` if it lives elsewhere. Set `APP_URL` to test a deployed URL instead of the local preview, e.g. `APP_URL=https://expense-tracker-pi-one-90.vercel.app npm run smoke`.

## Project layout

```
index.html                 app shell / markup
src/main.ts                UI wiring, entry actions, keyboard shortcut, PWA registration
src/lib.ts                 pure data helpers (parsing, dates, totals, CSV)
src/storage.ts             localStorage read/write with validation
src/styles.css             responsive light/dark styles
public/manifest.webmanifest PWA metadata and shortcuts
public/sw.js               offline-first cache
public/icons/*             generated PNG/SVG icons
vercel.json                deployment config + privacy/security headers
scripts/generate-icons.mjs icon generator (pure Node, no image deps)
scripts/smoke.mjs          end-to-end browser check
tests/lib.test.ts          unit tests
```

To regenerate icons after changing the design: `npm run icons`.
