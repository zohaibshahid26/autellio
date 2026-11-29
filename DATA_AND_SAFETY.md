# Autellio.ai — Data and Safety

> This file covers what data we use, how we clean it, what we may say about it, and how we protect the budget and keys. Product rules live in `SPEC.md` and system design in `ARCHITECTURE.md`.
>
> Field formats below were **observed in live API responses** (2022 Ford Escape spike: 244 complaints, 19 recalls). Re-verify them against fresh snapshots in Phase 1.

---

## 1. Sources and licensing

| Source | Endpoint | Auth | Notes |
|---|---|---|---|
| NHTSA Complaints | `GET https://api.nhtsa.gov/complaints/complaintsByVehicle?make=&model=&modelYear=` | None | Unverified consumer reports. One call per vehicle-year returns all records (`count`, `message`, `results[]`). |
| NHTSA Recalls | `GET https://api.nhtsa.gov/recalls/recallsByVehicle?make=&model=&modelYear=` | None | Manufacturer recall campaigns (`Count`, `Message`, `results[]`). |

- **Who publishes it:** both datasets come from the U.S. Department of Transportation / NHTSA. We treat them as public U.S. government data and use them under these conditions:
  - **Attribute:** "Source: NHTSA" is shown, with a link to nhtsa.gov.
  - **No endorsement implied:** see the non-affiliation notice in §4.
  - **No DOT or NHTSA logos.**
  - **No manufacturer logos or trademarks** beyond plain-text make and model names.
- **Load:** be polite to NHTSA. Snapshots are built once, locally. Live fetches (stretch only) are capped by run limits and cached for 6 h.
- **Other data:** none. There is no client, customer, SSI internal, scraped, or paid data. Test fixtures that aren't NHTSA snapshots are **synthetic** and labeled `"synthetic": true`.
- **Sent to LiteLLM:** only redacted, truncated narratives, and computed summaries.

---

## 2. Raw field schemas (exact names)

### Complaint record (`results[]`)

| Field | Type | Observed format / example | Ingest action |
|---|---|---|---|
| `odiNumber` | number | `11780071` | Keep, as a string |
| `manufacturer` | string | `"Ford Motor Company"` | Drop (the vehicle ref covers it) |
| `crash` | boolean | `false` | Keep |
| `fire` | boolean | `false` | Keep |
| `numberOfInjuries` | number | `0` | Keep (`injuries`) |
| `numberOfDeaths` | number | `0` | Keep (`deaths`) |
| `dateOfIncident` | string | `MM/DD/YYYY`, e.g. `"11/23/2026"` | Parse as MM/DD/YYYY; null if empty or invalid |
| `dateComplaintFiled` | string | `MM/DD/YYYY` | Parse as MM/DD/YYYY; if invalid, exclude from checks B/C and count in `unparsedDates` |
| `vin` | string | 11 chars (already truncated by NHTSA) | **Drop at ingest; never stored or displayed** |
| `components` | string | `"POWER TRAIN,UNKNOWN OR OTHER,FUEL/PROPULSION SYSTEM"` | Split (§3), then map to groups |
| `summary` | string | Free text, median about 520 chars, max about 2,000 | Redact (§5), store at most 2,000 chars |
| `products[]` | array | `{type, productYear, productMake, productModel, manufacturer}` | Drop |

### Recall record (`results[]`)

| Field | Type | Observed format / example | Ingest action |
|---|---|---|---|
| `NHTSACampaignNumber` | string | `"21V922000"` | Keep (`campaign`) |
| `ReportReceivedDate` | string | **`DD/MM/YYYY`**, e.g. `"24/11/2021"` | Parse as DD/MM/YYYY. **This differs from complaints.** |
| `Component` | string | `"SERVICE BRAKES, HYDRAULIC:FOUNDATION COMPONENTS:DISC:CALIPER"` | Keep the path; map the first segment before `:` to a group |
| `Summary` | string | Names the affected models and years | Redact; used for `RECALL_NAMED` menu parsing |
| `Consequence` | string | — | Redact, keep |
| `Remedy` | string | — | Redact, keep |
| `Notes` | string | Boilerplate contact text | Drop |
| `parkIt` | boolean | `false` | Keep (severity badge) |
| `parkOutSide` | boolean | `false` | Keep (severity badge) |
| `overTheAirUpdate` | boolean | `false` | Keep (shown with the remedy) |
| `Manufacturer`, `ModelYear`, `Make`, `Model` | string | `"2022"`, `"FORD"`, `"ESCAPE"` | Used to verify that the record matches the request, then dropped |

