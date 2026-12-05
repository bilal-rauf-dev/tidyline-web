# Browser and device acceptance matrix

Use this matrix for WEB-01 through WEB-04 and the cross-device REL items. Record browser and OS versions, date, test account, and pass/fail evidence for each run. An emulator is useful for layout checks; notification and background behavior require real devices.

| Environment | Core planning | Sync and recovery | Reminder behavior |
| --- | --- | --- | --- |
| Android phone: current Chrome | Create, edit, schedule, reschedule, complete, import/export by touch | Airplane mode, reconnect, refresh with pending edit, second device | Permission, foreground, background, closed page, snooze, complete action |
| iPhone: current Safari browser tab | Same core actions without Home Screen addition | Same sync and recovery checks | In-page reminder behavior; clearly explain the background-push limitation |
| iPhone: Home Screen web app | Same core actions | Same sync and recovery checks | Opt-in Web Push, locked phone, closed app, notification tap |
| iPad: Safari browser tab and Home Screen web app | Touch and keyboard, portrait and landscape | Same sync and recovery checks | Test each context separately |
| Windows laptop: Chrome and Edge | Mouse and keyboard, 200% zoom | Two tabs, offline edits, failed write, reconnect | Permission, background, closed page, multiple tabs |
| macOS laptop: Safari | Mouse and keyboard, 200% zoom | Two tabs, offline edits, reconnect | Permission, background, closed page |

## Core journey checks

1. A guest creates tasks and returns after closing and reopening the browser. Existing data remains present.
2. A signed-in user opens the same task on two devices, saves different edits on each, and brings both online. The newer account version keeps the original task ID, the stale edit appears as a labelled `conflict copy`, and the sync banner explains what happened. Repeat with a stale delete; the newer account version must remain.
3. A signed-in user edits while offline, refreshes, reconnects, and sees the edit reach the second device.
4. A malformed import shows rejected records and preserves the current task list. A valid import shows a preview before replacement.
5. A reminder due while the app is closed is delivered on supported platforms, opens the relevant task, and does not complete or snooze twice when multiple tabs are open.
6. A user schedules and moves a task and changes block duration using touch and keyboard without dragging.
7. Dialog focus starts inside, remains inside while open, and returns to the invoking control when closed.
8. At 320px width and 200% zoom, navigation, task editing, calendar, planner, and settings remain operable without clipped controls.

## Release evidence

For each work item, note the implementation reference, automated check results, device/browser results, and any remaining limitation in the improvement plan or its linked change notes. Do not infer notification support solely from API feature detection; run an actual delivery test.

## Results so far

2026-09-18, Codex in-app browser on Windows, local guest mode: import review displayed the selected task and replacement count; Cancel left the workspace unchanged. A guest task remained after reloading the Board route, and a returning guest reopened directly into the workspace. These checks do not cover mobile browsers, signed-in sync, or closed-page reminders.

2026-09-18, Codex in-app browser on Windows, production preview: the service worker reported its core files cached, but reloading `/settings` after stopping the server rendered a blank page. The worker simulation passed route and asset cache checks, and every precache URL returned HTTP 200. The core list contains eight URLs after the web manifest was added on 2026-09-20. WEB-02 is still open; test an ordinary browser's offline developer setting and real device airplane mode to distinguish this browser environment from an app failure. Settings displayed the existing browser notification permission as blocked and accurately described the open-page reminder limit; no delivery was tested.

2026-09-18, Codex in-app browser on Windows, local guest mode: a task was scheduled for 09:00 through the Day planner's time control, changed to 45 minutes through its duration control, and moved one day through the Calendar's date control. The planner's controls were visible in a 320px viewport. This is an interaction and layout spot check; a real touch device and keyboard-only run remain open.

2026-09-19, Codex in-app browser on Windows, production preview with Supabase configured before migration: Settings changed from “Checking cloud sync” to “Cloud database setup required” after the public schema check. Sign-in was not offered while the required tables were absent.

