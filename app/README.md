# Lift Log v2

Your training. Measured over time.

This folder holds Lift Log v2. The current app (`/index.html` at the repo root) is not touched by anything here.

## Status: Stage 4, accounts and sync

The app (Vite + Preact) logs workouts on the device with no signal needed:

- **Today**: one screen. The day to do, muscles, a line from your own numbers, what to beat (tap to open), this week as a strip (week start is a setting).
- **Logger**: grey hints from last time, warm-up and drop sets, rest timer from the plan's notes, light messages for numbers that don't make sense, swap an exercise for one workout, pyramids with a target per set, supersets.
- **Summary**: records (measured vs estimated), progressed/held/dropped per exercise, light-day tag.
- **Plans**: build and edit plans (each save a new version), switch, delete. Import typed text or a spreadsheet on the phone, or a photo or messy notes with AI (Gemini, signed in, 10 a day).
- **Account & backup**: optional sign-in with an emailed code. Everything syncs between devices; the phone always saves first and syncs when online. Sign out (keep or remove the phone's copy), a different account on the same phone (asked first), delete account. Backup (.json) and restore, and a spreadsheet of every set (.csv), with or without an account.
- **Exercise library**: about 150 lifts with the muscles they train (`src/data/library.js`), plus your own.

Data lives in IndexedDB (`src/data/`). Offline via a service worker; app updates switch over when you leave a workout (`src/lib/updates.js`).

Switches: `VITE_ACCOUNTS_ENABLED` and `VITE_AI_IMPORT_ENABLED` (set in `netlify.toml`), `GOOGLE_SIGNIN_ENABLED` in `src/config.js`.

### How sync works

`src/data/syncCore.js` (pure, tested) and `src/data/sync.js`. For every record the phone remembers a fingerprint of the version last synced. A sync sends records whose fingerprint changed and marks removed ones as deleted, then fetches records changed in the cloud since the last sync. A record changed on the phone since the last sync is never overwritten by an older cloud copy: the phone's version is sent and wins. The server sets `updated_at`, so device clocks don't matter.

## Cloud side (Supabase)

`supabase/` holds the server parts:

- `migrations/`: `records` (every synced record as JSON, one row each, Row Level Security so each person reads and writes only their own rows; the server sets `updated_at`) and `ai_usage` (a daily AI-read count per person that only the function can change).
- `functions/read-plan/`: reads a plan with Google Gemini (free tier, `GEMINI_API_KEY`), or Claude with `AI_PROVIDER=anthropic`. Pause it with the `READ_PLAN_ENABLED=false` secret.
- `functions/delete-account/`: deletes the signed-in person's account; their rows go with it.
- `tests/isolation.sql`: a two-person check that nobody can read, change, delete or forge another person's rows. It rolls itself back.

Both functions check the sign-in themselves (`verify_jwt = false`, see `config.toml`) and keep keys in Supabase secrets. The app only holds the publishable key. Sign-in emails go through the project's custom SMTP and carry a 6-digit code (the templates use `{{ .Token }}`), which works inside the Home Screen app.

## Calculation engine (Stage 1)

`src/domain/` holds every calculation the app makes, as plain JavaScript with no dependencies and no UI code:

| File | What it does |
| --- | --- |
| `dates.js` | Local calendar dates in the user's time zone, week starts (any day), date arithmetic |
| `parse.js` | Numbers with comma or dot decimals; rep targets (`8-10`, `AMRAP`, `10 each leg`, `30-40 m`, `45 s`); sets and reps together (`3x8-10`); rest times |
| `planRows.js` | Reads a plan laid out as day rows and exercise rows (the Excel template), with questions for anything unclear |
| `pyramid.js` | Set-by-set targets (`10,8,8,6` or "Pyramid 10→8→8→6" in the notes), suggested loads, superset labels (`A1.`) |
| `validate.js` | Checks a logged number and returns a short message when it doesn't make sense |
| `e1rm.js` | Epley estimated one-rep max, sets of 1–12 reps only |
| `sets.js` | Which sets count (completed working sets only), per-exercise summaries, load comparison (less assistance is better) |
| `records.js` | Personal records: heaviest, reps at a weight, estimated max, volume, distance, duration. Measured vs estimated is flagged. |
| `progression.js` | Session verdict (progressed, held, dropped) with its reason, and the "what to beat" hint |
| `plateau.js` | Possible-plateau flag: 4+ sessions, 3+ flat sessions over 21+ days, same rep target |
| `analytics.js` | Hard sets per muscle (secondary counts half), weekly and monthly totals, comparison with recent weeks, consistency |

The rules follow the approved plan, "Lift Log v2 – Proposal and build plan".

## Running the tests

Needs Node 20 or later. No install step.

```sh
cd app
npm ci
npm test        # unit tests
# end-to-end (needs Python Playwright and a running preview):
# npm run build && npx vite preview --port 4173
# LIFTLOG_URL=http://localhost:4173 python3 tests/e2e/stage3.py path/to/plan.xlsx
# python3 tests/e2e/updates.py
# VITE_ACCOUNTS_ENABLED=true npx vite build --outDir /tmp/acctdist && python3 tests/e2e/stage4.py /tmp/acctdist
npm run dev     # local app
npm run build   # production build in dist/
```

## Excel template

`public/templates/lift-log-plan-template.xlsx` has two sheets:

- **My plan**: three columns (Exercise, Sets × reps, Notes). A green row with only a name is a day; the rows under it are that day's exercises. Sets and reps are written together, like `3x8-10`, `3 x AMRAP`, `2x10 each leg` or `3x45 s`.
- **Example**: a filled-in plan and a cheat sheet of what can be written. The import reads only My plan.

`src/domain/planRows.js` reads this layout and turns anything unclear into a question rather than a guess. The template is built by `scripts/make_template.py` (needs Python and openpyxl); `tests/fixtures/template-sheets.json` is its cell values, used by the tests.
