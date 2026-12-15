# GET IT DONE. Visual Identity Manual

Version 1.0 · 09 Oct 2026 · Desktop task app

This is the single source of truth for how Get it done looks, sounds and moves. It is written to be read by a designer or by an AI building the app. Everything here is a decision, not a suggestion. Where a value is given, use that value. Machine-readable versions live in `tokens.json` and `tokens.css`; the mark and app icon are in `logo/`.

Reference boards (private canvas, may need an owner login): Cover, Color and type, Mark and icon, App Today, App Focus, Voice. If you cannot open them, this manual describes every one of them.

---

## 1. Essence

**What it is.** A desktop task keeper for people who are tired of keeping a task keeper. It holds your tasks and gets out of the way.

**Personality.** Bold, practical, a little rude on purpose. Think dbrand's attitude, Teenage Engineering's hardware honesty, Nothing's restraint.

**One-line promise.** Your list. Your problem. Fix it.

**Design principles**

1. **One accent, one meaning.** Orange means "do it now". Nothing else is orange.
2. **Hardware, not software.** Flat, hard-edged, high contrast. Hairlines and keycaps instead of gradients and glass.
3. **Dots are the brand.** The logo, progress, and status are built from dots, like an LED matrix.
4. **Fast over friendly.** Short copy, short animations, keyboard first.
5. **Push the procrastination, never the person.** Aggressive at the task, kind to the human.

---

## 2. Name and wordmark

- Name: **Get it done** (three words, no hyphen). In running text write "Get it done". In the wordmark it is `GET IT DONE.` in capitals with a full stop.
- The full stop is part of the identity and is always Done Orange (`#FF4A1C`) when the wordmark is shown on a background where orange has enough presence (all brand backgrounds).
- Wordmark typeface: **Doto**, weight 900, uppercase, letter-spacing -0.02em, line-height 0.9 to 1.0.
- Stacked version (cover, splash): `GET IT` over `DONE.` Left-aligned.
- Horizontal version (title bars, sidebar, docs): `GET IT DONE.` on one line, preceded by the mark when space allows.
- Never set the wordmark in any other font, never lowercase it, never drop the full stop, never colour the letters orange.

---

## 3. The mark (the dot-check)

A checkmark built from **7 dots on a 7 x 5 grid**. Six dots are solid, the last one (top right, the tip of the check) is **Done Orange**. Every other grid position shows a faint dot at 14 to 16 percent opacity so the matrix reads as a screen.

Grid coordinates (column, row), zero-indexed from the top left:

| Dot | Position | Colour |
|---|---|---|
| 1 | (0, 2) | foreground |
| 2 | (1, 3) | foreground |
| 3 | (2, 4) | foreground |
| 4 | (3, 3) | foreground |
| 5 | (4, 2) | foreground |
| 6 | (5, 1) | foreground |
| 7 | (6, 0) | Done Orange |

Dot radius is 0.36 of a grid cell. Cells are square. The mark's box is 7 cells wide and 5 cells tall.

**Variants** (files in `logo/`)

| File | Use |
|---|---|
| `mark-on-dark.svg` | Concrete dots, orange tip, for Ink or Slab backgrounds |
| `mark-on-light.svg` | Ink dots, orange tip, for Concrete backgrounds |
| `mark-on-orange.svg` | Ink dots, Concrete tip, for Orange backgrounds only |
| `app-icon.svg` | Default app icon, 512 x 512, Ink tile with the mark centred |

**App icon.** Rounded square, corner radius 22.5 percent of the side. Mark width is about 55 percent of the tile, centred. Three skins: Default (Ink tile), Loud (Orange tile, Ink dots, Concrete tip), Paper (Concrete tile, 2px Ink border, Ink dots, Orange tip). Default is the one that ships. Loud and Paper are for marketing and optional user choice.

