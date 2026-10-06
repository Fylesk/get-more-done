# Work Nag

A Windows desktop list that stays on screen. It holds today's work, short-fuse deadlines, loose tasks, and medium objectives, and it interrupts you the way MSN Nudge did: the panel comes forward, the window shakes, a short sound plays, and the only answers are Done or a real snooze.

No account. No sync. The list is a JSON file on disk.

## The four kinds

Urgency comes from the kind and the clock. There is no priority field.

- **Today.** Has a cutoff, default 6pm local. Nothing rolls forward by itself. At the cutoff you finish it or roll it, and the item shows how many days it has been rolled.
- **Loose.** No date. After it sits for 3 days it gets one quiet tap a day, never a shake on a timer. More than 7 open loose tasks (ones you have not marked “keep”) produce a prune prompt: put one on Today, delete it, or keep it on purpose.
- **Short fuse.** A due date, plus an optional “if this slips” line that shows up in the nudge. Quiet until it is close: one morning mention while it is 2–7 days out, a morning and an afternoon shake the day before, and on the due day it behaves like Today. Overdue short-fuse items ignore meeting mute.
- **Objective.** An outcome, a target date, and a next step. Once a week it asks “what is the next physical piece?” and that step can be dropped onto Today. Two ignored check-ins turn the poke into a real nudge. An objective with no next step is treated as fiction.

## What you see

A thin always-on-top strip shows the Today count and the first open task in your order. A short fuse on top says so in a sentence, and a flame means some short fuse is due inside a day. **Done** on the strip finishes that task. **+** asks which kind to add, then takes one line (`n` to start, 1–4 to pick Today, Short fuse, Loose, or Objective, Enter to save, Esc to cancel). A short fuse is due tomorrow at 6pm, and an objective targets 14 days out. Change either afterward. Click the line, or press `Ctrl+Shift+Space`, to open the panel. Drag a row to move it. Shift+↑ and Shift+↓ move the selected row from the keyboard. The first task in All is tagged "On strip". The window remembers which monitor it was on and where you put it.

The strip and the panel both have minimize and close (to the tray). The panel also has a chevron to drop back to the strip. Closing never quits. Quit is on the tray menu. The tray, the hotkey, the desktop icon, and the next nudge all bring the window back.

