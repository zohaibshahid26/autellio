# Autellio.ai — Design System

> This file covers what the product looks and feels like. Built with the `frontend-design` skill; every UI change goes through that skill and this file.
>
> - Behavior and data come from `SPEC.md`, `ARCHITECTURE.md`, and `AGENTS.md`.
> - Exact disclaimer and verdict copy comes from `DATA_AND_SAFETY.md` §4. Never reword it in components.

---

## 1. Subject, audience, job

- **Subject:** a field-quality investigation of a vehicle's public complaint and recall record.
- **Audience:** risk analysts at marketplaces, insurers, and lenders, plus quality engineers at carmakers and suppliers. Hackathon judges watch the same screen.
- **Primary job:** make one investigation legible and trustworthy in 60 seconds. Show what the agents did, what the code computed, what the skeptic doubted, and the verdict, with proof one click away.

The vernacular we borrow from is the **quality-engineering paper trail**:
- inspection hold tags;
- routing sheets that list operations in order;
- reviewers' red-pencil markups in a drawing's margin;
- the dashboard telltale colors every driver already reads.

None of it is decoration. Each borrowed form maps to a real function in the product.

---

## 2. Design plan, and what I changed after reviewing it

**First draft:** a dark "cockpit" dashboard, IBM Plex Sans, a cyan accent, and rounded stat cards.

**After review against the brief, I rejected it.** It is the generic dark-with-one-accent look plus the SaaS card kit, and it would fit any analytics product.

**The revised plan:**
- **Palette:** a cool drafting-vellum page with ink-blue text. Color appears only where it carries meaning: dashboard telltale amber and red, which drivers already understand. No cream, no black, no gradient.
- **Type:** Barlow, a typeface drawn from California highway and license-plate lettering, so it is rooted in the vehicle world. It replaces IBM Plex Sans, the predictable "engineering" pick.
- **The one bold element:** the **Verdict Tag**, a quality-hold hang tag with a punched eyelet. It is the only saturated object on screen. Everything else stays quiet.
- **Structure:** sheets and rules, not cards. The trace is a numbered routing sheet, because it really is a sequence of 15 operations. Skeptic objections sit as margin markups next to the claims they target, instead of in a separate generic "alerts" box.

---

## 3. Color tokens

Defined once as CSS variables in `src/app/globals.css` under Tailwind 4 `@theme`. Verify the `@theme` syntax in `node_modules/tailwindcss` docs in Phase 5. Light theme only, a deliberate choice for the paper metaphor.

| Token | Hex | Role |
|---|---|---|
| `--color-vellum` | `#EDF0F2` | Page background (cool drafting vellum) |
| `--color-sheet` | `#FBFCFC` | Working surfaces: case file, trace sheet, tables |
| `--color-rule` | `#C9D1D8` | Dividers, table rules, input borders |
| `--color-ink` | `#15212C` | Primary text, headings, numbers |
| `--color-graphite` | `#52606D` | Secondary text, captions, axis labels |
| `--color-chassis` | `#1D4E89` | The only interactive color: links, primary button, focus ring, selected rows |
| `--color-chassis-tint` | `#E3EBF5` | Selected or highlighted rows, ledger highlight |
| `--color-telltale-amber` | `#F2B53A` | Fill for the `WATCH` tag and flagged-check markers |
| `--color-amber-ink` | `#8A5300` | Amber used as text on light surfaces (≥ 4.5:1 on sheet) |
| `--color-telltale-red` | `#B8352B` | Fill for the `WARRANTS_ENGINEERING_REVIEW` tag; skeptic `high` markers |
| `--color-redpencil` | `#A3302A` | Skeptic markup text and rules (≥ 4.5:1 on sheet) |
| `--color-steel` | `#D5DCE2` | Fill for the `INSUFFICIENT_EVIDENCE` tag; skipped steps |
| `--color-pass` | `#2F6B3F` | Gate pass marks only (small glyphs and text), never fills |

### Rules
- **Status is never shown by color alone.** Every status color is paired with a shape and a word: ▲ flagged, ○ not flagged, – skipped, ✕ gate failed, ✓ gate passed.
- **No gradients, no glows, no tinted shadows.** Elevation is a `1px` rule plus a hairline shadow (`0 1px 0 rgba(21,33,44,.06)`), used only on the sticky trace sheet and the tag.
- **Red is reserved** for the review verdict and `high` skeptic objections. It never appears on buttons or errors. Errors use ink text with a graphite rule, and their words carry the message.

---

## 4. Typography

| Role | Face | Weight / settings | Use |
|---|---|---|---|
| Display and headings | **Barlow Semi Condensed** | 600, `letter-spacing: -0.01em` | Hero, section headings, tag verdict text |
| Body and UI | **Barlow** | 400 / 500 | Paragraphs, table text, buttons, labels |
| Identifiers and meters | **IBM Plex Mono** | 450, `font-feature-settings: "zero"` | ODI numbers, campaign numbers, ledger ids (`E-001`), cap meters, cost |
| Counts in prose and tables | Barlow with `font-variant-numeric: tabular-nums` | — | Every count, date, and year |

### Loading and fallbacks
- Load all three faces with `next/font/google`, self-hosted at build time, with no runtime requests to Google. Use `display: swap` and subset `latin`.
- **Tabular figures, verified in Phase 0 (2026-11-28):**
  - Barlow 400 and Barlow Semi Condensed 600 both ship the OpenType `tnum` feature. This holds for the full TTF and for the latin WOFF2 subset that `next/font/google` downloads.
  - Barlow has no `lnum`/`onum` features because its figures are lining by default, so `lining-nums` isn't needed.
  - The IBM Plex Mono fallback for numeric columns is therefore unnecessary. Keep it only as a contingency if a P5 screenshot shows misaligned columns.

### Type scale
Ratio 1.25, base 16 px. Leading follows *The Elements of Typographic Style*: tighter on display, 1.5 on body.

| Step | Size / line height | Use |
|---|---|---|
| `display` | 48 / 52 px | Landing headline only |
| `h1` | 32 / 38 | Case title ("2022 Ford Escape, fuel system") |
| `h2` | 24 / 30 | Panel headings |
| `h3` | 19 / 26 | Check names, ledger section |
| `body` | 16 / 24 | Default |
| `small` | 14 / 20 | Captions, table secondary, disclaimers |
| `micro` | 12 / 16 | Axis ticks and meter units only. Never used for content people must read. |

### Rules
- **Sentence case everywhere.** No all-caps labels, no tracked-out eyebrows, no single highlighted word in a headline.
- **Line length:** at most 72 characters for prose (`max-width: 68ch`). Tables may be wider.
- **Monospace is only for codes people might copy or compare:** ODI numbers, campaign ids, ledger ids, and meter readouts. Labels are never mono.

---

## 5. Layout

### Grid and spacing
- **Spacing scale:** a 4-px base unit, with steps 4, 8, 12, 16, 24, 32, 48, 72.
- **Content width:** 1,280 px maximum, with 32 px gutters. Everything is left-aligned. The only centered text is the verdict word inside the tag.
- **Radius depends on the object:**
  - 0 for tables and rules;
  - 4 px for sheets and inputs;
  - 6 px for buttons;
  - the tag has its own shape (§6.4).