**Clear space.** Keep at least one grid cell of empty space around the mark on every side. In lockups the gap between mark and wordmark is 22px at 44px wordmark size (about half the wordmark cap height).

**Minimum sizes.** The mark alone: 16px wide. Icon tile: 16px. Under 24px drop the faint grid dots and keep only the seven solid ones. Horizontal lockup: 160px wide.

**Do not**

- Rotate, skew, outline or add shadows to the mark.
- Change the position of the orange dot or add a second orange dot.
- Put the mark on photos or busy backgrounds.
- Recolour the tip to anything but orange (or Concrete on an orange background).
- Replace the dots with a drawn tick.

---

## 4. Colour

### 4.1 Palette

| Token | Name | Hex | Role |
|---|---|---|---|
| `concrete` | Concrete | `#E9E7E2` | Light ground, text on dark |
| `ink` | Ink | `#0C0C0C` | Text, borders, dark ground |
| `orange` | Done Orange | `#FF4A1C` | The accent. "Do it now" |
| `slab` | Slab | `#1B1B1A` | Raised surface in dark mode |
| `dust` | Dust | `#A8A59D` | Dividers on light, muted text on dark |
| `muted` | Muted | `#66635D` | Secondary text on light ground |
| `lineDark` | Line dark | `#2A2A28` | Dividers on dark |
| `backdrop` | Backdrop | `#D6D3CC` | Desktop backdrop behind presentation windows only |

### 4.2 Usage ratio (light theme)

Roughly 70 percent Concrete, 25 percent Ink, 4 percent Dust and Muted, **no more than 1 percent Orange on a screen**. If orange is everywhere, it means nothing.

### 4.3 What orange is allowed to be

- The "NOW" chip and the checkbox of the one task you should do now.
- The full stop in the wordmark and headlines.
- The tip dot of the mark.
- The current dot in progress rows.
- The single primary "do it now" button on a screen.
- Overdue text, only on an Ink or Slab background (as the OVERDUE chip).

Orange is **never** a text colour on Concrete (contrast is only 2.72:1), never a large background fill inside the app, never decoration.

### 4.4 Contrast (WCAG 2.x, measured)

| Pair | Ratio | Use |
|---|---|---|
| Ink on Concrete | 15.83 | Body text |
| Muted on Concrete | 4.84 | Secondary text, labels (12px and up) |
| Ink on Orange | 5.82 | Text on orange |
| Orange on Ink | 5.82 | Overdue chip text |
| Orange on Slab | 5.13 | Accent text in dark mode |
| Concrete on Ink | 15.83 | Dark mode body text |
| Dust on Ink | 7.95 | Dark mode secondary text |
| Dust on Slab | 7.00 | Dark mode secondary text on cards |
| Concrete on Slab | 13.95 | Text on dark cards |
| Orange on Concrete | 2.72 | **Never for text.** Decorative marks only |

Do not use Dust for text on Concrete. Do not use Muted on Dust.

### 4.5 Themes

| Role | Light | Dark |
|---|---|---|
| Background | Concrete | Ink |
| Raised surface | Concrete (outlined) | Slab |
| Text | Ink | Concrete |
| Secondary text | Muted | Dust |
| Control border | Ink | Dust |
| Divider | Dust | Line dark |
| Accent | Orange | Orange |
| Text on accent | Ink | Ink |
| Focus ring | Ink | Concrete |

Dark mode follows the system by default and can be forced in settings. The Focus screen is always dark.

### 4.6 Semantic states

| State | Treatment |
|---|---|
| Now | Orange checkbox fill, bold title, `NOW` chip (Orange fill, Ink text, 1.5px Ink border) |
| Default | Empty checkbox, regular title |
| Done | Ink checkbox containing the dot-check, title struck through in Muted, tag outline in Muted |
| Overdue | `OVERDUE 3D` chip: Ink fill, Orange text. Never turn the whole row orange |
| Disabled | 40 percent opacity |
| Error | Ink border, copy says what broke and whose fault it is (ours) |