### Date parsing rules (`ingest/dates.ts`)
- **Strict formats only:** one format per field, with no `Date.parse` fallback.
- **Rejected values:** a month outside 1–12, a day outside 1–31, or an impossible calendar date.
- **Checks use filing dates only:** all check computations use `filedDate` (complaints) and `reportReceivedDate` (recalls). `incidentDate` is display-only.
- **Required tests:**
  - Recall `"11/03/2022"` → 2022-03-11.
  - Complaint `"11/03/2022"` → 2022-11-03.
  - `"31/02/2022"` → rejected.
  - `""` → null.

---

## 3. Component normalization

### Splitting complaint `components`
- **Rule:** split on a comma **not** followed by a space: `/,(?! )/`.
- **Why:** NHTSA labels themselves contain ", " (e.g. `FUEL SYSTEM, GASOLINE` and `SERVICE BRAKES, HYDRAULIC`), and naive comma splitting breaks them.
- **After splitting:** trim each label and uppercase it.
- **Phase 1 check:** verify the rule against every snapshot. Any label not in the table is mapped to `OTHER` and counted in the `unmappedLabels` metric, which the UI shows.

### Lookup table (`ingest/components.ts`, the single source)
For recalls, the key is the text before the first `:` in `Component`.

| ComponentGroup | NHTSA labels (complaint label or recall first segment) |
|---|---|
| `FUEL` | FUEL/PROPULSION SYSTEM · FUEL SYSTEM, GASOLINE · FUEL SYSTEM, DIESEL · FUEL SYSTEM, OTHER |
| `ENGINE` | ENGINE · ENGINE AND ENGINE COOLING |
| `POWERTRAIN` | POWER TRAIN |
| `BRAKES` | SERVICE BRAKES · SERVICE BRAKES, HYDRAULIC · SERVICE BRAKES, AIR · SERVICE BRAKES, ELECTRIC · PARKING BRAKE |
| `STEERING` | STEERING |
| `SUSPENSION` | SUSPENSION |
| `ELECTRICAL` | ELECTRICAL SYSTEM |
| `AIRBAGS` | AIR BAGS |
| `SEAT_BELTS` | SEAT BELTS |
| `SEATS` | SEATS |
| `STRUCTURE` | STRUCTURE |
| `LATCHES_LOCKS` | LATCHES/LOCKS/LINKAGES |
| `LIGHTING` | EXTERIOR LIGHTING · INTERIOR LIGHTING |
| `VISIBILITY` | VISIBILITY · VISIBILITY/WIPER |
| `WHEELS_TIRES` | WHEELS · TIRES |
| `DRIVER_ASSIST` | FORWARD COLLISION AVOIDANCE · LANE DEPARTURE · BACK OVER PREVENTION · ELECTRONIC STABILITY CONTROL (ESC) · TRACTION CONTROL SYSTEM |
| `SPEED_CONTROL` | VEHICLE SPEED CONTROL |
| `OTHER` | UNKNOWN OR OTHER · OTHER/I AM NOT SURE · EQUIPMENT · EQUIPMENT ADAPTIVE/MOBILITY · FIRERELATED · COMMUNICATION · CARRY HANDLE, SHELL, BASE · CHEST CLIP, BUCKLE, HARNESS (child-seat labels) · any unmapped label |

The labels after UNKNOWN OR OTHER in the `OTHER` row, plus TRACTION CONTROL SYSTEM, were found in the Phase 1 snapshots (2026-11-28). Two of them contain ", " inside the label, which confirms the split rule against real data.

### Rules
- **Multiple groups per complaint:** a complaint can belong to several groups, but counts **once per group**. Totals across groups are never summed or shown as a single number.
- **No subcomponents for complaints:** complaint labels are top-level only, so recall subcomponents (e.g. `:CALIPER`) are display-only and never used for matching.
- **EV ambiguity:** EV traction-battery recalls start with `ELECTRICAL SYSTEM`, while EV complaints often use `FUEL/PROPULSION SYSTEM`. This mismatch is a known limit. If a preset is an EV, the preset config may declare an explicit group alias, and the UI shows it.
- **No LLM is ever used for mapping.** The table has a test per row plus unmapped-label tests.

---

## 4. Required UI copy (exact strings)

