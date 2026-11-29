# Autellio.ai — Product Specification

> **Status:** v1, locked for the SSI Agent-A-Thon 2026 build. Submission is due **Mon 30 Nov 2026, 2:00 PM PKT**.
> **Owner of decisions:** this document. If code and this spec disagree, fix one of them in the same change and never leave them out of sync.

---

## 1. One-line pitch

**Autellio investigates public NHTSA complaint and recall data to show where a recall missed, whether the fix held, and which defect signals are real, with evidence for every claim.**

Existing sites (NHTSA lookup, CarComplaints, Carfax, Recall Masters) **show** complaints and open recalls. Autellio **investigates** them. A small team of agents decides what to check next. Deterministic code does every count and check. A separate skeptic agent challenges the conclusion before anyone sees it.

---

## 2. Problem

- NHTSA receives a few hundred vehicle complaints a day. Most are set aside at initial screening (DOT Inspector General, 2015).
- Raw complaint counts mislead in three ways:
  - Popular vehicles get more complaints simply because more of them are on the road.
  - The database doesn't separate severity.
  - News coverage and recall announcements cause reporting spikes.
- Three questions that matter commercially aren't answered by any lookup tool we found:
  1. **Recall scope gap:** are complaints clustering in model years or components that an existing recall does **not** cover?
  2. **Post-remedy recurrence:** are complaints in the recalled component still arriving **after** the remedy was available? Do owners say the problem came back after the recall repair?
  3. **Signal shape:** is this steady, multi-month build-up, or a short spike that lines up with a recall announcement?
- Answering them requires several dependent lookups across model years and sibling vehicles, plus judgment about evidence quality. That makes them a real multi-step investigation, not a single query.

---

## 3. Target users (B2B2C)

| Persona | Organization | Job to be done | What they read first |
|---|---|---|---|
| **Primary: Risk Analyst** | Used-car marketplace, dealer group, lender, insurer, extended-warranty provider | Decide whether a make/model/year needs extra disclosure, pricing adjustment, inspection, or exclusion | Verdict card, then the 3 checks |
| **Secondary: Field Quality Engineer** | Carmaker or Tier-1 supplier quality / warranty team | Early warning that a recall's scope or remedy may be insufficient, using public data their competitors can also see | Evidence ledger, timeline, scope table |
| **End beneficiary: Car Buyer** | Customer of the businesses above | "Is this car's known problem actually fixed?" | One-sentence plain-English summary on the verdict card |

The demo shows the analyst workspace. The buyer summary is a single line inside it, not a separate product.

---

## 4. Core value proposition

1. **Investigation, not lookup.** The agents decide which adjacent model years, sibling platforms, or recall campaigns to inspect next, within hard caps.
2. **Every number is computed, never generated.** Counts, buckets, overlaps, and thresholds come from deterministic, unit-tested code.
3. **Every claim is cited.** Each sentence in the case brief references evidence-ledger entries that trace to NHTSA complaint numbers (ODI numbers) or recall campaign numbers.
4. **Built-in skepticism.** A separate Skeptic agent, which never wrote the brief, raises the following objections:
   - missing denominators;
   - reporting bias;
   - jumps from symptom to root cause.

   It can only **lower** confidence. Thin evidence becomes "Insufficient evidence".
5. **Honest output language.** Autellio never says "defect confirmed". The strongest verdict is **"Warrants engineering review."**

---

## 5. Data sources (public only, keyless)

| Source | Endpoint | Used for |
|---|---|---|
| NHTSA Complaints | `https://api.nhtsa.gov/complaints/complaintsByVehicle?make={make}&model={model}&modelYear={year}` | Complaint records: `odiNumber`, `components`, `crash`, `fire`, `numberOfInjuries`, `numberOfDeaths`, `dateOfIncident`, `dateComplaintFiled`, `summary`, `vin` (dropped at ingest) |
| NHTSA Recalls | `https://api.nhtsa.gov/recalls/recallsByVehicle?make={make}&model={model}&modelYear={year}` | Recall campaigns: `NHTSACampaignNumber`, `Component`, `Summary`, `Consequence`, `Remedy`, `ReportReceivedDate` |