2026-09-19, Codex in-app browser on Windows, production preview after migration: the public Auth and table checks succeeded, the atomic replacement RPC was present and rejected anonymous access, and Settings changed from “Checking cloud sync” to “Sign in with Google.” Google opened its account sign-in page.

2026-09-19, user-verified Google account on the production preview: sign-in returned to TidyLine and displayed the local-task migration option. A new account task survived a page reload, disappeared after sign-out, and returned after signing back in. This passes the single-browser account persistence and account-isolation check. A second browser or physical device, offline replay, and concurrent-edit checks remain open.

2026-09-20, Codex in-app browser on Windows, isolated local guest origin: Quick Add created a task and the task survived a Board-route reload. The Command Palette placed focus in its search field, kept both Tab and Shift+Tab inside the dialog, closed with Escape, and restored page scrolling. Settings accurately reported that open-page notification permission was blocked and that background delivery still required server setup. This environment could not change viewport size or validate real service-worker offline reload, notification permission, background delivery, touch, or screen-reader behavior; those checks remain open on ordinary browsers and physical devices.

2026-12-05, in-app Chromium on Windows, production preview in guest mode. Quick Add preserved explicit due times through Enter and Shift+Enter. Reopening the same full-form draft with its due time changed from 8 PM to 9 PM updated the one-hour reminder preview from 7 PM to 8 PM. The full-form task kept its high priority and Today plan after reload, and a successful save cleared the draft URL and form. The Board priority filter selected the medium-priority task, and changing it to low persisted after reload. Confirming a Calendar redistribution moved a four-hour task to the proposed day, reduced the source workload from eight to four hours, and kept the new deadline after reload. Settings reported that the offline copy was still pending, so this run did not verify offline reload or delivery of reminders.

2026-12-05, Playwright with headless Chrome 158.0.8127.37 and Edge 158.0.4370.45 on Windows, production preview in isolated guest contexts. With networking disabled, the service worker served Settings and its stylesheet, the offline status appeared, and a Board task edited offline kept its updated title and Today plan after a second offline reload. A simulated storage-quota error kept a timed Quick Add draft available and a retry saved it once. Settings had reported the core files were saved in the failing baseline, which reproduced the blank reload in Chrome before the cache-key fix. No signed-in account, notification delivery, or physical-device airplane mode was used.

2026-12-05, headless Chrome and Edge on Windows with the test-only account API. One browser queued two edits while the first write was held, and a second browser saved a newer account revision. After the conflict, both browsers showed the newer account task and a copy containing the latest local edit. An unavailable API also left an edit in the local queue across reload, and Retry sync sent it when the fixture was reachable again. Live Supabase, database rollback, and physical-device checks remain open.

2026-12-05, headless Chrome and Edge on Windows in guest mode. The Command Palette contained Tab and Shift+Tab, Escape returned focus to its opener, and the workspace shortcut left Quick Add as the active dialog. A 320 CSS pixel touch emulation covered all seven routes in light and dark themes, scheduling and adjusting a task, and moving its deadline through Calendar. The browser kept existing tasks after an invalid or cancelled import, persisted a confirmed replacement, and downloaded the original bytes of an unreadable snapshot. Physical touch, native zoom, and screen-reader verification remain open.

2026-12-05, in-memory PostgreSQL. The task-replacement migration denied anonymous execution and rejected rows owned by a different account. A failed insert rolled back the preceding delete, and a successful replacement left the other account's data intact. These checks did not use a hosted Supabase project.

2026-12-05, headless Chrome and Edge on Windows. The guest suite covered keyboard scheduling and adjustment, focus after Save, and the cache-ready offline message. With a controlled clock and notification test doubles, it checked permission handling, an explicit relative reminder, one snoozed delivery, and the fallback notification's task link. Service-worker simulation checked single-tab action dispatch. Native notification UI, closed-page delivery, and physical devices remain release checks.
