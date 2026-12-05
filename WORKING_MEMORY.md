# TidyLine project working memory

Updated: 2026-12-05
Repository: `D:\Developer files\Tidy Line\tidyline-web`
Main baseline: `f855f20` (merge of PR #21)
Original audit: `0407ea0` (editorial dashboard redesign)

## Product purpose

TidyLine is a local-first, deadline-driven task manager. A task is organized by how soon its deadline is, with Today through Later buckets, plus separate Upcoming, Overdue, Someday / Maybe, Calendar, Day Planner, Analytics, Settings, reminders, recurrence, templates, saved filters, workload awareness, and an end-of-day review.

Guest tasks and preferences live in browser `localStorage`. Signed-in users can optionally use Supabase Auth, task storage, and settings storage. The app supports local-only use when Supabase is unconfigured. Attachments are URL references.

`docs/IMPROVEMENT_PLAN.md` tracks acceptance criteria, deployment prerequisites, and open verification. `docs/DEVICE_TEST_MATRIX.md` records browser and device results.

## Runtime and structure

- React 19 + Vite 8, JavaScript/JSX, ES modules, wouter routing, chrono-node natural-language date parsing.
- Entry point: `src/main.jsx`; application shell and route wiring: `src/App.jsx`.
- Routes: `/`, `/board`, `/calendar`, `/planner`, `/someday`, `/analytics`, `/settings`.
- Central task state: `src/hooks/useTasks.js` (local and Supabase persistence, normalization, CRUD, recurrence materialization, reminders, bulk actions, undo, maintenance tick).
- UI is split across `src/pages`, `src/components`, and `src/hooks`; derived business rules are mostly in `src/utils`.
- Styling is concentrated in `src/App.css` with global tokens and theme/density rules in `src/index.css`.
- Browser integrations: open-page reminders, optional Web Push, app-shell caching (`public/sw.js`), browser audio, file import/export, keyboard shortcuts, and drag/drop.

## Persistence keys

- `tidyline:tasks`
- `tidyline:profile`
- `tidyline:theme`, `tidyline:accent`, `tidyline:density`
- `tidyline:bucket-order`
- `tidyline:task-templates`
- `tidyline:saved-filters`
- `tidyline:notificationSound`
- `tidyline:confirm-delete`, `tidyline:overload-hours`
- Per-account task snapshots and queued operations managed by `src/utils/taskSyncStore.js`.

## Current task model

`normalizeTask` emits `id`, `title`, `deadline`, `deadlineTime`, `reminders`, `tags`, `done`, `completedAt`, `pinned`, `archived`, `recurrence`, `notes`, `location`, `duration`, `priority`, `checklist`, `links`, `attachments`, `startDate`, `energyLevel`, `plannedDate`, `originalDeadline`, `postponeHistory`, `scheduledStart`, `status`, `waitingFor`, `followUpDate`, `createdAt`, and `_syncRevision`.

Important behavioral contracts from `design.md`:

- Overdue is a separate rendered section, not a bucket.
- A future `startDate` keeps a task out of normal buckets until its start date.
- `plannedDate` promotes a task into Today without rewriting its real deadline.
- Recurring tasks materialize one next instance when completed; progress state resets.
- Relative reminders resolve against the deadline at check time and use 09:00 local for date-only tasks.
- Date arithmetic is centralized in `src/utils/dates.js`.
- Waiting tasks are blocked rather than completed and automatically release at follow-up date.
- Postponement history is append-only and records only later deadline moves.
- Time blocking is additive through `scheduledStart`; it does not change deadline bucketing.

## Verified status

- Quick Add supports explicit due times, priority, and `plan today`. The Board uses all draft fields to identify the form and clears the draft query after a successful save. A guest browser pass confirmed that a change from 8 PM to 9 PM refreshed the form and its relative reminder, that tasks persisted after reload, and that priorities could be filtered and edited.
- Calendar workload redistribution moved a flexible task to its proposed date after confirmation. The new deadline persisted after reload in guest mode.
- Task imports validate the full collection and show a review step. Local load failures preserve the original data and expose recovery controls. Account replacement and conflict handling depend on the Supabase migrations documented in the improvement plan.
- `npm run browser-account-tests` uses a test-only account API. It verifies that conflict handling keeps the latest edit queued during an in-flight request, and that an edit survives a backend outage and reload and syncs on retry. Live Supabase verification remains open.
- `npm run browser-tests` covers production offline reload and edits across Settings and Board, and a timed Quick Add save that fails once and succeeds on retry. Both cases passed in desktop Chrome and Edge on Windows. The offline regression came from an `Origin` mismatch between precaching and browser asset requests.
- Guest browser tests also cover import rejection, cancellation and replacement, downloading an unreadable snapshot, modal focus and shortcuts, and a 320 CSS pixel touch viewport for planning controls and all seven routes in both themes.
- The guest suite verifies keyboard scheduling and focus after saving a planner adjustment, and checks the offline banner after the service worker has cached the app.
- Open-page reminder checks cover allowed and denied permission states, an explicit due-time offset, one snoozed delivery, and opening the task after falling back from a worker display failure. The service-worker simulation verifies that a reminder action is forwarded to one tab without reloading it.
- `npm run database-tests` applies the task schema and replacement migration in PostgreSQL. It verifies rollback after a bad insert and checks that existing tasks from both accounts survive the failure.
- `npm run check` covers lint, production build, task data and sync logic, reminder rules, service-worker simulation, page smoke, phase tests, and 44 parser cases. Parser output goes to the ignored `.parser-tests/run/` directory. Legacy bundles under `.logic-tests/` and `.test-build/` remain tracked.

## Remaining verification

- Verify signed-in outage replay, atomic replacement rollback, and revision conflicts on a migrated test backend across two devices.
- Verify native notification display and closed-page Web Push, and check offline reload on physical devices. The reminder browser tests substitute for the browser notification UI.
- Complete native browser zoom, screen-reader, and physical touch cases in the device matrix.

## Working conventions

- Preserve existing user changes and legacy generated files unless cleanup is requested.
- Keep date logic in the existing utility layer; do not duplicate timezone/day arithmetic in components.
- Treat `design.md` as a behavioral contract, not merely a visual reference.
- Prefer small vertical slices with utility tests plus a browser-facing check when behavior crosses state, URL, and UI boundaries.