Each kind has one icon everywhere: a sun for Today, a flame for Short fuse, an inbox for Loose, and a target for Objective. Click the time on a Today or Short fuse row to change that cutoff. The kind icon on a row opens Today, Short fuse, Loose, and Objective; picking one moves the task and fills the date that kind needs. With that row open, 1–4 picks a category. The trash icon deletes the task, and the Delete key does the same for the selected row. The circle on a row marks it done. A red banner then slides across the row from the right with a short line, and the row drops away. The lines live in `src/shared/doneLines.ts`. The mark is a rounded signal-red tile with an exclamation point, and the app icon is the same shape. Corners are rounded throughout to match Windows 11 windows. Icons are [Lucide](https://lucide.dev).

The four kinds have the same names and the same order in the tabs, the add form, and the strip's plus button: Today, Short fuse, Loose, Objective. All shows those four as separate sections, then Assigned. Each section keeps its own order. The first open task in the overall order is still tagged "On strip". Done lists the last 7 days, and each entry has Undo.

Under the title, a one-line ledger keeps today's facts: finished, rolled, parked, loose cuts, and steps dropped onto Today. Rolled and parked show in red. They are costs. Snoozing, keeping, and adding a line do not count as progress. Finishing the last Today item sets the strip to "Nothing on Today." A short line under the header confirms a cleared day, a nudge answered with Done, a loose pile back under 7, or an objective's next piece landing on Today. Marking done strikes the row. Snoozing fades it. The third nudge still shakes; Done stops the shake.

Once each morning the panel opens by itself until you acknowledge the list.

**Nudges escalate.** Each item's first two nudges of the day are ordinary Windows notifications. Clicking one opens the panel on that item. The third is the full MSN nudge: the panel jumps to the front, shakes, and plays a sound, and from then on that item keeps getting the full nudge for the rest of the day. Loose taps and weekly objective questions stay as notifications. If a notification can't be shown, the panel opens quietly instead.

**Meeting mute** turns shakes into a red strip and holds notifications, except an overdue short fuse, which keeps going.

**Auto mute.** While any app is using the mic or camera, Work Nag turns meeting mute on by itself. It reads the same Windows privacy record that drives the mic and camera icons in the taskbar (`HKCU\...\CapabilityAccessManager\ConsentStore`), about every 4 seconds, with no extra permission. The mute button shows the reason, for example "Mic · Teams", and the strip shows a mic icon. The mute lifts after the mic and camera have been quiet for 20 seconds, so a brief drop mid-call does not unmute you. If you unmute during a call, it stays unmuted until that call ends. A mute you turn on by hand is never lifted automatically. Turn the whole thing off from the footer ("Auto mute") or the tray item "Mute when the mic or camera is on".

**Assigned work.** The person-plus action on a task marks it as being with somebody else and asks when you want to follow up: 1 hour, tomorrow, 3 days, 1 week, or a custom local date and time. It leaves the active list and sits in Assigned. Once 75% of that wait has passed, the strip adds a quiet second line. At the deadline, the follow-up replaces the top task and the strip gets a red frame. Follow-ups never create a Windows notification or an MSN nudge. In Assigned, the message action records the follow-up and asks for the next time; the return action puts the task back on your active list. Assigned work can still be marked done.

**Recurring work.** Recurring contains templates that create Today tasks automatically. A template can run every day (or weekdays only), on selected weekdays, on a numbered day of the month (optionally the last day in shorter months), or every N days from its start date. It can start at the beginning of the day or at a chosen local time, and every occurrence uses the same user-set same-day deadline. Start and end dates, pause/resume, delete, and “don't create another while the previous occurrence is open” are included. The current date is materialized on launch and on the normal scheduler tick, with an occurrence key preventing duplicates after restart.

Snooze choices are 10 minutes, 1 hour, after lunch (1:15pm, or 90 minutes if lunch has passed), and tomorrow morning (8:30am). Snoozes are counted. After 2 in a day the gaps halve. After 4 the copy gets blunt and “tomorrow morning” stops being a way out.

## Develop

Node 20 or newer.

```bash
npm install
npm run dev
```

### From another computer

The code lives in `btg-pactual/do` on Cursor Origin. Any Cursor account that is a member of that repo can open it in a Cloud Agent or clone it with `origin repo clone btg-pactual/do`. Nothing in the app is tied to one email or one machine. The list is per machine, in `%APPDATA%\work-nag\work-nag.json`.

Self-update reads builds from the Cursor agent-store folder synced to the account signed in on that PC. A build published from a different Cursor account lands in that account's store, so the work PC will not see it. Install it once with the PowerShell join, or publish from the account the work PC uses.

If the window never appears on Linux, the sandbox sometimes cannot use shared memory. Run `ELECTRON_DISABLE_SANDBOX=1 npm run dev` there. The Windows build does not need that.

`npm run dev:debug` (or `--debug` / `WORK_NAG_DEBUG=1`) forces the late-day and “getting close” windows open at any hour, and compresses snooze times and repeat gaps so a nudge can fire without waiting until 3pm. The first launch with an empty data file also seeds a sample list. A later debug launch will not overwrite a list you already have.

```bash
npm test
npm run typecheck
```

## Figma

`design/figma-plugin` is a local Figma plugin that seeds an editable Work Nag kit. The kit has named `token/*` nodes for color, type, radius, and safe motion timings, plus `spec/*` notes for behavior. `npm run figma:pull` reads the current file through Figma's API, validates the tokens, regenerates the app CSS, and saves behavior notes for implementation. Arbitrary Figma prototypes never rewrite urgency or native Electron behavior. See [`design/README.md`](design/README.md) for setup and the exact boundary.

Urgency, snooze escalation, rollover, and the morning rule live in `src/shared/urgency.ts`. That module does not import Electron. The tests are in `src/shared/urgency.test.ts`.

The dev list is stored at Electron's `userData` path, `work-nag.json`. On Windows that is `%APPDATA%\work-nag\work-nag.json`. Set `WORK_NAG_DATA` to point at a different file.

In dev, autostart is not registered (so `npm run dev` does not attach itself to logon). The packaged app turns it on.

## Run a build

```bash
npm run build
npm start
```

## Windows installer

The installer is an NSIS package built with electron-builder. On a Windows machine:

```bash
npm install
npm run dist:win
```

The setup executable is written to `release/`. It is a per-user install (so it can register a logon entry under the current user) and it asks for the install directory.

On first launch of the packaged app, Work Nag registers itself to start at Windows logon via Electron's login item settings (`HKCU\...\CurrentVersion\Run`). The footer switch “Starts at logon” and the same flag in the data file turn that off or on. Quit from the tray icon; closing only hides the window.

The first launch also puts a "Work Nag" shortcut on the desktop and in the Start Menu, both registered with the app's notification ID so Windows notifications show the right name. It does this once. The tray item "Put an icon on the desktop" recreates the desktop shortcut if you delete it.

### Portable copy (no installer)

`npm run dist:win-zip` writes `release/Work Nag-<version>-win.zip`. Unzip it anywhere and run `Work Nag.exe`. This build can be made on Linux. It skips editing the exe's own icon, which needs Wine, so the exe keeps Electron's icon while the shortcuts and tray use Work Nag's.

After this build is installed once, Work Nag updates itself. On launch, again about 20 seconds later, and every 10 minutes, it looks in the synced agent-store folder `media\work-nag-windows` for `WorkNag.build`. That file names the build and the hash of the joined `WorkNag.zip.*` parts. A different id, with a hash that matches, is unpacked over the install folder and the app restarts. Your list stays in `%APPDATA%\work-nag`, not in the install folder. A folder that is still syncing (a missing part, or a hash that does not match yet) is left alone until the next check. The tray item "Check for an update" runs the same check immediately and says what it found: already running, still syncing, installing, or no update folder. A failed install is also written to `%TEMP%\work-nag-update.log`. The swap waits until Work Nag has fully quit, so the new files are not blocked by the old process. Set `WORK_NAG_NO_UPDATE=1` to turn it off.

## Keys

- `Ctrl+Shift+Space` opens or closes the panel from anywhere.
- `1`–`4` pick Today, Short fuse, Loose, Objective. In a text field, use `Ctrl+1` through `Ctrl+4`.
- `Enter` adds the line.
- `[` and `]` move between the tabs.
- `j` / `k` move through the list. `Shift+↑` / `Shift+↓` move the selected task in the current tab's order. `x` marks done. `s` snoozes, then `1`–`4` pick the time. `r` rolls, once the cutoff has passed. `m` toggles meeting mute. `Esc` returns to the strip.
- During a nudge there is no dismiss. `d` is done, `r` rolls when that is allowed, and `1`–`4` are the snooze times.

## What still needs a Windows machine

This repo can run the strip, the panel, and a debug nudge on Linux. These behaviors need a real Windows session:

- Auto mute against real calls: Teams (new and classic), Zoom, and a call in Chrome or Edge, which is reported as the browser. Also check that IT policy does not block reading the privacy store.
- The NSIS installer and the logon autostart registry entry.
- Stealing focus from a foreground app, always-on-top against a full-screen window, and the global hotkey.
- The tray icon, the shake moving the native window, and the nudge sound on the default audio device.
- Windows notifications (Focus Assist and company policy can hide them) and the desktop and Start Menu shortcuts.
- Remembering the right monitor after a dock or display change.

## Personal computer

A Telegram bot can carry this repo to a personal Cursor when the work account cannot be added there. The token stays in `.telegram/token` and is never committed. `npm run telegram:work` waits for the handshake word, then uploads a git bundle in parts small enough for the bot to download. The personal computer reads the bot description and the `p_00` commands, downloads those parts, and checks the sha256. `npm run telegram:listen` keeps doing that after the clone. A bot cannot read its own chat, so the listener must follow `getMyDescription` and `getMyCommands` rather than `getUpdates`.