These live as constants in `config.ts` and are copied into `CaseFile.disclaimers`.

| Id | Where | Copy |
|---|---|---|
| `ATTRIBUTION` | Footer of every page and every case view | Source: NHTSA (National Highway Traffic Safety Administration), via api.nhtsa.gov. Data snapshot: {dataSnapshotDate}. |
| `UNVERIFIED` | Case view, above the ledger | Complaints are unverified consumer reports submitted to NHTSA. They have not been confirmed as defects. |
| `NOT_AFFILIATED` | Footer and About | Autellio is an independent demo. It is not affiliated with or endorsed by NHTSA, the U.S. Department of Transportation, or any vehicle manufacturer. |
| `NO_RATES` | Verdict card | Counts are not rates: no sales or fleet denominator is available. |
| `REMEDY_PROXY` | Check B panel | Remedy-available date is estimated as recall report date + 60 days; actual availability varies. |
| `NOT_ADVICE` | Footer | For research and triage only. Not legal, safety, or purchasing advice. Check open recalls for a specific vehicle at nhtsa.gov/recalls. |
| `REDACTED` | Excerpt viewer | Excerpts are redacted to remove personal information and may be truncated. |

### Verdict display copy

| Verdict | Label | Sub-label |
|---|---|---|
| `WARRANTS_ENGINEERING_REVIEW` | Warrants engineering review | Public data shows a pattern worth a closer look by qualified engineers. |
| `WATCH` | Watch | Some signals, but the evidence has open questions. |
| `INSUFFICIENT_EVIDENCE` | Insufficient evidence | Public data isn't enough to support a conclusion. |

### Buyer summary templates (code-filled, never LLM)
- **Review:** "Public complaints about the {group} on the {year} {make} {model} show a pattern that {checksPhrase}. Check whether this vehicle's recalls were completed before buying."
- **Watch:** "Some public complaints about the {group} on the {year} {make} {model} show a pattern that {checksPhrase}, but the evidence is uncertain." (Changed 2026-11-28: the first wording was ungrammatical, as in "complaints … falls outside".)
- **Insufficient:** "Public complaint data about the {group} on the {year} {make} {model} isn't enough to draw a conclusion."
- **`checksPhrase`:** joined from fixed fragments:
  - A: "falls outside existing recall coverage"
  - B: "continues after the recall remedy"
  - C: "has been building steadily over time"

---

## 5. Privacy and PII redaction pipeline (`ingest/redact.ts`)

### Where it runs
**At ingest, before storage, display, or any LLM call.** Snapshots are committed **already redacted**, so the repo never holds raw narratives. Live fetches are redacted in memory before anything else.

### Order of operations (applied to every free-text field)
1. **Drop fields:** `vin`, `products`, `manufacturer`, `Notes`.
2. **Normalize:** Unicode NFKC, collapse runs of whitespace.
3. **Emails:** `/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi` → `[EMAIL]`
4. **URLs:** `/\bhttps?:\/\/\S+|\bwww\.\S+/gi` → `[URL]`
5. **Phone numbers (US formats):** `/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g` → `[PHONE]`
6. **VIN-like tokens:** `/\b[A-HJ-NPR-Z0-9]{17}\b/g` → `[VIN]`. Also 11-character VIN prefixes adjacent to "VIN": `/\bVIN[:#\s]*[A-HJ-NPR-Z0-9]{8,17}\b/gi` → `VIN [VIN]`
7. **Long ID numbers** (accounts, case or claim numbers, plates written as digits): standalone runs of 7+ digits → `[ID]`. Kept as they are:
   - runs followed by "mile"/"miles"/"mi";
   - hyphenated part-number segments (e.g. `LJ6Z-1234567-B`);
   - thousands with commas (e.g. `45,000`).
8. **Street addresses:**
   - **Mixed case:** a 1–6 digit number, then 1–4 words, then a street suffix. The words can be capitalized words, a compass letter (`N`, `S`, `E`, `W`), or ordinals (`16th`). The suffixes are St, Ave, Rd, Blvd, Dr, Ln, Way, Ct, Pl, Hwy, Pkwy and their long forms.
   - **All caps:** a **3–6** digit number, then all-caps words, then a suffix. HWY and HIGHWAY are excluded, so "AT 65 MPH ON THE HWY" stays intact.
   - **State and ZIP:** a two-letter state code plus ZIP, only after a comma and not followed by a mileage unit.

   All three become `[ADDRESS]`. Two leaks found by inspecting the Phase 1 snapshots (`525 N 16th St` and an all-caps `… AVE` dealer address) drove these patterns, and both are now regression tests.