There is no green and no red in the product. Success is Ink. Urgency is Orange.

---

## 5. Typography

Two typefaces only. Both are open source (SIL Open Font License) and available on Google Fonts. For a desktop app, bundle the font files locally instead of loading from the network.

| Role | Family | Weights |
|---|---|---|
| Display | **Doto** (dot-matrix) | 900 (also 700 for large numerals) |
| Everything else | **JetBrains Mono** | 400, 500, 700 |

Fallback stacks:

- Display: `'Doto', 'JetBrains Mono', ui-monospace, monospace`
- Text: `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`

### 5.1 Type scale

| Token | Font | Size / line | Weight | Case | Use |
|---|---|---|---|---|---|
| `display-xl` | Doto | 216 / 0.9 | 900 | UPPER | Cover, splash |
| `display-l` | Doto | 160 / 0.92 | 900 | UPPER | Focus mode task title |
| `display-m` | Doto | 88 / 0.95 | 900 | UPPER | Screen headline ("6 THINGS.") |
| `display-s` | Doto | 44 / 1 | 900 | UPPER | Lockups, section titles |
| `display-xs` | Doto | 20 / 1 | 900 | UPPER | Sidebar wordmark |
| `numeral` | Doto | 96 / 1 | 900 | digits | Focus timer |
| `title` | Mono | 24 / 1.25 | 700 | Sentence | Panel titles |
| `task` | Mono | 18 / 1.35 | 500 (700 for NOW) | Sentence | Task titles |
| `body` | Mono | 15 / 1.5 | 400 | Sentence | Descriptions, helper text |
| `small` | Mono | 13 / 1.4 | 400 or 500 | Sentence | Times, meta |
| `label` | Mono | 12 / 1.3 | 500 | UPPER, +0.08 to 0.1em | Section labels, captions |
| `micro` | Mono | 11 / 1 | 700 | UPPER, +0.1em | Chips, keycaps |

Rules

- Doto is always uppercase and always big. Smallest allowed size is 20px. If it is not a headline or a number, it is not Doto.
- Headline letter-spacing is -0.02em. Everything in Mono keeps default tracking except uppercase labels.
- Left-align everything. No centred paragraphs.
- Headlines end with a full stop, and the stop is orange.
- Do not use italics, underlines (except links) or more than two weights in one component.
- Minimum text size anywhere: 11px for chips and keycaps, 12px for everything else.

---

## 6. Layout, spacing, shape

**Spacing scale (px):** 4, 8, 12, 16, 24, 32, 48, 64. Do not invent in-betweens.

**Borders.** Structure uses **2px Ink** (windows, panels, inputs, sidebar edge). Dividers between rows use **1.5px Dust**. Chips and keycaps use 1.5px.

**Radii (px):** chip and keycap 5 to 6, sidebar item 9, button 10, input 12, panel 14, window 18, app icon 22.5 percent of its side.

**Shadows.** None, with one exception: the keycap and button "press" shadow, `0 2px 0` in the element's own border colour. Pressed state moves the element down 2px and drops the shadow.

**Surfaces.** Flat. No gradients, no blur, no glass, no drop shadows on windows. The only texture allowed is the dot grid (faint dots, 32px cells, 10 percent Concrete on Ink) behind the Focus screen and the cover.

**Window (desktop).**

- Minimum window 960 x 640.
- Sidebar fixed at 250px, 2px Ink right border, 24px padding.
- Main column: 34px top and bottom padding, 44px left and right, content flows full width up to 960px of text.
- Window corners 18px, 2px Ink border when shown on a backdrop. In the real app use the OS window frame and keep the interior as specified.

---

## 7. Components

### 7.1 Task row

Height 62. Horizontal flex, 16px gap, bottom divider 1.5px Dust, no horizontal padding.

Order: checkbox, title (flex 1), optional state chip, list tag chip, time (right aligned, 54px wide).