### Landing page (`/`)
```
┌──────────────────────────────────────────────────────────────────────────┐
│ Autellio                                              About   GitHub     │
├──────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  Did the recall                      ┌───────────────┐                   │
│  fix hold?                           │ ◯  Watch      │  ← live sample tag│
│                                      │  2022 Escape  │    from preset 1  │
│  Autellio investigates public NHTSA  │  Fuel system  │    (static render)│
│  complaints and recalls: where a     └───────────────┘                   │
│  recall missed, whether the fix                                          │
│  held, and which signals are real.                                       │
│                                                                          │
│  Open a case                                                             │
│  ┌────────────────────────────────────────────────────────────────────┐  │
│  │ Vehicle              Component    Complaints  Recalls   [Open case]│  │
│  │ 2022 Ford Escape     Fuel         244         19        [Open case]│  │
│  │ …preset 2…                                              [Open case]│  │
│  │ …preset 3 (control)…                                    [Open case]│  │
│  └────────────────────────────────────────────────────────────────────┘  │
│  How it works: three short paragraphs (agents choose, code counts,       │
│  skeptic doubts), no icons                                               │
├──────────────────────────────────────────────────────────────────────────┤
│ ATTRIBUTION · NOT_AFFILIATED · NOT_ADVICE (exact copy, small)            │
└──────────────────────────────────────────────────────────────────────────┘
```
- **Hero:** the headline is the product's signature question, set in Barlow Semi Condensed 48 px, broken onto two lines on purpose. Next to it sits a real, static Verdict Tag rendered from preset 1's recorded case file, not an illustration. The first thing a visitor sees is the actual output.
- **Presets:** a docket table, not cards. Counts come from the snapshot metadata and use tabular figures. The control vehicle's row reads "Control case" in graphite.

### Case workspace (`/case/[presetId]`)
At 1,280 px and wider, a two-column layout:

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ← All cases   2022 Ford Escape, fuel system      [Replay ($0) | Live]    │
│                                                  [Run investigation]     │
├────────────────────────┬─────────────────────────────────────────────────┤
│ ROUTING SHEET (sticky) │  CASE FILE                                      │
│ 360 px                 │  ┌─ Verdict Tag ─┐  Buyer summary (1 sentence)  │
│  1 Gate live run   ✓   │  └───────────────┘  NO_RATES caveat             │
│  2 Load base data  ✓   │                                                 │
│  3 Overview        ✓   │  Checks:  Recall coverage | After the fix |     │
│  4 Plan  (Inv.)    ●   │           Signal shape          (3 columns)     │
│  5 Read  (Reader)  …   │                                                 │
│  …                     │  Timeline (full width)                          │
│ 15 Done                │                                                 │
│                        │  Brief claims             │ Skeptic margin      │
│ Budget meter           │  ¶ claim + ref chips      │ ▲ high: …           │
│  calls  4/12           │  ¶ claim + ref chips      │ ○ low: …            │
│  tokens 21,400/80,000  │                           │                     │
│  cost   $0.00 (replay) │  Evidence ledger (table)                        │
│                        │  [Download case file (JSON)]                    │
└────────────────────────┴─────────────────────────────────────────────────┘
│ ATTRIBUTION · UNVERIFIED · NOT_AFFILIATED · NOT_ADVICE                   │
```

### Responsive rules
- **768–1279 px:** one column. The routing sheet collapses into a horizontal progress strip (step n of 15 plus the current step name) that expands into the full list. The skeptic margin moves under each claim.
- **Below 768 px:** readable stacked layout, as the quality floor. Tables scroll horizontally inside their sheet, and the tag scales to 100% width.

---

## 6. Components and states

### 6.1 Preset row (landing)
- **Contents:** vehicle (h3 weight), component group (plain-English name), complaints and recalls (tabular), and an **Open case** button.
- **States:**

  | State | Treatment |
  |---|---|
  | default | — |
  | hover | row background `chassis-tint`, with no motion |
  | focus-visible | 2 px `chassis` ring, 2 px offset |
  | replay missing | row hidden at build time, never shown broken |

### 6.2 Mode switch (case header)
- **Form:** a segmented control with two options:
  - **Replay ($0)**, the default;
  - **Live**.
- **Helper line under the control:**
  - Replay: "Plays a recorded investigation. Costs nothing."
  - Live: "Runs the agents now. Uses about {estimate} of the shared budget."
- **When `liveEnabled = false`** (from `/api/health`):
  - The Live segment is shown disabled: graphite text, `aria-disabled="true"`, not focus-trapped.
  - A permanent line replaces the helper: "Live runs are switched off to protect the shared budget. Replays show the same investigation."
  - There is no tooltip-only explanation.
- **When the live slots are full (429):** "Two live runs are already going. Try again in a moment, or watch the recorded run."
- **Primary button:**
  - Replay mode: **Play investigation**.
  - Live mode: **Run investigation**.
  - While a run is active it becomes **Stop** (it aborts the request). The same verbs are used everywhere, so the trace says "Investigation stopped".

### 6.3 Routing sheet (trace panel, 15 steps)
- **Rows:** one row per orchestrator state **S1–S15**. S0 validation is instant and isn't shown. Each row shows the step number (a true sequence, so numbering is justified), the step name, the actor, and a status glyph.
- **Step names** (plain language):

  | # | Name | # | Name | # | Name |
  |---|---|---|---|---|---|
  | 1 | Check live access | 6 | Compute checks, round 1 | 11 | Skeptic review |
  | 2 | Load complaint data | 7 | Choose what to check next | 12 | Revise brief |
  | 3 | Count by component | 8 | Compute checks, round 2 | 13 | Skeptic recheck |
  | 4 | Plan the investigation | 9 | Draft cited brief | 14 | Set verdict |
  | 5 | Read complaints | 10 | Check evidence gates | 15 | Done |

- **Actor marker:** a small text label, not an avatar: "Code", "Investigator", "Reader", "Skeptic". Agent steps get a 3 px left rule:
  - Investigator: `ink`
  - Reader: `graphite`
  - Skeptic: `redpencil`
- **Row states:**

  | State | Glyph | Treatment |
  |---|---|---|
  | pending | · | graphite text |
  | running | ● | ink text, pulsing glyph (see motion) |
  | done | ✓ | ink text |
  | skipped (cap or shedding) | – | steel background, reason inline, e.g. "Skipped: call limit reached" |
  | failed | ✕ | ink text, reason inline, link to replay |

- **Expanded row** (click, or Enter): child lines for each `tool.call` and `tool.result` pair, `pivot.decision`, and `gate.result`.
  - Tool lines show the tool name in mono, the arguments, and the result summary.
  - Gate lines show ✓ or ✕, the gate name in plain words (e.g. "Numbers match evidence"), and the subject.
  - The running row auto-expands. Completed rows collapse unless the user opened them.
- **Pivot decision display:** the chosen options appear as a short list with the code-written `why`. Declined options are listed in graphite. This makes the agentic choice legible.
- **Live region:** `aria-live="polite"`, which announces only step transitions, never every event.

### 6.4 Verdict Tag (the one bold element)
- **Shape:** a hang tag about 280 × 132 px.
  - Left end cut at 45° corners, with a 14 px punched eyelet circle that shows the page color through it.
  - Right edge has a perforation: a dashed rule 12 px from the edge.
  - Built as an inline SVG outline with HTML content inside, for accessibility.
- **Fills and text:**

  | Verdict | Fill | Text color | Verdict word |
  |---|---|---|---|
  | `WARRANTS_ENGINEERING_REVIEW` | `telltale-red` | `#FFFFFF` | "Warrants engineering review" |
  | `WATCH` | `telltale-amber` | `ink` | "Watch" |
  | `INSUFFICIENT_EVIDENCE` | `steel` | `ink` | "Insufficient evidence" |
  | pending (before the verdict event) | sheet fill, dashed `rule` outline | graphite | "Verdict pending" |

  The verdict word is set in Barlow Semi Condensed 600 at 24 px.