9. **Personal names (rule-based):**
   - **Replacement:** honorific + name is replaced as a whole by `[NAME]`. For the other patterns, the trigger words are kept and only the name part becomes `[NAME]`.
   - **Case-sensitivity:** trigger words match case-insensitively. The name part must be case-sensitive: `[A-Z][a-z]+`, 1–2 words. Implement this as a case-insensitive trigger match followed by a case-sensitive check of the next tokens, **never one regex with the `/i` flag** (that would make `[A-Z]` match lowercase words).
   - **Stop list:** a capitalized word on the stop list is never treated as a name. The list covers the case's make and model, all makes in `presets.json`, days, months, US state names, and common sentence starters (The, This, It, I, My, We, They, When, After, While, Then).
   - Honorific + capitalized words: `\b(?:Mr|Mrs|Ms|Miss|Dr)\.?\s+Name(?:\s+Name)?`
   - Self-identification: `\b(?:my name is|this is)\s+Name(?:\s+Name)?`
   - Role + name: `\b(?:advisor|adviser|manager|technician|tech|mechanic|salesman|salesperson|rep|representative|agent|supervisor)\s+(?:named\s+)?Name(?:\s+Name)?` (the role is kept)
   - Sign-off at the end of text: `(?:thanks|thank you|regards|sincerely),?\s+Name(?:\s+Name)?\s*$`
10. **NHTSA masks:** existing masks like `XXX` (seen in about 5% of narratives) are kept as they are.
11. **Truncate:** stored narrative ≤ 2,000 chars; LLM input ≤ 900 chars (reduced from 1,200 after the first live run, to stay inside the token cap); displayed excerpt ≤ 600 chars, with an ellipsis.

The function returns `{ text, hits: { email, url, phone, vin, id, address, name } }`. The hit counts are stored in the snapshot's `redaction` block and shown as a "Privacy" metric.

### Residual-risk controls
- **G5_PII scan:** the same detectors run on every LLM output and tool summary before emit (AGENTS.md §6).
- **Repo scan:** `scripts/scan-pii.ts` scans the free-text fields in `data/**` and fails on any detector hit. Public ODI complaint numbers that appear in our own snapshots are masked first, the same rule as G5. Any other 6–9 digit number still counts as an ID.
- **Prompt rule:** agents are told never to repeat names, contact details, or IDs.
- **Accepted limit:** rule-based name detection is imperfect. Unknown capitalized names without a trigger word may survive. This is mitigated because NHTSA narratives rarely contain them (0 honorific-name hits across 244 sampled), and because excerpts are short and attributed.

### Required redaction tests
All test inputs are synthetic. Never commit real personal data as a fixture.