- Checkbox: 26 x 26, 2px Ink border, radius 7. Done = Ink fill with a 16px dot-check inside (tip stays orange). Now = Orange fill.
- Title: `task` style. Truncate with an ellipsis, never wrap.
- Time: `small`. Show clock time today, weekday short name otherwise.

### 7.2 Chip

`micro` type, 3px 8px padding, 1.5px border, radius 6.

- Tag: outline Ink, text Ink. (LIST NAME)
- Now: Orange fill, Ink text, Ink border.
- Overdue: Ink fill, Orange text, no border, 4px 9px padding.
- Done tag: outline and text Muted.

### 7.3 Input (quick add)

Height 54, 2px Ink border, radius 12, 16px side padding, `body` size 15, placeholder in Muted. The right side shows an `ENTER` keycap. Placeholder copy: "Dump a task. Don't format it. Just dump it." One line. No label above. Focus: keep the border and add a 2px outline in Ink (Concrete in dark), offset 2px.

### 7.4 Buttons

Height 44, radius 10, 14px, weight 700, sentence case, 20px horizontal padding.

- Primary: Ink fill, Concrete text, `0 2px 0` Ink shadow.
- Do it now: Orange fill, Ink text, 2px Ink border, `0 2px 0` Ink shadow. **One per screen at most.**
- Secondary: transparent, 2px Ink border.
- Destructive: secondary style with the label "Obliterate". Never red.

### 7.5 Keycap

`micro` type, 1.5px border, radius 5 to 6, 2px 6px padding (4px 9px in Focus), shadow `0 2px 0` in border colour. Labels: ENTER, ESC, SPACE, CTRL K (show CMD K on macOS). Primary action keycap in Focus is Orange filled.

### 7.6 Progress

- **Dot meter** (Today header): six 14px circles, 8px gap. Done = Ink fill. Current = Orange fill with 2px Ink border. Remaining = 2px Ink outline. Label beside it: `1 / 6 DONE`.
- **Dot bar** (Focus): 24px cells, dot radius 55 percent of half-cell. Elapsed = Concrete, current = Orange, remaining = Concrete at 22 percent opacity. 50 cells for 25 minutes, one cell per 30 seconds.

### 7.7 Sidebar

250px wide. Brand lockup top (34px icon, 20px wordmark, 10px gap). Navigation items 38px high, 9px radius, 12px side padding, 4px gap. Active item: Ink fill, Concrete text. Counts on the right in `small`, Muted. Section label "LISTS" in `label` style. List items 34px high with a 9px square colour key (Ink, Dust, Muted only). Bottom: quick-add box with 2px Ink border, radius 12, "Dump a task" and a CTRL K keycap.

Navigation: **Today, Inbox, Next up, Someday, Done.** No other top-level items.

### 7.8 Icons

Use text and keycaps before icons. When an icon is unavoidable: 20px on a 24px grid, 2px stroke, square caps, mitred joins, no fills except state. Status glyphs (done, arrow, play) can be dot-built on the same 7 x 5 grid logic.

---

## 8. Screens (reference)

### Today

Left sidebar (7.7). Main column top to bottom:

1. Meta row: `TODAY / FRI 09 OCT` (label, Muted) left, `1 / 6 DONE` plus dot meter right.
2. Headline: `6 THINGS.` in `display-m`, orange full stop.
3. Sub line (16px): "Not 7. Not "a few". Six. Start with the orange one."
4. Quick-add input (7.3).
5. Task list (7.1), 2px Ink line on top. Order: the NOW task first, then by time, done tasks stay in place until the day ends, overdue last or pinned first when more than 2 days late.

### Focus

Always dark (Ink with faint dot grid). Left aligned column, vertically centred:

1. Orange dot plus `NOW` label (14px, 700, +0.14em, Orange).
2. Task title in `display-l`, orange full stop.
3. Line of copy in 18px Dust: "No tabs. No excuses. Twenty-five minutes."
4. Timer in `numeral`, label "LEFT OF 25:00".
5. Dot bar (7.6).
6. Keycap legend: SPACE Pause, ENTER Done (orange keycap), ESC Bail.
7. Footer: `THEN` plus the next task on the left, `TASK 1 OF 6` on the right.

---

## 9. Motion

Motion is quick, mechanical and honest. Nothing bounces.

| Token | Value |
|---|---|
| `fast` | 80ms |
| `base` | 140ms |
| `slow` | 240ms |
| `ease` | `cubic-bezier(0.2, 0, 0, 1)` |
| `dotStep` | 30ms per dot, `steps(1)` |

- **Complete a task:** the dot-check fills in dot by dot, seven steps of 30ms, tip last. The row text fades to Muted in `base`. The list closes the gap in `slow`.
- **Add a task:** the new row slides in from above in `base`, no overshoot.
- **Focus dot bar:** one dot advances every 30 seconds with a hard 80ms step, no tween.
- **Buttons and keycaps:** press moves down 2px in `fast`.
- **Reduced motion** (`prefers-reduced-motion`): replace all movement with a 80ms opacity change. Keep the dot-check but show it at once.
- No confetti, no spring physics, no parallax, no looping decorative animation.

Sound is optional and off by default. If added: one short mechanical click on completion. No jingles.

---

## 10. Voice and microcopy

### 10.1 Voice in three words

**Blunt. Fast. Fair.**

We are the friend who says "you've been staring at that for 40 minutes, just send it." We push at the procrastination. Never at the person.

### 10.2 Rules

1. Say it in as few words as possible. Buttons: 1 to 3 words. Messages: 1 to 2 short sentences.
2. Verbs first. "Dump it." "Do it now." "Bail."
3. Sentence case in the UI. Capitals only come from Doto headlines and labels via styling, never typed in capitals.
4. No exclamation marks. No emoji. No "Oops". No "Sorry for the inconvenience."
5. Dry humour, not jokes. One joke per screen at most.
6. Be exact: numbers beat adjectives. "3 things due today. Not 4. Three."
7. **Mild swearing** ("shit") is allowed in onboarding and marketing only. Never in errors, billing, delete confirmations, notifications, or anything on a list the user might have marked sensitive.
8. **Never mock a failure, never shame a missed day, never blame the user for a bug.** Errors are our fault and we say so.
9. Streaks and overdue messages state facts. They do not guilt. "5 days straight. Don't get cocky." is fine. "You failed again." is not.

### 10.3 Vocabulary

| Concept | We say | We never say |
|---|---|---|
| Add a task | Dump | Create, Add new item |
| Complete | Done | Finish, Mark as complete |
| Delete forever | Obliterate | Remove permanently |
| Snooze | Later | Remind me |
| Leave focus | Bail | Exit session |
| Tasks (plural, headline) | Things | Items, To-dos |
| Start focus | Do it now | Begin session |

### 10.4 Copy bank

| Where | Line |
|---|---|
| Onboarding | Welcome. Let's get your shit done. |
| Empty today | Nothing to do. Suspicious. |
| Empty inbox | Inbox zero. Don't look smug. |
| Quick-add placeholder | Dump a task. Don't format it. Just dump it. |
| Add button | Dump it |
| Complete | Done. Next. |
| Delete confirm button | Obliterate |
| After delete | Gone. Like it never happened. |
| Overdue | Due 3 days ago. Just saying. |
| Snooze repeat (4+) | Snoozed 4 times. Be honest. |
| Streak | 5 days straight. Don't get cocky. |
| Notification, due today | 3 things due today. Not 4. Three. |
| Notification, now | Send the invoice. Now. |
| Focus start | No tabs. No excuses. Twenty-five minutes. |
| Focus done | Done. That wasn't so hard. |
| Focus bail | Bailed. It'll still be here. |
| Error, generic | That broke. Our fault. Retrying. |
| Error, offline | No connection. Your tasks are safe. Keep going. |
| Sync done | Synced. |
| Update available | New version. Restart when you're ready. |

