# Lift Log v2

Your training. Measured over time.

This folder holds Lift Log v2. The current app (`/index.html` at the repo root) is not touched by anything here.

## Status: Stage 2, logging on the phone

The app (Vite + Preact) logs workouts on the device with no signal needed:

- **Today**: next day in rotation, pick another day, what to beat, this week.
- **Logger**: grey hints from last time (one tap on an empty set repeats them), warm-up and drop sets, rest timer read from the plan's notes, "+" when a set beats last time, autosave to IndexedDB.
- **Summary**: records (measured vs estimated), progressed/held/dropped per exercise, light-day tag.
- **History** and **Plans** (read-only view of the active plan). Offline via a service worker.

Data lives in IndexedDB (`src/data/`). Cloud sync arrives in Stage 4.

## Calculation engine (Stage 1)

`src/domain/` holds every calculation the app makes, as plain JavaScript with no dependencies and no UI code:

| File | What it does |
| --- | --- |
| `dates.js` | Local calendar dates in the user's time zone, week starts (any day), date arithmetic |
| `parse.js` | Numbers with comma or dot decimals; rep targets (`8-10`, `AMRAP`, `10 each leg`, `30-40 m`, `45 s`); sets and reps together (`3x8-10`); rest times |
| `planRows.js` | Reads a plan laid out as day rows and exercise rows (the Excel template), with questions for anything unclear |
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
npm run dev     # local app
npm run build   # production build in dist/
```

## Excel template

`public/templates/lift-log-plan-template.xlsx` has two sheets:

- **My plan**: three columns (Exercise, Sets × reps, Notes). A green row with only a name is a day; the rows under it are that day's exercises. Sets and reps are written together, like `3x8-10`, `3 x AMRAP`, `2x10 each leg` or `3x45 s`.
- **Example**: a filled-in plan and a cheat sheet of what can be written. The import reads only My plan.

`src/domain/planRows.js` reads this layout and turns anything unclear into a question rather than a guess. The template is built by `scripts/make_template.py` (needs Python and openpyxl); `tests/fixtures/template-sheets.json` is its cell values, used by the tests.