| # | Input | Expected output |
|---|---|---|
| R1 | `Call me at (555) 013-2468 please` | `Call me at [PHONE] please` |
| R2 | `email jdoe.test@example.com for info` | `email [EMAIL] for info` |
| R3 | `VIN 1FMCU9G60NUA00000 was checked` | `VIN [VIN] was checked` |
| R4 | `I live at 1200 Maple Grove Ave in town` | `I live at [ADDRESS] in town` |
| R5 | `Springfield, IL 62704` | `Springfield, [ADDRESS]` |
| R6 | `service advisor named Jordan Testperson said` | `service advisor named [NAME] said` |
| R7 | `Mr. Sample told me to wait` | `[NAME] told me to wait` |
| R8 | `Thank you, Alex Example` | `Thank you, [NAME]` |
| R9 | `Claim number 123456789 was denied` | `Claim number [ID] was denied` |
| R10 | `at 45,000 miles the engine stalled` | unchanged (mileage kept) |
| R11 | `the car has 1234567 miles` | unchanged (followed by "miles") |
| R12 | `THE CONTACT OWNS A 2022 FORD ESCAPE` | unchanged (no false positive on all-caps NHTSA style) |
| R13 | `the advisor said wait` | unchanged ("said" is lowercase, so it isn't a name) |
| R13b | `This is Ford's problem` | unchanged ("Ford" is on the stop list) |
| R13c | `thank you so much` | unchanged (lowercase after the sign-off) |
| R14 | `visit www.example.com/recall` | `visit [URL]` |
| R15 | Idempotence: `redact(redact(x)) === redact(x)` for all of the above | holds |

---

## 6. Offline fixtures: snapshots and replays ($0)

### Snapshot file (`data/snapshots/{MAKE}_{MODEL}_{YEAR}.json`)
```json
{
  "schemaVersion": 1,
  "vehicle": { "make": "FORD", "model": "ESCAPE", "modelYear": 2022 },
  "fetchedAt": "2026-11-28T10:00:00Z",
  "sources": ["https://api.nhtsa.gov/complaints/complaintsByVehicle?...", "https://api.nhtsa.gov/recalls/recallsByVehicle?..."],
  "rawCounts": { "complaints": 244, "recalls": 19 },
  "complaints": [ { "odi": "11780071", "groups": ["POWERTRAIN","OTHER","FUEL"], "labels": ["POWER TRAIN","UNKNOWN OR OTHER","FUEL/PROPULSION SYSTEM"],
                    "crash": false, "fire": false, "injuries": 0, "deaths": 0,
                    "incidentDate": "2026-11-23", "filedDate": "2026-11-24", "narrative": "<redacted, ≤2000 chars>" } ],
  "recalls": [ { "campaign": "21V922000", "groups": ["BRAKES"], "componentPath": "SERVICE BRAKES, HYDRAULIC:FOUNDATION COMPONENTS:DISC:CALIPER",
                 "reportReceivedDate": "2021-11-24", "summary": "<redacted>", "consequence": "<redacted>", "remedy": "<redacted>",
                 "parkIt": false, "parkOutSide": false, "overTheAirUpdate": false } ],
  "metrics": { "unmappedLabels": 0, "unparsedDates": 0 },
  "redaction": { "version": 1, "hits": { "email": 0, "url": 0, "phone": 1, "vin": 0, "id": 0, "address": 0, "name": 0 } }
}
```
- **Committed after:** `scan-pii.mjs` passes on the file.
- **Data snapshot date:** `fetchedAt` is the `dataSnapshotDate` shown in the UI.
- **No refresh during judging,** so results stay reproducible.

### Replay file (`data/replays/{presetId}.json`)
```json
{
  "schemaVersion": 1,
  "presetId": "ford-escape-2022-fuel",
  "recordedAt": "2026-11-29T12:00:00Z",
  "promptVersion": "v1",
  "models": { "investigator": "claude-sonnet-5-5", "reader": "claude-haiku", "skeptic": "claude-sonnet-5-5" },
  "caps": { "MAX_ROUNDS": 2, "MAX_BRANCHES": 3, "MAX_REVISIONS": 1, "MAX_LLM_CALLS": 12, "MAX_RUN_TOKENS": 80000, "MAX_NARRATIVES_CODED": 40 },
  "dataSnapshotDate": "2026-11-28",
  "recordedCostUsd": 0.0,
  "events": [ "…AutellioEvent[] exactly as streamed (ARCHITECTURE.md §4)…" ],
  "caseFile": { "…CaseFile…" }
}
```

### Replay rules
1. **Recorded honestly.** Recordings come only from real orchestrator runs (`scripts/record-replay.mjs`). They are **never hand-edited.** If a run is bad, fix the code and re-record.
2. **Validated before commit:** the zod schema, `scan-pii.mjs`, and `scan-secrets.mjs` must all pass.
3. **Playback spends nothing.** It makes zero LLM and zero NHTSA calls and works with the kill switch on and with no LiteLLM env vars set.
4. **Labeled as a replay.** The UI always marks it "Recorded run — {recordedAt}" and shows the original recorded cost.
5. **Re-recorded when needed.** Re-record whenever prompts, caps, thresholds, or the event schema change. A stale `promptVersion` fails the replay schema test.

---

## 7. Wording rules (gate G4, `gates/wording.ts`)

All patterns are case-insensitive and run on every LLM-authored string. The verdict label is fixed by code, so the LLM never writes it.

| Banned (regex) | Why | Allowed alternative |
|---|---|---|
| `\bdefect(s)?\s+(is\s+|are\s+)?(confirmed\|proven\|established)\b`, `\bconfirmed\s+defect` | Not established from complaints | "warrants engineering review" |
| `\bdefective\b` | Asserts a defect | "complaints describe…" |
| `\b(caus(e\|es\|ed\|ing)\|due to\|because of\|result(s\|ed)? (in\|from)\|leads? to)\b` | Causal claim | "complaints report X alongside Y" |
| `\broot cause\b` | Causal | "a pattern for engineers to examine" |
| `%\|\bpercent\b\|\brate\b\|\bper (vehicle\|car\|1,?000)\b\|\bincidence\b\|\bfrequency\b` | No denominators | "N complaints" (from the ledger) |
| `\b(dangerous\|unsafe\|deadly\|death ?trap)\b` | Alarmist, unverifiable | "complaints mention crash/fire/injury" |
| `\b(lemon\|avoid this car\|do not buy\|don't buy)\b` | Purchasing advice | Buyer summary template only |
| `\b(guarantee[sd]?\|certainly\|definitely\|proves?)\b` | Overclaiming | "suggests", "is consistent with" |
| `\b(the )?recall (failed\|didn't work\|did not work)\b` | Unproven remedy failure | "complaints continue after the remedy date" |
| `\bNHTSA (says\|confirms\|found)\b` | False attribution | "NHTSA data shows N complaints" |

### Rules for G4
- **What G4 checks:**
  - **Claims and agent notes:** all rows apply.
  - **Skeptic objections:** every row applies **except the causal, root-cause, and rates rows**. Objections are caveats about the evidence, not findings, for example:
    - "may be due to a reporting spike"
    - "no rate can be computed"
    - "no root cause is established"

    Banning those words in objections would mute the Skeptic.
  - **Quotes:** verbatim consumer text, exempt from G4 but never from G5. They are displayed as quotes with attribution.
- **The only verdict labels:** "Warrants engineering review", "Watch", and "Insufficient evidence".

---

## 8. Key and secret hygiene

- **Where keys live:** `LITELLM_API_KEY`, `LITELLM_BASE_URL`, and `LITELLM_MODEL` are only in `.env.local` (git-ignored by `.env*` with `!.env.example`) and in Vercel env vars marked **Sensitive**, set for Production only.
- **Where keys are read:** only in `src/lib/llm.ts` (`server-only`). They are never sent to the client, written to logs, stored in trace events or replays, or put in error messages.
- **Error scrubbing:** `llm.ts` errors are mapped to `UPSTREAM_LLM` with a generic message. Upstream response bodies aren't forwarded.
- **`scripts/scan-secrets.mjs` patterns** (run on tracked files and `git log -p`):
  - `sk-[A-Za-z0-9_-]{16,}`
  - `LITELLM_API_KEY\s*=\s*\S+` (outside `.env.example`)
  - `Bearer\s+[A-Za-z0-9._-]{20,}`
  - any committed `.env` except `.env.example`
- **Before every commit:** `git status`, `git diff --staged`, then `scan-secrets.mjs`. A hit blocks the commit.
- **If a key ever leaks:**
  1. Stop and tell the owner.
  2. Treat the key as compromised: the owner rotates it with the organizers.
  3. Purge the history before the repo is made public.

---

## 9. Budget and rate-limit safeguards

| Layer | Control |
|---|---|
| Per run | `MAX_LLM_CALLS=12`, `MAX_RUN_TOKENS=80000`, `MAX_ROUNDS=2`, `MAX_BRANCHES=3`, `MAX_REVISIONS=1`, `MAX_NARRATIVES_CODED=40`; preflight before every call; shedding order (ARCHITECTURE §3) |
| Per call | `max_tokens` per agent (AGENTS.md §1); at most 2 transport retries; 30 s timeout |
| Per IP | 60 replay requests/min (best-effort, in-memory). Live runs have no per-visitor quota or passcode, so judges are never blocked |
| Per instance | 2 concurrent live runs; at most 3 parallel LLM calls per run (well under 60 RPM) |
| Global | `AUTELLIO_LIVE_ENABLED` kill switch (default `false`); auto-disable for the instance on a budget-exhausted error; the LiteLLM key's own $25 cap |
| Development | `npm test` and `npm run build` make zero LLM calls. Every real call logs model, tokens, latency, and gateway-reported cost. `npm run record` refuses to run without `--confirm-spend` and aborts past $1.00 of reported cost. Prefer recorded fixtures |

### Spend plan (guidance, revisited after the Phase 1 cost measurement)
- **Development and recording:** at most $8.
- **Reserved for judging, through mid-December:** at least $15.
- **Safety margin:** about $2.

If measured spend crosses $15 before submission, live mode ships with `AUTELLIO_LIVE_ENABLED=false` and the demo runs on replays.
