# TidyLine project working memory

Updated: 2026-12-05
Repository: `D:\Developer files\Tidy Line\tidyline-web`
Main baseline: `46bc35f` (merge of the `backend` branch)
Original audit: `0407ea0` (editorial dashboard redesign)

## Product purpose

TidyLine is a local-first, deadline-driven task manager. A task is organized by how soon its deadline is, with Today through Later buckets, plus separate Upcoming, Overdue, Someday / Maybe, Calendar, Day Planner, Analytics, Settings, reminders, recurrence, templates, saved filters, workload awareness, and an end-of-day review.

There is no *required* backend or account system: TidyLine still runs fully local-first out of the box, and task/preference data lives in browser `localStorage`; attachments are URL references rather than uploaded files.

**2026-08-29 update:** the `backend` branch adds an *optional* Supabase Auth integration (`src/supabaseClient.js`, `src/hooks/useAuth.js`) for Google sign-in, gated behind `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (see `.env.example`). Fixed a bug where an unconfigured/unreachable Supabase backend crashed the whole app at module load (see git history on this branch) — `supabaseClient.js` now exports `null` when unconfigured instead of throwing, and `useAuth.js`/the UI treat that as local-only mode rather than an error.

**2026-12-05 status:** `main` includes optional Supabase task and settings storage for signed-in users. The local `origin/fix/browser-first-reliability` ref at `80a2fb7` contains a separate set of browser and sync changes, including task-data validation, import review, recovery UI, and an atomic account replacement migration. Its `docs/IMPROVEMENT_PLAN.md` and `docs/DEVICE_TEST_MATRIX.md` record implementation and device verification status for that branch.

## Runtime and structure

- React 19 + Vite 8, JavaScript/JSX, ES modules, wouter routing, chrono-node natural-language date parsing.
- Entry point: `src/main.jsx`; application shell and route wiring: `src/App.jsx`.
- Routes: `/`, `/board`, `/calendar`, `/planner`, `/someday`, `/analytics`, `/settings`.
- Central task state: `src/hooks/useTasks.js` (local and Supabase persistence, normalization, CRUD, recurrence materialization, reminders, bulk actions, undo, maintenance tick).
- UI is split across `src/pages`, `src/components`, and `src/hooks`; derived business rules are mostly in `src/utils`.
- Styling is concentrated in `src/App.css` with global tokens and theme/density rules in `src/index.css`.
- Browser integrations: notifications and service worker (`src/utils/notifications.js`, `src/hooks/useReminderNotifications.js`, `public/sw.js`), browser audio, file import/export, local keyboard shortcuts, drag/drop and pointer interactions.

## Persistence keys

- `tidyline:tasks`
- `tidyline:profile`
- `tidyline:theme`, `tidyline:accent`, `tidyline:density`
- `tidyline:bucket-order`
- `tidyline:task-templates`
- `tidyline:saved-filters`
- `tidyline:notificationSound`
- `tidyline:confirm-delete`, `tidyline:overload-hours`

## Current task model

`normalizeTask` currently emits: `id`, `title`, `deadline`, `reminders`, `tags`, `done`, `completedAt`, `pinned`, `archived`, `recurrence`, `notes`, `location`, `duration`, `checklist`, `links`, `attachments`, `startDate`, `energyLevel`, `plannedDate`, `originalDeadline`, `postponeHistory`, `scheduledStart`, `status`, `waitingFor`, `followUpDate`, and `createdAt`.

Important behavioral contracts from `design.md`:

- Overdue is a separate rendered section, not a bucket.
- A future `startDate` keeps a task out of normal buckets until its start date.
- `plannedDate` promotes a task into Today without rewriting its real deadline.
- Recurring tasks materialize one next instance when completed; progress state resets.
- Relative reminders resolve against the deadline at check time.
- Date arithmetic is centralized in `src/utils/dates.js`.
- Waiting tasks are blocked rather than completed and automatically release at follow-up date.
- Postponement history is append-only and records only later deadline moves.
- Time blocking is additive through `scheduledStart`; it does not change deadline bucketing.

## Verified audit findings

### P1 — priority is currently parser-only

`src/utils/parseNaturalTask.js` recognizes `!high`, `!medium`, `!low`, and `p1`/`p2`/`p3`. Quick Add previews the detected priority and `App.jsx` forwards it into the full-form URL. However:

- `normalizeTask` does not store a `priority` field.
- Quick Add's direct `onAddTask` payload omits `priority`.
- `TaskForm` does not consume or submit the `priority` URL/detail value.
- The task model, filters, sorting, and cards have no priority support.

This is a real end-to-end data-loss path, not just a missing visual. Decide whether priority should be restored as a first-class feature or removed consistently from parser/UI/docs; the README currently promises priority parsing.

### Resolved — Quick Add full-form handoff for `plan today`

`TaskForm` now submits `plannedDate`. The Board clears the draft query after saving because clearing it on mount caused wouter to remount the form with empty values. The smoke suite checks the populated Board draft. A local production-preview browser check on 2026-12-05 saved tasks through both Enter and Shift+Enter, verified that both appeared in Today with tomorrow's deadline, and confirmed that both remained planned after reload.

Quick Add due-time preservation remains open. The parser can extract a time from a phrase such as `tomorrow 8pm`, but both creation paths submit a date, and relative reminders use the default deadline hour.

### Resolved — repository check

`npm run check` passes lint, build, page smoke, all three phase suites, and 44 parser checks. The guest entry smoke test follows the current welcome flow, which requires starting as a guest again on reload. The Sidebar case owns `Review the day`. Current Git tracks legacy generated output under `.logic-tests/`, `.parser-tests/`, `.test-build/`, and `_to_delete/`. ESLint skips those directories, and the parser suite writes its new bundle to the ignored `.parser-tests/run/` directory.

### P2 — import/load normalization is fragile for malformed data

On `main`, `normalizeReminder` assumes any non-string reminder is a non-null object. `loadTasksFromLocalStorage()` returns an empty list on any exception, so one malformed stored task can hide the entire list. `parseImportedTasks()` validates only the outer task shape, and `importTasks()` maps directly through `normalizeTask`, so malformed nested values can throw during import.

### P2 — current test coverage is render-oriented, not interaction-oriented

The smoke suite renders pages under Node and the phase/parser scripts exercise utilities. It does not test browser interactions, keyboard/focus behavior, drag/drop, notification permission/service-worker flows, localStorage quota/error behavior, import/export UX, or responsive layout. A real-browser pass is still required before calling the product stable.

## Recommended work sequence

1. Confirm the product decision on priority; if retained, add it to normalization, creation/editing, import/export compatibility, filters/sort, cards, and tests as one vertical slice.
2. Review and integrate the task/import recovery work from `origin/fix/browser-first-reliability`, including its tests for malformed nested records.
3. Preserve explicit Quick Add due times through storage and relative reminder calculation.
4. Add repeatable browser interaction coverage, then perform visual, accessibility, and responsive review across the seven routes and both themes.

## Working conventions

- Preserve existing user changes and legacy generated files unless cleanup is requested.
- Keep date logic in the existing utility layer; do not duplicate timezone/day arithmetic in components.
- Treat `design.md` as a behavioral contract, not merely a visual reference.
- Prefer small vertical slices with utility tests plus a browser-facing check when behavior crosses state, URL, and UI boundaries.