- **Tag body:**
  - The vehicle and group.
  - A sub-label (`DATA_AND_SAFETY` §4 copy).
  - "Lowered by Skeptic" with the objection ids, if `downgradedBy` is non-empty.
- **Next to the tag:**
  - the buyer summary;
  - the `NO_RATES` caveat in `small` ink, always visible and never collapsed;
  - "Data snapshot {date}".

### 6.5 Check panels (A, B, C)
- **Layout:** three equal columns on one sheet, separated by vertical rules. They are not three cards.
- **Plain names:**
  - A: "Recall coverage"
  - B: "After the fix"
  - C: "Signal shape"
- **Each panel contains:**
  - The status line: ▲ amber-ink "Flagged", ○ graphite "Not flagged", – "Not run", or "No data".
  - The code label (e.g. "Uncovered year: 2021").
  - 2–4 key numbers in tabular 24 px, each with its plain label and a ledger chip.
  - The thresholds, in a collapsible line "How this is decided", which shows the constants used.
- **Panel B** always shows the `REMEDY_PROXY` caveat. B2 quotes appear as block quotes in Barlow italic 15 px, with ODI chips. They're labeled "Owner's words (verified quote)".
- **Multiple vehicles:** when more than one vehicle was examined, each panel shows a compact table with one row per vehicle, and the base vehicle first.

### 6.6 Timeline
- **Chart:**
  - Monthly complaint counts for the focus group, as vertical bars in `ink` at 70% opacity.
  - The X axis shows months, with year labels.
  - Hand-built SVG, with no chart library.
- **Overlays:**
  - Recall report dates: a vertical rule plus the campaign id in mono 12 px.
  - Remedy-available dates: a dashed rule with the label "Remedy est."
  - The spike window, if any: a band shaded `telltale-amber` at 20% opacity, labeled "Busiest 6 weeks".
- **Interaction:** hovering or focusing a bar shows the month and count. Clicking a bar filters the ledger to that month's complaints.
- **Accessibility:** a visually hidden data table with the same values; the toggle "Show as table" reveals it.

### 6.7 Brief claims + Skeptic margin
- **Claims:** a numbered list (the brief has an order). Each claim is body text followed by ledger chips (`E-014`, mono, `chassis` outline, 4 px radius).
- **Clicking a chip or a claim:**
  - highlights the matching ledger rows (`chassis-tint`);
  - scrolls the ledger into view;
  - moves focus to it.
- **Skeptic margin:** objections sit in a right-hand 280 px column, aligned to the first claim each one targets.
  - A 2 px `redpencil` left rule.
  - The severity word with a glyph: ▲ high, ◆ medium, ○ low.
  - The objection text in `redpencil`.
  - Status: "Resolved after revision" (✓ graphite) or "Unresolved".
  - Objections that target checks rather than claims are listed at the top of the margin.
- **Dropped claims:** a collapsed line "Removed by evidence checks ({n})" expands to show each dropped claim with the gate that removed it. Showing this is part of the trust story.
- **Revision:** after a revision, a small line above the list reads "Revised once after Skeptic review", and a toggle shows the claims before and after.

### 6.8 Evidence ledger
- **Table columns:**

  | Column | Content |
  |---|---|
  | id | `E-001`, mono |
  | What it measures | `label` |
  | Value | tabular, right-aligned |
  | Sources | up to 3 ODI or campaign chips, then "+{n} more" |
  | Computed by | `producedBy`, graphite |

- **ODI chip:** opens an excerpt drawer from the right, 420 px wide, containing:
  - the redacted excerpt (≤ 600 chars);
  - the `REDACTED` note;
  - incident flags;
  - filing date;
  - "View on NHTSA", an external link to the NHTSA complaint search with the ODI number. Verify the URL pattern in Phase 5, otherwise link to nhtsa.gov.
- **Campaign chip:** opens the recall's component path, summary, remedy, and report date.
- **States:**

  | State | Treatment |
  |---|---|
  | empty (before checks) | "Evidence appears here as the code computes each check." |
  | filtered | "Showing {n} of {m}, clear filter" |

### 6.9 Budget meter
- **Location:** the bottom of the routing sheet.
- **Rows:** three rows in mono:
  - calls `n/12`
  - tokens `n/80,000`
  - cost `$0.00`
- **Bars:** each row has a thin 4 px bar in `ink`, which switches to `amber-ink` at 80% of the limit.
- **When a cap is hit:** the row reads "Limit reached", and the affected step shows as skipped.
- **In replay:** cost reads "$0.00 (recorded run: ${x})".

### 6.10 JSON export
- **Button:** a secondary button (outline `chassis`) labeled **Download case file (JSON)**, at the end of the case file.
- **Before `run.completed`:** disabled, with the helper "Available when the investigation finishes."
- **Filename:** `autellio-{caseId}.json`, a client-side download of the `CaseFile`.

### 6.11 System states
- **Loading the case page:** the case sheet renders immediately with the tag in its pending state and all 15 trace rows pending. There's no full-page spinner and no skeleton shimmer.
- **Error card:** sheet surface with a graphite rule. Copy pattern: what happened, then what to do.
  - Example: "The live run stopped: the shared model service didn't respond. Play the recorded investigation instead."
  - One button: **Play investigation**.
  - Never apologetic, never a stack trace.
- **Data unavailable:** "NHTSA data for this vehicle isn't available right now. Recorded cases still work."
- **Stopped by user:** "Investigation stopped. Results so far are shown below."
- **Footer:** shows `ATTRIBUTION` (with the snapshot date), `NOT_AFFILIATED`, and `NOT_ADVICE` on every page. The case view adds `UNVERIFIED` above the ledger. The copy is exact.

---

### 6.12 Craft pass before Phase 6 (2026-11-29)
These changes came from a screenshot audit of the finished replays. Where they differ from §6.2–6.8, this section wins.