- Both endpoints are per make/model/**year**, so checking recall scope across years requires extra calls. Those calls are the investigator's pivot decisions.
- NHTSA data is published by the U.S. government. The UI shows **"Source: NHTSA"** on every view, a link to nhtsa.gov, and this notice: *"Complaints are unverified consumer reports. Autellio is not affiliated with or endorsed by NHTSA or any manufacturer."*
- No manufacturer logos or trademarks beyond plain-text make/model names.
- Full privacy, licensing, and redaction rules: `DATA_AND_SAFETY.md`.

---

## 6. End-to-end user journey

1. **Land:** a public URL with no login. The hero states the one-line pitch and shows three preset case cards (e.g. "2022 Ford Escape — fuel system").
2. **Choose a case:** pick a preset, or enter make/model/year if the live custom-vehicle flag is enabled (stretch goal, §10). Any car with bundled data can also get a free, code-only **quick check** at `/check`: the three questions answered for each part, with no agents and therefore no verdict.
3. **Choose a mode:**
   - **Replay ($0):** streams a pre-recorded run with original timing. This is the default and costs nothing.
   - **Live:** runs the real agents against cached or live NHTSA data, within hard caps. It is unavailable when the kill switch is on.
4. **Watch the investigation:** a live trace panel streams each event as it happens:
   - the plan;
   - every tool call with its arguments and result summary;
   - each agent's decision;
   - each gate result.
5. **Read the case file:**
   - verdict card;
   - three check panels;
   - complaint timeline;
   - evidence ledger with clickable ODI and campaign numbers;
   - Skeptic panel.
6. **Inspect the evidence:** click any claim to highlight its ledger entries. Click an ODI number to see the redacted excerpt with a link to the NHTSA source.
7. **Export:** download the case file as JSON.

---

## 7. Functional specification

### 7.1 Inputs

| Field | Type | Rules |
|---|---|---|
| `presetId` | string, optional | One of the shipped presets. If present, it overrides the fields below. |
| `make` | string | Uppercased and trimmed, 2–30 chars, letters, digits, space and hyphen only |
| `model` | string | Same rules as `make` |
| `modelYear` | integer | 1995 to the current model year + 1 |
| `focusComponent` | string, optional | One of the normalized component groups (§7.3). If omitted, the investigator picks the top group. |
| `mode` | `"replay"` or `"live"` | `live` is rejected with a clear message when the kill switch is on |

### 7.2 The three checks (deterministic code)

All thresholds are named constants in one config module. The values below were **tuned in Phase 1 against snapshots** (2026-11-28; see PLAN.md decisions log): the first rules flagged nearly every vehicle, including the control.

**A. Recall scope gap**
- For the focus component group, compare complaint counts against recall coverage. Coverage means a recall exists for that model year with a `Component` mapping to the same group.
- Check the base year and each pivot year the investigator selects.
- **A1, coverage gap:** flag when an uncovered year or sibling vehicle has at least `SCOPE_MIN_COMPLAINTS = 10` complaints in a group that is recalled in an adjacent year or a sibling vehicle.
- **A2, no recall at all:** flag when no examined vehicle has any recall for the group, yet the base vehicle has at least `SCOPE_NO_RECALL_MIN = 50` complaints in it.
- Scope is compared only at the level of model year, vehicle, and component group. Complaint labels have no subcomponents, so subcomponent-level scope isn't computable (`DATA_AND_SAFETY.md` §3).

**B. Post-remedy recurrence**
- Remedy-available date = recall `ReportReceivedDate` + `REMEDY_LAG_DAYS = 60`. This is a conservative proxy, and the UI says so.
- **B1:** count complaints in the recalled group filed after the remedy-available date **whose narrative mentions a recall repair**. The mention test is a deterministic keyword rule: a recall word plus a repair word. Each recall is evaluated separately, and the recall with the most mentions is reported. The plain count of all later complaints is shown for context only.
- **B2:** count complaints whose narrative the Complaint Reader tagged as "repair performed, problem recurred". A B2 tag counts only if it comes with an exact quote that code verifies as a literal substring of the redacted narrative.
- **Flag** when B1 ≥ `POST_REMEDY_MIN = 10`, or B2 ≥ `RECURRENCE_QUOTES_MIN = 2`.

**C. Signal shape**
- Bucket complaints by `dateComplaintFiled` month.
- **Spike:** the busiest 42-day window holds at least `SPIKE_SHARE = 0.5` of the group's complaints, and fewer than 4 months are active.
- **Sustained:** at least 6 active months spanning at least 3 calendar quarters. Only "Sustained" flags, and only with at least `SUSTAINED_MIN_COMPLAINTS = 15` complaints in the group.
- **Mixed:** anything else.
- **Recall-aligned:** a spike that starts within 45 days after any recall `ReportReceivedDate`.

**Incident flags:** counts of crash, fire, injuries, and deaths per group, shown as severity badges. They are never used as rates.

### 7.3 Component normalization

- Complaint `components` is a comma-separated label list (e.g. `FUEL/PROPULSION SYSTEM, ENGINE`).
- Recall `Component` is a colon-delimited hierarchy (e.g. `FUEL SYSTEM, GASOLINE:DELIVERY:INJECTORS`).
- Both are mapped by a **hand-written lookup table** to 18 component groups. The table has unit tests. The exact list is in `DATA_AND_SAFETY.md` §3. Fire is an incident flag, not a group.
- Complaint labels can contain ", " inside a label, so labels are split on commas not followed by a space.
- Unknown labels map to `other` and are counted in a visible "unmapped" metric. No LLM is used for mapping.

### 7.4 Verdict (code decides)

| Verdict | Rule |
|---|---|
| **Warrants engineering review** | Check **A or B** flagged, AND at least `MIN_GROUP_COMPLAINTS = 15` complaints in the group, AND **no `high`-severity Skeptic objection raised** (resolved or not), AND the Skeptic reviewed the brief |
| **Watch** | At least 1 check flagged, but only C flagged (signal shape is context, not a finding), or any `high` objection was raised (resolving it by qualifying the brief doesn't restore the flag), or more than 2 unresolved `medium` objections, or the group total is below the minimum, or the brief was empty or unreviewed |
| **Insufficient evidence** | No check flagged, or data unavailable, or caps hit before any check completed |

The verdict card always shows the line: **"Counts are not rates: no sales or fleet denominator is available."**

### 7.5 Outputs

**A. Event stream** (Server-Sent Events from `POST /api/investigate` and `GET /api/replay/{presetId}`).
- Event types:
  - `run.started`
  - `step` (state S1–S15 with running, done, skipped, or failed, plus a reason; drives the routing sheet)
  - `plan`
  - `tool.call`
  - `tool.result`
  - `agent.note`
  - `pivot.decision`
  - `gate.result`
  - `skeptic.objection`
  - `revision`
  - `verdict`
  - `budget.update`
  - `run.completed`
  - `run.error`
- Every event carries: `seq`, `t` (ms since start), `actor` (`code` | `investigator` | `reader` | `skeptic`), and `payload`.

**B. Case file (JSON).** Contents:
- `caseId`
- `vehicle`
- `focusComponent`
- `mode`
- `dataSnapshotDate`
- `checks[]` with inputs, numbers, and flag
- `ledger[]` with id, kind, value, sources[], and producedBy tool
- `brief.claims[]` with text and `ledgerRefs[]`
- `skeptic.objections[]` with severity, text, and resolved
- `verdict`
- `buyerSummary`
- `caps` (used vs. limit for rounds, branches, revisions, LLM calls, and tokens)
- `costEstimateUsd`
- `disclaimers[]`

**C. UI.** Verdict card, three check panels, timeline, ledger, Skeptic panel, trace panel, and a cap/cost meter.

### 7.6 Hard caps and controls (enforced in code)

| Control | Value |
|---|---|
| `MAX_ROUNDS` | 2 investigator rounds |
| `MAX_BRANCHES` | 3 pivots per round, at most 4 vehicles per run including the base |
| `MAX_REVISIONS` | 1 brief revision after Skeptic review |
| `MAX_LLM_CALLS` | 12 per run |
| `MAX_RUN_TOKENS` | 80,000 total (input + output) per run |
| `MAX_NARRATIVES_CODED` | 40 per run, in batches of at most 20: up to 30 base-vehicle narratives in round 1 and the rest for one pivot in round 2 |
| Kill switch | `AUTELLIO_LIVE_ENABLED=false` disables live mode; replay keeps working |
| Open access | Live runs are open to every visitor: no passcode and no per-visitor quota (owner decision, 2026-11-29: judges must be able to use everything without friction). Spend is bounded by the per-run caps above, at most 2 concurrent live runs per instance, the kill switch, and the LiteLLM key's own budget |
| Model reasoning mode | Sonnet calls send `thinking: {type: "between_tools"}`. The gateway's default extended thinking spent the entire output limit on hidden reasoning (probe, 2026-11-28). |

When a cap is hit, the run stops, records the cap in the trace, and returns the best case file so far with the verdict computed from completed checks.

---

## 8. Multi-agent design (why it isn't one prompt)

| Actor | Model | Role | Cannot |
|---|---|---|---|
| **Code** | — | Fetch, cache, normalize, count, bucket, overlap, gate, verdict, ledger | Use an LLM for any number |
| **Lead Investigator** | `claude-sonnet-5-5` | Writes the plan. After round 1, chooses pivots from a **code-generated menu** of adjacent years, curated sibling vehicles, and specific recall campaigns. Drafts the cited brief. Revises once. | Invent vehicles, counts, or ODI numbers |
| **Complaint Reader** | `claude-haiku` | Tags a sample of narratives with failure mode, `repair_mentioned`, and `recurrence_after_repair`, each with an exact quote | Have its tags kept if the quote fails the substring check |
| **Skeptic** | `claude-sonnet-5-5` | Reviews the brief against the ledger only. Raises objections with severity. Can call read-only check tools to re-verify. | Raise confidence, or see the investigator's reasoning |

The investigator's round-2 choice depends on round-1 results. For example, scope coverage in an adjacent year changes which year to fetch next. That is the agentic core. Full prompts, tools, and briefs are specified in `AGENTS.md`.

---

## 9. 60-second demo flow (judged)

| Time | On screen | Narration |
|---|---|---|
| 0–8 s | Landing page, three case cards | "Complaint sites show counts. Autellio investigates them." |
| 8–15 s | Click **2022 Ford Escape (fuel system)**, Replay | "Replay runs a recorded investigation, so it costs $0." |
| 15–30 s | Trace streams: plan, fetches, Reader tags, a **pivot decision** to an adjacent year and a sibling vehicle | "The investigator chooses what to check next, based on what it just found." |
| 30–42 s | Check panels fill in: scope gap, post-remedy count with verified quotes, signal shape | "Every number is computed by code and linked to NHTSA records." |
| 42–52 s | Skeptic objection appears; brief revises; verdict drops a level or holds | "A separate skeptic challenges the conclusion and can only lower confidence." |
| 52–60 s | Verdict card with buyer summary; click a claim to show its ODI evidence | "Where the recall missed, whether the fix held, and which signals are real, with evidence for every claim." |

The preset vehicles are **selected in Phase 1** by screening snapshots. A preset ships only if at least one check produces a real flagged or clearly negative result.
- **Approved presets (Phase 1 gate, 2026-11-28):**
  - **2022 Ford Escape, fuel system:** the after-the-fix story. Recall 22V859000 also names the 2022 Bronco Sport.
  - **2018 Honda CR-V, engine:** the recall-coverage story. It has 545 complaints, and there is no recall in 2017, 2018, or 2019.
  - **2022 Mazda CX-30, engine:** the control. It comes out "Insufficient evidence".

  - **2019 Honda Civic, fuel system** (added 2026-11-30, the featured case): three fuel recalls, complaints still arriving. The checks reach "Warrants engineering review" and the Skeptic's doubts lower it to "Watch", which shows the second opinion changing an outcome.

  The screening table is in `PLAN.md`.

---

## 10. Scope cut line (Monday 2:00 PM PKT)

### In scope (must ship)
- 3 preset cases with committed snapshots and recorded replays
- Live mode for presets, behind the kill switch, with every cap in §7.6 enforced
- The three checks, the verdict rules, the ledger, and the claim-citation gates
- Investigator, Reader, and Skeptic agents with one revision cycle
- Streaming trace panel, case-file view, and JSON export
- PII redaction, the NHTSA attribution, and the disclaimers
- Unit tests for normalization, checks, gates, and redaction
- A public `*.vercel.app` deployment that matches the public GitHub repo

### Stretch (only after everything above passes)
- Custom make/model/year in live mode (`AUTELLIO_CUSTOM_VEHICLES=true`), for cars with no bundled data. *Done (2026-11-29). Any of the 13 bundled cars can be investigated live from its quick check (`/investigate/{car}/{part}`). With the flag on, any car NHTSA lists can be searched (year, make, model from NHTSA's own lists) at `/check`. Its data is fetched live, redacted and cached, and the quick check (`/car`) and live agent run (`/car/investigate`) work for it, under the same caps.*
- NHTSA investigations API to align spikes with investigation openings
- A shareable read-only permalink for a completed replay

### Non-goals (explicitly cut)
- Accounts, login, saved history, or databases
- VIN decoding, or trim- and VIN-range-level recall scope (the API doesn't expose it)
- Sales or fleet denominators, failure rates, or any "% of vehicles" claim
- Service bulletins, manufacturer communications, or NHTSA bulk files
- Causal or root-cause determinations, or any "defect confirmed" language
- Alerts, subscriptions, email, PDF export, or multi-language support
- Cross-run memory or "dreaming". Each case is self-contained (see `ARCHITECTURE.md`).
- Mobile-first layout. The UI is desktop-first and has to stay readable at tablet width.

---

## 11. Success criteria (pass/fail at submission)

1. Public URL loads with no login. Replay completes for all 3 presets with zero LLM spend.
2. One live run on a preset completes under every cap, and its cost is shown in the meter.
3. Every brief claim cites at least 1 ledger entry. Gate rejections are visible in the trace.
4. No VIN, email, phone number, or personal name appears in any rendered excerpt or committed snapshot (automated scan).
5. `npm run build`, `npm run lint`, and the tests pass. A secret scan of the repo and its history is clean.
6. The Skeptic changes or qualifies the outcome in at least 1 of 3 presets, so it is not decorative.

---

## 12. Document map

| File | Owns |
|---|---|
| `SPEC.md` | What and why (this file) |
| `ARCHITECTURE.md` | Modules, data flow, API routes, streaming, caching, replay format |
| `AGENTS.md` | Agent prompts, tools, delegation briefs, gates (keeps the managed Next.js block) |
| `DATA_AND_SAFETY.md` | Sources, licensing, redaction, wording rules, budget and kill switch |
| `DESIGN.md` | Visual language, layout, components (via the `frontend-design` skill) |
| `PLAN.md` | Phased build schedule with pass/fail checks per phase |
