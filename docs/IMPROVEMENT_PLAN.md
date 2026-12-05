# TidyLine browser-first improvement plan

Updated: 2026-12-05. This plan records the findings from the read-only audit and is the reference for implementation work. Complete items in order; update status and verification evidence when each item is done.

## Product target

TidyLine must work as a useful planner in an ordinary mobile, tablet, or desktop browser without installation. Task data must survive connection failures and move reliably between a user's signed-in devices. Reminders must describe their actual delivery capability in each browser.

Web Push on iPhone and iPad currently requires the user to add the web app to the Home Screen. Browser-tab planning must remain functional without that step. Do not promise background push in an ordinary iOS browser tab. See [WebKit's platform guidance](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

## Work items

| ID | Priority | Status | Outcome and acceptance criteria |
| --- | --- | --- | --- |
| REL-01 | Critical | Complete | Import and local loading never silently erase existing tasks. Invalid records are reported, original data remains recoverable, and replacement requires a review step. |
| REL-02 | Critical | In progress | Signed-in edits persist locally before network submission, retry after failure, and show durable sync status. Refresh during an outage retains pending edits. |
| REL-03 | Critical | In progress | Cloud import and undo replacement are atomic or otherwise recoverable. An insert failure cannot follow a successful delete of all account tasks. |
| REL-04 | High | In progress | Account data converges on two open devices, with defined merge/conflict behavior and a migration path for local tasks even when the account already has tasks. |
| WEB-01 | Critical | In progress | Scheduled reminders reach supported devices while the page is closed via Web Push. Permission, subscription, delivery, and failures are visible. |
| WEB-02 | High | In progress | Previously visited routes and core assets reload offline; the app shows offline and pending-sync state. |
| WEB-03 | High | In progress | Every core task and planner action has visible touch and keyboard controls. Drag is optional. |
| WEB-04 | High | In progress | Dialog focus is contained and restored; mobile controls, zoom, and screen-reader behavior pass the device matrix. |
| PLAN-01 | High | In progress | Natural-language due times are preserved, displayed before save, and used for relative reminders. |
| PLAN-02 | Medium | Complete | Calendar workload redistribution changes the proposed deadlines after confirmation. |
| PLAN-03 | Medium | In progress | Quick Add priority and full-form `plan today` have end-to-end behavior, or their unsupported promises are removed. |
| PLAN-04 | Medium | Complete | Completion-day analytics use local dates consistently; recurrence behavior has documented catch-up and month-end rules. |
| QUAL-01 | Medium | In progress | Browser-level checks cover data recovery, sync interruption, notifications, touch, keyboard, and responsive layouts. |
| QUAL-02 | Low | Complete | Remove tracked generated output, align README and preview with the current product, and correct the page title. |

## Working order

1. Protect task data: REL-01 through REL-04.
2. Deliver dependable browser behavior: WEB-01 through WEB-04.
3. Improve planner correctness: PLAN-01 through PLAN-04.
4. Keep release evidence and repository documentation current: QUAL-01 and QUAL-02.

Do not mark a work item complete from a static code check alone when its acceptance criteria require browser, network, or device behavior. Record remaining platform limits alongside verification results.

## Evidence and next checks

- REL-02 and REL-04 browser regression, 2026-12-05. The account API fixture verifies that a queued edit survives reload during a backend outage and reaches the API on retry. Two isolated browser contexts also verified that an edit queued while an older request was in flight reached both contexts as the conflict copy, alongside the newer account version. Live Supabase outage and convergence checks remain open.
- REL-01: `task-data-tests` rejects malformed or duplicate task records; smoke tests render the recovery screen; a local browser showed import review and Cancel without replacing tasks. Guest task creation survived a page reload. Completed 2026-09-18.
- REL-02: The per-account task snapshot and pending operations are stored together before network submission. Unit checks cover replay, acknowledgement, account separation, and storage failure. A live account task persisted across reload, disappeared after sign-out, and returned after signing back in on 2026-09-19. A two-device outage and replay test is still needed before completion.
- REL-03: The client now calls the transactional `replace_user_tasks` function in `supabase_migrations/20260918_atomic_task_replace.sql`. Apply that migration to each backend before using cloud import or undo. A live rollback test with a forced insert error remains.
- REL-04: Clean account views refetch on focus and every minute; a per-account browser cache updates other open tabs. Local task migration offers an additive merge even when the account has tasks. The migration prompt appeared correctly during a live Google sign-in on 2026-09-19. Normal task edits and deletes now use an atomic database revision check. If another device has already changed the task, its newer account version remains under the original ID and the stale local edit is saved under a new ID with a `conflict copy` label; a stale delete restores the newer account version. Later queued writes for the stale ID are folded into that copy. Apply `20260923_task_revisions.sql`. Automated checks cover the conflict-preservation queue transition; a two-device live test remains before completion.
- Backend setup, 2026-09-19: the configured browser-safe Supabase publishable key passed the Auth endpoint check, Google OAuth is enabled, both required tables answer through the public API, and the `replace_user_tasks` RPC is present with its anonymous access guard. The app detects missing tables, hides sign-in, and shows a setup-required message until the schema is ready. Development and production builds reject `sb_secret_` and legacy service-role keys in public `VITE_` variables. Google sign-in and signed-in task persistence passed a live account test; multi-device convergence remains open.
- WEB-01: The repository now includes per-device subscription storage with row-level security, explicit opt-in and disable controls, iPhone/iPad Home Screen guidance, a time-zone-aware scheduled Edge Function, deduplicated delivery records, retry handling, expired-endpoint cleanup, service-worker push display, and notification deep links. Open-page reminders remain the fallback and are suppressed while a background subscription is active. Apply `20260920_web_push.sql`, configure matching VAPID credentials, deploy `send-reminders`, and schedule it using `WEB_PUSH_SETUP.md`. Live closed-page delivery and device verification remain before completion.
- WEB-02: Chrome reproduced the blank offline reload even when Settings said the files were cached. The browser's script and stylesheet requests carried an `Origin` header that the precache requests lacked, so the preview server's `Vary: Origin` caused cache misses. Fingerprinted build files now use their precache key. On 2026-12-05, Chrome and Edge reloaded Settings and Board offline, showed offline status, and retained a guest edit over another reload. Account pending-sync and physical-device checks remain open.
- WEB-03: Board task edit already exposes due-date changes. Day planner now has start-time, duration, and remove controls outside the drag timeline. Calendar shows a move-date control for tasks on a selected day. In the in-app browser, scheduling, changing duration, and moving a due date succeeded; the controls remained reachable at 320px width. Touch, keyboard-only, screen-reader, and broader responsive tests are still needed.
- WEB-04: All six modal surfaces now share focus entry, Tab and Shift+Tab containment, Escape handling, background-scroll locking, and focus restoration. The dialog role now sits on the actual modal panel, and Quick Add scrolls within the viewport at high zoom or on short screens. The Command Palette passed an in-browser keyboard check for initial focus, forward and reverse focus containment, Escape handling, and scroll-lock restoration on 2026-09-20. Screen-reader, 200% zoom, and mobile device-matrix checks remain before completion.
- PLAN-01: Quick Add preserves explicit due times in both creation paths. Creation and edit forms expose an optional time, and relative reminders use that time with a 09:00 fallback for date-only tasks. The 2026-12-05 guest browser pass confirmed that a time-only change refreshed the draft and relative reminder preview, and that the saved due time survived reload. Apply `20260920_deadline_times.sql` and redeploy `send-reminders`; a live timed reminder remains before completion.
- PLAN-02: Confirming a Calendar redistribution updates task deadlines, postponement history, and the account sync queue. Automated checks cover proposal application and protected tasks. On 2026-12-05, a guest browser confirmed the proposed move, showed the new workload totals, and retained the new deadline after reload. Signed-in queue replay is tracked under REL-02.
- PLAN-03: Quick Add priority survives direct creation and the full-form handoff and can be edited, filtered, sorted, and reused in templates. The full form preserves `plan today` and rejects plans that conflict with waiting status or a future start. Guest browser creation, editing, filtering, and reload passed on 2026-12-05. Apply `20260920_task_priority.sql`; signed-in reload verification remains.
- PLAN-04: Completion history, today's completion count, and the activity heatmap now group `completedAt` timestamps by the user's local calendar day. The heatmap uses the actual completion date instead of the deadline. Recurring tasks skip missed instances after overdue completion, retain monthly and yearly calendar anchors through short months and leap years, and behave the same during bulk completion. Open-page and background recurring reminders use local subscription dates and the same month-end rule. Automated checks cover local completion grouping, catch-up, January 31, February 29, and time-zone-aware reminder anchors. The policy is recorded in `RECURRENCE_RULES.md`. Completed 2026-09-20.
- QUAL-01: The Playwright guest suite covers desktop offline reload and editing, and verifies that a failed timed Quick Add save leaves the draft available for retry. The in-app browser pass confirmed Command Palette keyboard containment. Existing automated checks cover recovery, durable sync queue replay, service-worker fallback, reminder rules, and modal mounting. Physical touch devices, closed-page delivery, screen readers, 200% zoom, and two-device sync remain release checks.
- QUAL-02: Tracked smoke/parser build output, unused starter assets, and the stale product screenshot were removed. Generated test folders are ignored, the README no longer presents an outdated interface, and the page title remains TidyLine. Completed 2026-09-20.

The configured Supabase backend has passed sign-in and single-browser persistence checks. Apply the task-revision migration before the next signed-in test. Background push deployment, two-device convergence, and real mobile notification behavior remain unverified.