- **Reading order:** verdict, then **Skeptic review**, then checks, timeline, cited brief, ledger. The story a judge needs (verdict → why it was lowered → evidence) reads top to bottom.
- **Skeptic review sheet (`SkepticReview`):**
  - A sheet of its own, right under the verdict, replacing the stacked margin notes.
  - **Why:** objections usually target the *draft* brief's claim ids (C1…), while the revised brief uses new ids (R1…). Under the old layout, every objection fell to the top of the margin and pushed the claims a screen down.
  - **Contents:** a summary line ("6 objections (4 medium, 2 low). 4 lowered the verdict."), then objections ordered high → medium → low in two columns.
  - **Each objection:** severity glyph and word in `redpencil`, the id, "Lowered the verdict" when it is in `downgradedBy`, the text in `ink`, and a target line ("On draft claims C3, C4. Unresolved").
  - **Color:** red stays on the severity marker and left rule. A `high` objection gets a `telltale-red` rule; others get a lighter `redpencil` rule. Objection text is `ink` for readability, which supersedes §6.7.
- **Cited brief:**
  - Each claim's text is a button that selects all of its ledger refs. Its `aria-pressed` state uses a `chassis-tint` fill.
  - Each chip selects only its own entry. Selecting the same evidence again clears the selection.
  - Margin notes appear only when an objection targets a surviving claim.
- **Check panels:**
  - Key numbers are spec-sheet rows (label left, tabular value right, chip below) between hairline rules, not stacked stat tiles.
  - A flagged panel carries a 3 px `amber-ink` rule on its top edge, plus ▲ and "Flagged".
  - Other vehicles are a list (vehicle on one line, status below), so names never wrap mid-word.
- **Evidence ledger:**
  - A "Focus component / All entries" switch. Focus, the default, hides overview counts for other component groups; everything a check produced stays.
  - Rows are grouped under section rows (Overview counts, Recall coverage, After the fix, Signal shape, Verified owner quotes).
  - "Computed by" moves under the label as a mono line, so the label column gets the width. Quotes show under the label.
  - Chips sit in one row, and rows get a light hover tint.
- **Chips:** 13 px Plex Mono, never the 12 px `micro` step. They have a selected state (`aria-pressed`).
- **Replay speed:** a 1× / 2× / 4× segmented control that matches the Replay / Live switch, instead of a native select.
- **Routing sheet:** `self-start`, so it is only as tall as its content and stays sticky at ≥ 1280 px. No more empty full-height column.
- **Drawer:** slides in over 160 ms (`translateX` 24 px → 0, with fade), which answers the click. It is instant under reduced motion.

### 6.13 Product overhaul (2026-11-29)
Goal: the case page should read as one finished engineering document, not a stack of panels. Where this section differs from §5 and §6.1–6.12, it wins.

- **Page:** a faint 24 px drafting grid on the vellum (rule color at 32%, set in `globals.css`). It is the drawing board under the sheets. There are still no gradients or glows.
- **Wordmark:** the hang tag with its eyelet as a 22 × 14 inline SVG before "Autellio". It is the same object as the Verdict Tag. The header nav is Cases, How it works, and NHTSA recalls.
- **Case title block:** the case header is modeled on the title block of an engineering drawing.
  - It has an ink outline and field cells: vehicle and component; case file (the `caseId`, or "Not run yet"); data snapshot; and status (a `VerdictChip` plus the run status, which counts steps while running).
  - A control strip below the cells holds the mode and speed switches, the recorded date, and the primary button. The button reads "Play investigation again" once a run has finished.
- **One case file document:**
  - The right column is a single sheet (`article`) with numbered sections: 1 Verdict, 2 Skeptic review, 3 Checks, 4 Complaints over time, 5 Cited brief, 6 Evidence ledger.
  - The numbers are justified because this is the case file's reading order.
  - Sections are separated by full-width rules (`CaseSection`), not separate boxes. Each section's heading id is `{id}-heading`.
- **Section index:** a sticky row of section links at the top of the document, with scrollspy (`aria-current="location"`, ink fill).
- **Findings strip:** under the verdict, four linked cells: Recall coverage, After the fix, Signal shape, and Skeptic review. Each shows a glyph and word, plus one detail line, so the whole case scans in one line.
- **Idle and running:**
  - Before a run, the document shows the pending tag and a two-column list of what the case file will contain.
  - While running, it shows "Now: {current step}" in a polite live region. Empty placeholder panels are gone.
- **Export:** after a download, the line next to the button confirms it: "Downloaded autellio-{caseId}.json."
- **Docket:** the landing table adds a Recorded verdict column with a `VerdictChip` and the Skeptic objection count.
- **VerdictChip:** a small hang-tag shape (clip-path point plus a sheet-colored eyelet dot). It uses the tag's fills, and the verdict word always travels with the color.
- **Timeline:** recall campaign labels and the busiest-window label step down into up to three rows when they would collide. The caption is `small`, not `micro`.
- **Interaction floor** (rules from the ui-ux-pro-max published guidance, applied by hand; its scripts were not installed):
  - A pointer cursor on every enabled control.
  - On coarse pointers, a minimum height of 44 px for primary controls and 32 px for chips.
  - 100–160 ms color transitions on interactive elements.
  - No color-only meaning.
  - Reflow checked at 390, 1024, and 1440 px.

### 6.14 Landing page for business readers (2026-11-29)
The evaluators are upper management, so the landing page answers "what is this, who is it for, does it work" before anything technical. Where this differs from §5's landing wireframe, this section wins.

- **Hero:**
  - Left: the question, two sentences on what the app does and who it is for, the primary button "Watch an investigation" (opens the Escape case with `?play=1`, which starts the replay once), and "Browse the cases".
  - Right: a real result, not an illustration. The recorded Escape case file's Verdict Tag, its buyer summary, and the four findings cells.