### 10.5 Taglines

- Your list. Your problem. Fix it.
- Get it done.
- Less planning. More done.
- Stop organising. Start finishing.
- A to-do app that doesn't ask how you feel.

### 10.6 Localisation

Translate the attitude, not the words. Keep lines short and keep the humour dry. Check mild swearing against the local register before using it. Dates and times follow the user's locale (24h or 12h) and weekday names stay short.

---

## 11. Accessibility

- Text contrast follows section 4.4. Orange is never used for text on Concrete.
- Never rely on colour alone: every state has a label or a shape (the NOW and OVERDUE chips contain words; done has a check).
- Focus is always visible: 2px outline, offset 2px, Ink on light and Concrete on dark. Orange is not used for focus because it fails 3:1 on Concrete.
- Everything reachable and operable by keyboard. Quick add is CTRL/CMD K. Tasks: arrows to move, Space to toggle, Enter to open, E to edit.
- Hit targets at least 32 x 32 on desktop (the checkbox sits in a 44px high row).
- Respect reduced motion and system dark mode.

---

## 12. Implementation notes for the app

1. Import `tokens.css` once at the root. Build components from the semantic variables (`--gid-bg`, `--gid-text`, `--gid-accent`...), not from raw hex values.
2. Set `data-theme="dark"` on the root to force dark. With no attribute, follow `prefers-color-scheme`.
3. Load Doto and JetBrains Mono from local files bundled with the app. Declare `font-display: swap`.
4. Use `JetBrains Mono` for every input, menu and system-level dialog the framework lets you style.
5. Draw the dot-check as SVG (see `logo/`) or as seven positioned elements. Do not use an icon font tick.
6. Dot grids and dot bars are CSS radial-gradients or repeating SVG patterns, not images.
7. Keep a single `Accent` component for the NOW state so orange stays rare. A lint rule or review check: if a screen has more than one orange element besides the wordmark stop, justify it.
8. Window chrome: use the native frame. Match the interior to this manual.
9. Tray and dock icon: `app-icon.svg` rendered at platform sizes (16, 32, 64, 128, 256, 512, 1024). Under 24px use the solid-dots-only version.

### Quick checklist before shipping a screen

- [ ] Only Concrete, Ink, Dust, Muted, Slab, Orange used
- [ ] Orange appears in one place with meaning "do it now" (plus the wordmark stop)
- [ ] Headlines in Doto, caps, ending in an orange full stop
- [ ] Everything else in JetBrains Mono, left-aligned
- [ ] 2px structure borders, 1.5px dividers, no shadows (except keycaps)
- [ ] Copy is short, verb-first, and never shames the user
- [ ] Keyboard path exists for every action
- [ ] Dark mode checked

---

## 13. Open decisions

These are intentionally left for the owner:

- Final orange value (`#FF4A1C` is the proposal; any change must keep at least 5:1 against Ink).
- Whether Loud and Paper icon skins are user-selectable.
- Whether the 25-minute focus length is configurable (recommended: yes, default 25).
- Whether to ship the optional completion sound.
- Trademark and domain checks for the name before public launch.

---

## 14. Files in this kit

| File | Purpose |
|---|---|
| `BRAND-MANUAL.md` | This document |
| `tokens.json` | All design tokens, machine readable |
| `tokens.css` | CSS custom properties with light and dark themes |
| `logo/mark-on-dark.svg` | Mark for dark backgrounds |
| `logo/mark-on-light.svg` | Mark for light backgrounds |
| `logo/mark-on-orange.svg` | Mark for orange backgrounds |
| `logo/app-icon.svg` | Default app icon, 512 x 512 |