- **Who uses the answer:** a table (who, the question they ask, what Autellio gives them) from SPEC §3.
- **Open a case:** the docket, with each case's one-line question under the vehicle name.
- **How an investigation runs:** the seven steps in execution order, with the actor rule colors of the routing sheet. Numbered because it is a sequence.
- **Why you can trust the answer:** four short statements: code counts, claims are cited, the Skeptic only lowers, limits are stated.
- **Anti-slop pass (vectorlab `anti-slop` skill):** no gradients, no blur (the section index's blur was removed), no illustration, no decorative pills, and no template copy ("AI-powered", arrows, middle dots, all caps).

### 6.15 Key moments (2026-11-29)
- **What it is:** a numbered list of the run's agentic story in plain lines, built by `keyMoments()` in `src/lib/client/runView.ts` from the folded events. It uses no model text and no new events, and is unit-tested against all three replays.
- **The moments:** the plan, the Reader's verified quotes, the pivot (vehicles chosen and options passed on), the evidence gates, the Skeptic's objections by severity, the revision, and the verdict. The verdict line says when the checks alone supported a higher verdict and the Skeptic lowered it.
- **While running:** "So far", in a polite live region, in place of the contents list.
- **After the run:** "How this verdict was reached", under the findings strip.
- **Each line:** carries its actor (Investigator, Reader, Code, Skeptic) with the routing sheet's rule color. On phones the actor sits above the text.
- **Title block status while running:** shortened to "Playing, step n of 15" so it never truncates.

### 6.16 Hallmark Floor pass (2026-11-29)
The `nutlope/hallmark` skill was not installed: it ships Node scripts and an edit-time hook. Its published Floor rules were applied by hand:

- **Root overflow:** `overflow-x: clip` on html and body (never `hidden`, never `100vw`).
- **Colors:** every color goes through a token. The last raw `rgb()` values in the Verdict Tag and the hairline shadow became `color-mix` on `--color-ink`.
- **No decorative status dots:** the dot was removed from `VerdictChip`. The tag's point shape carries the metaphor.
- **Landing copy:**
  - the hero headline is 5 words;
  - the hero sentence is 10 words;
  - the primary action is visible at 1280 × 800 without scrolling;
  - the page has 449 words (the limit is 450);
  - there are 6 sections, including the footer.
- **Already compliant:**
  - no `transition: all`, and no animated width, height, top or left;
  - no italic word inside a heading;
  - instant `:focus-visible`, and a reduced-motion fallback;
  - no eyebrows, tracked capitals, middle-dot strings or arrows;
  - no invented metrics;
  - no card inside a card;
  - `minmax(0,1fr)` tracks.

### 6.17 Plain language and the Summary view (2026-11-29)
The audience includes car buyers and non-technical evaluators, so the case page answers in everyday words first. Where this section differs from §6.2–6.16, it wins. Verdict labels and the §4 disclaimers keep their exact wording.

- **Three questions** replace the check names everywhere a reader sees them:
  - "Does a recall cover the problem?"
  - "Did the recall fix work?"
  - "Is it a lasting problem or a short burst?"
- **Plain answers:** `plainAnswers()` in `src/lib/client/plainAnswers.ts` turns each code-computed check into a short answer (for example "Yes", "Complaints continue", "Lasting", "Too few to tell") and one sentence.
  - Every number in the sentence comes from that check's numbers. A unit test enforces this and bans causal, defect, failure and percent wording.
  - Tone glyphs: ▲ amber-ink for concern, ○ ink for reassuring, – graphite for unknown. The word always travels with the glyph.
- **Renamed sections:**

  | Before | After |
  |---|---|
  | Verdict | The answer |
  | Skeptic review | Second opinion |
  | Checks | The three questions |
  | Cited brief | What we found |
  | Evidence ledger | Sources |
  | Routing sheet | What the agents did |

- **Renamed controls and meters:**
  - Step names use plain verbs, for example "Check claims against sources" and "Pick other cars to compare".
  - The mode switch reads "Recorded (free)" and "Live run".
  - The budget meter's first row reads "AI calls".
- **Doubt words:** Skeptic severities read "Serious doubt" (high), "Moderate doubt" (medium) and "Minor caveat" (low). Each objection kind has one plain sentence (`DOUBT_KIND`). The agent's exact words stay one click away in a disclosure.
- **The tag** says "Lowered by the second opinion", with no objection ids.
- **Summary view** is the default on a finished case:
  - the answer, with a "What this means for you" box (buyer summary plus a link to nhtsa.gov recalls);
  - "Three questions, answered", with the REMEDY_PROXY note under question 2 when a fix exists;
  - the second opinion: a summary line and up to three doubts, one per kind;
  - "How this verdict was reached" (key moments);
  - "Where this comes from", with the UNVERIFIED copy, "Open the full investigation", and the JSON export.
- **Every "See…" link** switches to Full investigation and scrolls to that section.
- **Full investigation** keeps the numbered document (§6.13), now under the renamed sections.
- **Glossary:** `Term` gives a short definition for NHTSA, complaint, recall, fix and second opinion. It opens on hover, focus or tap and closes on Esc or moving away. The definition is the button's accessible description.
- **NHTSA everywhere (2026-11-30):** every visible "NHTSA" carries the glossary tooltip. Code-written strings use `NhtsaText`, which wraps each occurrence. Links (header and footer "NHTSA recalls") can't hold a button, so they carry the definition as a `title`. The exact disclaimer copy (DATA_AND_SAFETY §4) already spells the name out and is left as it is.

### 6.18 The agents, live; owner charts (2026-11-29)
- **Agent conversation (`ConversationFeed`, built by `conversation()` in `runView.ts`):** the run as a chat between Investigator, Reader, Code and Skeptic.
  - **What each actor says:**
    - the plan with its ideas;
    - the Reader's verified quotes;
    - each car the investigator inspects, then the cars it picked with its own reason, and the ones it passed on;
    - the evidence gates;
    - each Skeptic recheck and lookup;
    - each doubt in plain words;
    - the revision;
    - the verdict.
  - **Sources:** the text is code-written, except where the run already emitted gated model text (plan ideas and pivot reasons).
  - **Cleanup for display:** evidence ids (E-###) are stripped, "H1" reads "idea 1", and repeated doubts show once, with "(raised n times)".
  - **Car names in Skeptic rechecks** come only from vehicles in the run.
  - **Lines:** each line carries the actor and its role ("reads owner complaints") with the routing-sheet rule color. Code lines sit on a vellum tint.
- **While running:** "The agents, live" replaces the contents list. It follows the newest message unless the reader scrolls up, and shows "{actor} is working …" for the current step, with a pulse that is static under reduced motion. The verdict area shows "Now: {step}" and a progress bar (`role="progressbar"`, animated with transform only).
- **After the run:** "Read the agents' conversation (n messages)" is a disclosure under the key moments, in both Summary and Full.
- **What owners complain about (`OwnerCharts`, Summary view):** two HTML bar charts with the count printed beside every bar.
  - "Complaints by part, this car" uses the overview counts, shows the top 6 with "Show all", and marks the focus part with the dark bar.
  - "The {part} on related cars" uses the recall-coverage check rows, and labels each bar "recall" or "no recall" (amber-ink).
  - Data comes from `complaintsByPart()` and `relatedCars()`, which are unit-tested.

### 6.19 Check a car: the free quick check (2026-11-29)
- **`/check`:** a make, model and year picker (`CarPicker`). Each choice narrows the next, so only real combinations can be picked. Below it is a list of every car with bundled data.
- **`/check/[car]`:** one prerendered page per snapshot (13 today), built by the pure `quickCheck()` in `src/lib/client/quickCheck.ts`. It runs the same deterministic checks as the agents' round 1, for every part with complaints except "other". It compares against neighboring model years and curated sister cars from the bundled snapshots.
  - There are no model calls and no network, so it costs nothing.
  - **What the page shows:**
    - a title block ("Quick check", "Code only, free", data snapshot, how many related cars it was compared with);
    - "Pick a part" chips with counts;
    - "{part}: three questions, answered", with the same plain answers as a recorded case, plus NO_RATES and REMEDY_PROXY;
    - incident counts in words;
    - charts, where the bars switch the part;
    - recalls for the part, and the UNVERIFIED copy.
- **No verdict on a quick check.** A verdict needs the agents and the second opinion (SPEC §7.4), and the page says so under "No verdict yet". It links to the recorded agent investigation when one exists for that car, opening on the investigated part; otherwise it links to the recorded cases.
- **Entry points:**
  - the header's "Check a car" (the header hides "NHTSA recalls" below 640 px so four links fit);
  - the landing hero's second action, "Check a car for free".

### 6.20 Live demo, how-it-works stepper, agent stage (2026-11-29)
Where this differs from §6.14, this section wins. Nothing here is typed in by hand: every line, step and number comes from recorded runs or bundled data.

- **Hero:**
  - The headline, one sentence, and two actions: "Watch the agents investigate" (opens the first case with `?play=1`) and "Check a car for free".
  - **Proof line:** complaint, recall and car totals summed over every bundled snapshot by `dataTotals()`. It is deliberately a sentence, not a row of stat tiles.
  - **Live demo panel (`HeroDemo`):** replays the first case's recorded run in miniature from `demoTimeline()` in `src/lib/client/demo.ts`, which folds the real events.
    - It shows a step counter and progress bar, the agent stage, and the last three conversation lines in final wording, at a steady pace (0.9 s per line).
    - It ends by stamping the Verdict Tag, with "Open the full case" and "Play again".
    - It starts when scrolled into view, can be paused, and shows the finished state under reduced motion.
- **How an investigation runs (`HowItWorks`):** seven stages in run order.
  - Each title and actor comes from `STEPS`.
  - Selecting a stage shows a plain description and what happened at that stage in the recorded case: the key moments, and for the checks stage the three plain answers.
  - ARIA tabs pattern: arrow keys, Home and End, plus Previous and Next stage.
- **Agent stage (`AgentStage`):**
  - Four stations (Investigator, Reader, Code, Skeptic), each with its role and a status word ("Waiting", "Working", "Done, n notes").
  - The working station gets an ink outline, a chassis ring and a pulse dot.
  - "Handoff: A to B" appears for about 1.8 s when work passes between actors.
  - It is used in the hero demo and above "The agents, live" on the case page, which also shows "n s elapsed".
- **Section order:** hero, how it works, who uses the answer, cases, why trust it. The static run list from §6.14 is replaced by the stepper.

### 6.21 Premium theme (2026-11-29)
Where this differs from §3, §5 and §6, this section wins. The verdict fills (amber, red, steel), the status rules (glyph plus word) and Barlow are unchanged.

- **Palette:** checked with the vectorlab `colour-palette` and `surfaces` guidance; every pair in use meets WCAG AA.

  | Token | Hex | Role |
  |---|---|---|
  | `vellum` (canvas) | #F3F5F8 | Page background. The page-wide drafting grid is gone. |
  | `sheet` | #FFFFFF | Panels |
  | `rule` | #DFE4EA | Subtle borders |
  | `field` | #8693A0 | Input borders (3.1:1) |
  | `ink` | #0F1B26 | Text (17.4:1) |
  | `graphite` | #4F5E6C | Secondary text (6.7:1) |
  | `chassis` | #2453C9 | The one accent: buttons, links, focus (6.7:1) |
  | `chassis-tint` | #EAF0FC | Selected and highlighted fills |
  | `night` | #0E1925 | The dark band |
  | `night-muted` | #A9B6C3 | Text on the dark band (8.6:1) |
  | `night-link` | #9DB8FF | Focus and links on the dark band |

- **Surfaces:** panels are white with a 1px `rule` border and `.hairline-shadow`, which is now a soft layered shadow with ink at 5% and 7% (alpha below 0.08). Radius: 10 px for panels, 8 px for buttons and inputs, 4 px for chips.
- **The night band (`.band-night`):**
  - The landing hero sits on night navy, with the drafting grid at 5% white as its texture.
  - The headline is white, at `clamp(2.75rem, …, 4.25rem)` with tight leading. The secondary action is outlined in white.
  - The live demo panel sits on it as a white product shot with a diffuse shadow, an allowed exception on a dark canvas.
- **Header:** white, with text links and a filled "Check a car" button as the main action. On phones it shows only "Cases" and the button.
- **Footer:** night band, with wordmark, tagline and main links, then the attribution and disclaimers in their exact wording.

### 6.22 One design system across every page (2026-11-29)
- **Page patterns** (vectorlab `page-patterns`), one per route:

  | Route | Pattern |
  |---|---|
  | `/` | Marketing home: composed sections |
  | `/check` | Pattern 1, List / Index |
  | `/check/[car]` and `/case/[id]` | Pattern 2, Detail / Record |
  | 404 and error | States inside the same chrome |

- **Components** (`@layer components` in `globals.css`):

  | Class | Use |
  |---|---|
  | `.btn` | Base button. Sizes: `.btn-sm` (32 px), default (40 px), `.btn-lg` (44 px); every size is 44 px on touch screens |
  | `.btn-primary` | The main action on a page. At most one per view region. |
  | `.btn-secondary` | Chassis outline |
  | `.btn-quiet` | Neutral outline |
  | `.btn-on-dark` | Buttons on the night band |
  | `.panel` | White, 1px rule border, 10 px radius, soft layered shadow |
  | `.field` | Inputs: 3:1 field border, 8 px radius |

  Ad-hoc button and panel class strings across all pages were replaced with these.
- **`PageHeader`:** the header band of app pages, with a way back, the title, one sentence and optional actions. Used by `/check` and the 404.
- **`/check` as List / Index (`CarIndex`):**
  - A search field with a magnifier, which filters by make, model or year, plus a count of the results.
  - A framed table with hairlines: car, complaints (sortable, with `aria-sort`), recalls, most-complained part, whether an agent investigation is recorded, and Check.
  - Whole rows are clickable, with a hover tint and the car name as a real link.
  - The empty state stays inside the frame: "No cars match …", with "Clear search".
  - This replaces the make, model and year picker and the grid of link cards.
- **404:** the page header plus a panel with "Watch an investigation" and "Check a car", inside the normal header and footer.
- **Case error boundary and `ErrorCard`:** use `.panel` and `.btn`.

### 6.23 Judge-first simplification (2026-11-29)
Where this differs from §6.2, §6.13, §6.14 and §6.20, this section wins. Goal: a judge who has never seen the app understands each page in seconds and is never blocked.

- **No passcode, no live quota.** The mode switch has two options, "Recorded run" and "Live run", and one plain line under it. Live runs are open to everyone; the per-run caps bound the spend.
- **Case header:** the car and part as one heading, the case's question under it (from `src/lib/data/stories.ts`), the status on the right, and one control strip. The case-file id and snapshot fields left the header; the snapshot date stays under the verdict and in the footer.
- **Before the first run:** "Watch three AI agents investigate this car", one sentence on each agent's job, the four agent stations, the three questions this case answers, and a large "Play the investigation" button. The pending tag and the list of sections are gone.
- **While running:** the live panel comes first: the current step as the heading, the progress bar, the agent stations, then the conversation. The verdict area appears only when there is a verdict.
- **Step list:** tool calls show plain names ("Looked at a related car") and plain results ("2021 Ford Escape: Recall coverage ○ …"); raw tool ids and arguments are gone. Doubts use the doubt words.
- **Every case link starts the recorded run** (`?play=1`), so one click shows the agents working. The docket's button reads "Watch it".
- **Landing:** cases ("Watch an investigation") come right after the hero. The hero demo names the current step, shows the newest line largest, and ends on the verdict tag plus the three plain answers from the recorded case file, with "Watch the full investigation".
- **Quick check header:** the same pattern as the case header: the car, "quick check", and one sentence on what it does.

### 6.24 The orchestration map (2026-11-29)
Supersedes the agent stage of §6.20 (`AgentStage` is removed) and the "Why trust it" section of §6.14.

- **What it is:** `OrchestrationMap`, a hand-built SVG of the code hub with the three agents around it. Each agent has one line, to code, labelled with what travels on it: "plan, picks, findings" (Investigator), "exact quotes" (Reader), "findings only" (Skeptic). So the picture itself shows that every handoff passes through code and the Skeptic never sees the Investigator's reasoning.
- **Live state, from real events only:** the working actor gets a chassis outline, tint and a pulse dot; the handoff that brought the work there animates (dashes travel along the giver's line into the hub, then out along the receiver's line). Each node says its status in words ("Working", "Done, 3 notes", "Waiting"). `handoffOf()` (runView) and the demo frames' `from` (demo.ts) compute the handoff; both are unit-tested against the Escape replay.
- **Layouts:** wide with line labels (full-width panels), compact without labels (the landing demo), and tall (below 640 px) so text stays readable on phones.
- **Where it appears:** the landing demo, the case page before Play, and the live panel while a run plays. (The landing stepper that repeated it was replaced in §6.25.)
- **Motion:** the dash flow and pulse stop under reduced motion; the outline and the status words still show who is working.
- **Landing trimmed:** "Why trust it" is gone; its points live in the stepper's caption and the hero sentence.

### 6.25 Landing page, one diagram (2026-11-29)
Supersedes §6.14, §6.20's stepper and §6.24's stepper use. The map appears once, in the hero demo.

- **Order:** hero with the live demo; "Three ways to use it"; "Inside one real investigation"; "Pick a case to watch"; "Who it's for"; footer.
- **Three ways to use it:** one panel split into three columns by rules (not three cards): watch a recorded investigation, run the agents yourself, check any car for free. Each has one plain sentence, one computed fact line, and one action. The facts come from the recorded runs (case count, messages between agents, average duration, average recorded cost) and the snapshots (car count). The live action opens a case with `?mode=live`, which selects Live (or falls back to Recorded when live runs are off).
- **Inside one real investigation:** a numbered trail (a true sequence) of what each actor produced in the first recorded case: the plan; the Reader's verified owner quote with its complaint number; the cars the Investigator picked; the Skeptic's doubt count and the strongest doubt in plain words; the answer with its verdict chip and buyer summary. A sticky intro on the left has "Watch this investigation".
- **Who it's for:** three short columns, each the reader's own question in quotes, replacing the table.
- **Words:** no internal terms on the landing page. "Verdict" appears only as the chip; "ledger", "pivot" and "brief" never.

### 6.26 Run the agents on any car (2026-11-29)
- **Quick check:** "No verdict yet" leads with **Run the agents on the {part}**. It opens `/investigate/{car}/{part}`, one prerendered page per bundled car and part with complaints. When a recorded case exists for that part, **Watch the recorded investigation** sits beside it.
- **The investigate page:** it is the case workspace, live-only.
  - The header reads "{car}, {part}" with the question "What do the agents find about the {part}?".
  - The "Recorded run" option is shown disabled, and one line says what Live does.
  - The back link returns to the quick check.
  - The evidence drawer looks records up by the car's key.
- **When live runs are off:** the page says so in one line ("…this car has no recorded run. Watch one of the recorded cases instead.") and the Run button is disabled. It never shows an error page.

### 6.27 Search any car (2026-11-29)
- **`/check`:** opens with "Search any car": three linked lists (model year, make, model) from NHTSA's own lists, so only real cars can be picked. Under it, "Cars ready to open" keeps the bundled list.
- **Where a search goes:** a bundled car opens its prerendered quick check; any other car opens `/car?year=&make=&model=`.
- **`/car`:** says what it is doing while NHTSA data loads ("Getting {car}'s complaints and recalls from NHTSA…"), then shows the same quick-check view with "Fetched live from NHTSA on {date}". If the car can't be checked, a plain message offers "Pick another car" and "Try again".
- **`/car/investigate`:** the live-only case workspace for a searched car and part, the same as §6.26.
- **When search is switched off:** the lists say so in one line, and the bundled list still works.

### 6.28 Landing: what it does, and why it takes agents (2026-11-30)
Supersedes §6.25's middle sections and §6.27's bundled list on `/check`.

- **Hero:**
  - The sentence says the whole product: "Pick any car. Three AI agents investigate its public complaints and recalls, check each other's work, and tell you whether the problem is still there, with the evidence for every claim."
  - The primary action is **Check any car**.
  - The proof line no longer counts bundled cars.
- **What Autellio does:** six numbered steps in run order, each with its actor and its rule color: pick any car (You); gather the public record (Code); plan and dig (Investigator); read what owners wrote (Reader); get a second opinion (Skeptic); give the answer (Code). Three actions follow: **Check any car**, **Watch a recorded investigation**, **Run one live**.
- **Why it takes agents, not one prompt or a script:** a two-column table, "The hard part" against "What the agents did".
  - Every number and quote comes from the first case's recording:
    - the options code offered;
    - the cars picked and passed on;
    - the Investigator's own reason;
    - complaints read and quotes verified;
    - the Skeptic's doubts and the revision;
    - the evidence checks and the verdict.
  - The four rows are deciding what to check next, reading what owners wrote, not marking its own homework, and never guessing a number.
- **`/check`:** search first ("Check any car"). The fixed list of bundled cars is gone: bundled cars still open instantly when searched, and the recorded investigations are offered as starting points.
- **Navigation:** reads "Check any car".

### 6.29 Autellio.ai: AI made obvious, and type any car (2026-11-30)
- **Name:** the wordmark reads "Autellio.ai", with ".ai" in the accent color. Page titles and the site description use Autellio.ai. The required disclaimer copy (DATA_AND_SAFETY §4) is unchanged.
- **Headline:** "Did the recall fix hold? AI agents find out." on two lines. The hook stays, and the first screen now says it is an AI product.
- **Type any car:** `QuickCarInput` sits on the hero and on `/check`, above the dropdowns.
  - Free text such as "2020 Toyota Camry" or "honda crv 2017": the year is found anywhere, the make is the longest match, and the model is the closest match (`lib/client/carQuery.ts`, unit-tested).
  - The make and model are matched against NHTSA's lists, then the car's quick check opens.
  - Every miss says what to change.
- **AI badges:** the Investigator, Reader and Skeptic carry an "AI" badge in the orchestration map and an "AI agent" badge in the workflow steps, so agents read apart from code.
- **Button labels** say AI: "Run the AI agents live", "Play the AI investigation", and "Run the AI agents on the {part}".
- **Hero proof line:** "AI agents built on Claude. Data live from NHTSA. No sign-in."
- **Model lists:** NHTSA's models-with-complaints list is incomplete (2017 Honda lacks the CR-V), so it is merged with NHTSA's vPIC catalogue. Browser cache 10 min, CDN 1 day.

### 6.30 Judge review fixes (2026-11-30)
- **Quick check:** the main action, **Run the AI agents on the {part}**, sits right under the part picker, with one line on what it does. A **Watch the recorded run** button sits beside it when a recorded case exists for that part. The separate "No verdict yet" section is gone.
- **Live run on a searched car:** while NHTSA data loads, the live panel reads "Getting this car's public record from NHTSA" instead of "Starting".
- **Site icon:** the hang tag on night navy (`app/icon.svg`), replacing the framework default.
- **Link preview:** `app/opengraph-image.tsx` renders the wordmark, headline and one line. The Open Graph and Twitter metadata use the same title and description.
- **Footer on searched-car pages:** "Data snapshot: live, fetched from NHTSA when you search."

### 6.31 Hero search, simplified (2026-11-30)
Supersedes the hero layout in §6.29. An end-to-end Playwright review found the search area cluttered: five stacked pieces, a greyed-out button that looked broken, and a duplicate link.

- **One search bar:** white, with a magnifier, the input, and the **Check car** button inside it, plus a focus ring on the whole bar. The label is for screen readers only.
- **The button is never disabled:** an empty or unclear entry gets one plain note under the bar.
- **Try:** one-click example cars, taken from the recorded cases (so they open instantly), under the bar.
- **Recorded case link:** one play-button link, "Watch the AI agents investigate a real case". The "pick from lists" link is gone; the header's **Check any car** covers it.
- **Demo panel:** tighter (`min-h` 12rem), and its opening line says code is gathering the record before the agents start.

### 6.32 Inputs, one system (2026-11-30)
- **`.field`:** a hover border, plus a chassis focus border and a 3px soft focus ring.
- **`select.field`:** the browser arrow is replaced by one chevron, the same on every platform. Disabled selects get a vellum fill.
- **`/check`:**
  - The search bar stands alone at full width, with the example cars under it.
  - "Or pick it from NHTSA's lists" heads the dropdown panel.
  - **Check this car** is never disabled. A missing choice gets a note naming it ("Choose a model year first.").
- **Light search bar:** a hairline shadow, and a soft focus ring in place of the heavy 2px ring, so autofocus doesn't shout.

### 6.33 Plain words for internal names (2026-11-30)
A wording audit read every page's rendered text for engine terms. `lib/client/plainWords.ts` translates them at display time only. The engine, the recordings and the JSON export keep the technical strings, which are part of the audit trail.

| Shown before | Shown now |
|---|---|
| Code (actor) | **Orchestrator**, with the role "Routes, counts, checks" in the map |
| defectMath.postRemedy, reader+gate.G3 (Sources, "computed by") | "After-the-fix check, by the orchestrator", "Reader's quote, checked word for word" |
| ODI 11768273 | NHTSA complaint 11768273 |
| remedy (check and source labels) | fix |
| Skipped: token limit reached | Skipped: this run's AI budget was used up |
| Tokens (meter) | AI tokens |
| Focus component / All entries | This part / Everything |

Evidence ids (E-001…) stay: they are the citation numbers of the detailed view. The disclaimer copy (DATA_AND_SAFETY §4) is unchanged. "Code" stays in sentences where it means "not AI" ("Code computed every count").

## 7. Motion

**One orchestrated moment:** the investigation itself, driven by real events. There are no decorative entrances, no scroll reveals, and no hover lifts.

| Motion | Spec | Why |
|---|---|---|
| Running step glyph | Opacity pulse 1 → 0.4 → 1, 1.2 s, ease-in-out | Shows which step is working |
| Step completes | Glyph cross-fades to ✓ (120 ms); row text changes from graphite to ink | Answers a state change |
| Row expand / collapse | Height plus opacity, 160 ms, `cubic-bezier(.2,.0,.0,1)` | Shows what opened |
| Check number arrives | Number appears with a 120 ms opacity fade (no counting-up animation, because counts are facts, not effects) | — |
| Verdict stamp | When the verdict event arrives, the tag scales 1.03 → 1 with opacity 0 → 1 over 200 ms, once | The single emphasis moment |
| Ledger highlight | Background `chassis-tint` fades in over 120 ms and stays until cleared | Connects claim to evidence |

**`prefers-reduced-motion: reduce`:** every transition becomes instant, and the running glyph is static (●) with the word "Running".

---

## 8. Accessibility floor (checked in Phase 5)
- **Contrast:** text meets WCAG AA (4.5:1 body, 3:1 for ≥ 19 px semibold). The tag text combinations above are chosen to pass. Verify them with a contrast checker in Phase 5.
- **Keyboard:**
  - Every interactive element is reachable and has a visible focus ring (2 px `chassis`, 2 px offset).
  - The drawer traps focus and closes on Esc, returning focus to the chip.
- **Status:** never conveyed by color alone (glyph + word).
- **Chart:** has a table alternative.
- **Semantics:** the trace live region is polite and throttled. Tables use `<th scope>`, and chips are `<button>`s with an `aria-label` (e.g. "Evidence E-014, complaints filed after remedy date").
- **Disclaimers:** never smaller than 14 px.

---

## 9. Copy rules (UI voice)
- **Plain verbs and sentence case.** Name things by what users understand: "After the fix", not "Post-remedy recurrence check B".
- **One verb per action across the whole flow:**
  - Play investigation → "Playing recorded investigation" → "Investigation complete".
  - Run investigation → "Running" → "Investigation complete".
  - Stop → "Investigation stopped".
- **Avoid:** "AI-powered", sparkles, robots, emoji, exclamation marks, "→" appended to buttons, and middle-dot meta strings in the UI.
- **Verdicts, disclaimers, and buyer summaries** use the exact copy in `DATA_AND_SAFETY.md` §4. Never paraphrase them in a component.

---

## 10. Implementation notes (for Phase 5)
- **Tokens:** defined in `globals.css` `@theme`. Components use only token classes, with no raw hex outside `globals.css`.
- **Component files** live in `src/components/`:
  - `PresetTable`
  - `ModeSwitch`
  - `RoutingSheet`
  - `TraceStep`
  - `BudgetMeter`
  - `VerdictTag`
  - `CheckPanels`
  - `Timeline`
  - `ClaimsWithMargin`
  - `EvidenceLedger`
  - `ExcerptDrawer`
  - `ExportButton`
  - `ErrorCard`
  - `SiteFooter`
- **Client vs. server:** client components only where interaction or streaming requires it (the case workspace, drawer, switch). The landing page is a server component that reads presets and the sample tag at build time.
- **No UI libraries** (no component kit, no chart library, no icon font). The glyphs are text characters or inline SVG.
- **Review:** take screenshots at 1440, 1024, and 390 px for the Phase 5 review, and critique them against §2 before calling the UI done.
