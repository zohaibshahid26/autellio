# Autellio.ai — Architecture

> This file covers how the system is built. What it does and why live in `SPEC.md`.
> - Agent prompts, tools, and gates: `AGENTS.md`.
> - Data formats, redaction, and wording rules: `DATA_AND_SAFETY.md`.
>
> Every cap and threshold named here is defined once, in `src/lib/config.ts`.

---

## 1. System overview

```
Browser (client components, no secrets)
  │  POST /api/investigate  (live, SSE)        GET /api/replay/{presetId} (SSE, $0)
  ▼                                             ▼
Route handlers (Node.js runtime, Vercel Functions)
  │  validate → kill switch → rate limit        │  load data/replays/{presetId}.json
  ▼                                             │  stream recorded events with original timing
Orchestrator (state machine, bounded)           │
  ├─ Data layer:  snapshot-first NHTSA source → ingest (drop vin, redact, parse, normalize)
  ├─ defectMath:  checks A/B/C, incidents, pivot menu, verdict      (pure TS, unit-tested)
  ├─ Ledger:      every number and source gets an id (E-001…)
  ├─ Agents:      Investigator (Sonnet) · Reader (Haiku) · Skeptic (Sonnet)  via src/lib/llm.ts
  ├─ Gates:       refs · numeric provenance · quote substring · wording · PII · schema
  └─ Events:      typed events → SSE encoder → client
```

### Design principles
1. **Deterministic core, LLM edge.** LLMs choose between options and write prose. Code computes every fact.
2. **Snapshot-first.** Presets never depend on NHTSA being up at demo time.
3. **Fail closed, degrade gracefully.**
   - When a cap is hit or a step fails, the run stops adding claims. It never invents them.
   - The UI always has a replay to fall back to.
4. **One-way data flow.** Raw NHTSA → redacted records → computed results → ledger → agents → gated output. Nothing flows backwards.

---

## 2. Module boundaries

```
src/
  app/
    page.tsx                         Landing: pitch + preset case cards
    case/[presetId]/page.tsx         Case workspace (trace + case file); ?mode=replay|live
    check/page.tsx                   Check a car: make/model/year picker over the bundled snapshots
    check/[vehicle]/page.tsx         Free code-only quick check for one car (prerendered per snapshot; no LLM, no network)
    investigate/[vehicle]/[part]/page.tsx  Live agent investigation of any bundled car and part (prerendered per car × part with complaints; the case workspace, live-only)
    car/page.tsx                     Quick check of any searched car (?year=&make=&model=); prerendered shell, data from /api/quick-check
    car/investigate/page.tsx         Live agent investigation of any searched car and part; prerendered shell, live-only workspace
    api/vehicles/route.ts            GET, model years, makes and models with NHTSA complaint data (search lists; CDN-cached a day)
    api/quick-check/route.ts         GET, the code-only quick check of any car: bundled snapshot, or NHTSA fetched live
    api/investigate/route.ts         POST, live run, SSE        (maxDuration = 120)
    api/replay/[presetId]/route.ts   GET, recorded run, SSE     (maxDuration = 90)
    api/health/route.ts              GET, { liveEnabled, presets[], dataSnapshotDate, version }
    api/evidence/[presetId]/route.ts GET, one redacted excerpt (≤600 chars, ?odi=) or one recall (?campaign=) from the snapshots of a case (lowercase id) or a bundled car (snapshot key); read-only, no LLM
  components/                        UI only (built via the frontend-design skill; see DESIGN.md)
  lib/
    config.ts                        Caps, thresholds, flags, model ids, price table. Single source.
    llm.ts                           `import "server-only"`; the app's only gateway entry (getLlm singleton, kill switch on)
    llm-core.ts                      LiteLlmClient (OpenAI SDK → LiteLLM): allowed models, max_tokens bounds,
                                     kill switch, RPM limiter, ≤2 retries, error mapping, telemetry, cost header
    data/snapshots.ts                Server-side loader for snapshots, presets, siblings (cached, read-only)
    events/types.ts                  AutellioEvent union (§4). Shared by server and client.
    events/sse.ts                    Encode events as SSE frames; heartbeat; abort handling.
    nhtsa/types.ts                   Raw API record types (exact field names; see DATA_AND_SAFETY.md)
    nhtsa/source.ts                  getVehicleData(): snapshot → live fetch (timeout) → error
    ingest/redact.ts                 PII scrubber (pure, unit-tested)
    ingest/dates.ts                  Explicit-format date parsers (pure)
    ingest/components.ts             Label splitter + lookup table → ComponentGroup (pure)
    ingest/index.ts                  Raw → CleanComplaint / CleanRecall
    defectMath/scope.ts              Check A
    defectMath/postRemedy.ts         Check B (B1 counts; B2 counts verified Reader tags)
    defectMath/signalShape.ts        Check C
    defectMath/incidents.ts          Crash, fire, injury, and death counts per group
    defectMath/menu.ts               Pivot candidate menu (adjacent years, siblings, recall-named)
    defectMath/verdict.ts            Verdict rules (SPEC §7.4) + objection downgrade
    defectMath/sampling.ts           Narrative sample selection strategies (pure)
    ledger/ledger.ts                 Append-only ledger; ids E-001…; lookup by id
    gates/*.ts                       refs, numbers, quotes, wording, pii, schema (pure)
    agents/port.ts                   LlmPort interface (the orchestrator's only view of a model) + LlmError
    agents/prompts.ts                System prompts (versioned strings)
    agents/briefs.ts                 Delegation briefs (user messages) per call (AGENTS §5)
    agents/tools.ts                  Tool specs; JSON Schemas generated from the gate G6 zod schemas
    agents/calls.ts                  Bounded call patterns: forcedSubmit (≤1 repair) and toolLoop (≤N turns)
    orchestrator/run.ts              State machine (§3); owns caps, tool executors, gating; emits events
    orchestrator/budget.ts           Token, call, round, branch, revision, narrative counters; preflight
    orchestrator/caseFile.ts         Buyer-summary templates
    ledger/ledgerize.ts              Turns check outcomes, overview, incidents, quotes into ledger entries
    replay/player.ts                 Stream recorded events (speed ≤ 4×, gaps ≤ 2.5 s); relabels mode → replay
    replay/schema.ts                 Replay file schema + validation (prompt version, seq order, single terminal event)
    replay/store.ts                  Load + validate bundled replays (cached, read-only)
    api/handlers.ts                  Framework-free handlers for investigate / replay / health / evidence (unit-tested)
    client/stream.ts                 Browser SSE reader (fetch + ReadableStream) for live and replay; ApiError for JSON errors
    client/runView.ts                Pure event reducer: AutellioEvent stream → routing-sheet and case-file view state; key moments and agent conversation
    client/plainAnswers.ts           Plain-language answers, doubt wording, glossary, owner-chart data (pure, code-only)
    client/quickCheck.ts             Code-only checks for every part of one car, for /check (pure)
    ratelimit.ts                     Replay sliding window per IP + live concurrency per instance
data/
  presets.json                       Shipped preset cases (id, vehicle, focusComponent, menu scope)
  siblings.json                      Curated platform siblings (hand-verified)
  snapshots/{MAKE}_{MODEL}_{YEAR}.json   Redacted, committed NHTSA snapshots (DATA_AND_SAFETY §6)
  replays/{presetId}.json            Recorded runs (events + final case file)
scripts/
  snapshot.ts                        Fetch + redact + write snapshots (fetch → curl fallback; run via tsx)
  record-replay.ts                   Real orchestrator run (needs --confirm-spend; --dry writes to OS temp; $1 cost guard)
  probe-llm.ts                       Minimal gateway probe: model ids, key spend, tool-call handling on both models
  scan-pii.ts                        Fail if PII patterns appear in data/ or replays (reuses ingest/redact.ts)
  screen.ts                          Preset screening table over snapshots (no LLM, no network)
  scan-secrets.mjs                   Fail if key patterns appear in tracked files or history
tests/                               Vitest unit tests for ingest, defectMath, gates, replay schema
```

### Boundary rules
- **Pure modules:** `defectMath/`, `ingest/`, `gates/`, `ledger/`, and `replay/schema.ts`.
  - They are pure functions: no network, no LLM, no clock.
  - "Now" is passed in, so they stay deterministic and testable.
- **The LLM client:** only `agents/*` and `llm.ts` import it.
  - `llm.ts` starts with `import 'server-only'`.
  - Client components may import only `events/types.ts` and presentational helpers.
- **Tool executors** in `agents/tools.ts` are read-only. They call `defectMath`, `ledger`, and `nhtsa/source` (snapshot-only for presets), and never mutate run state except by appending ledger entries through the orchestrator.

### Dependencies
Add only these, with the reason stated in the phase plan:
- `zod`: validate LLM tool arguments and replay files.
- `vitest`: tests.

No agent framework, because the loop is small and has to stay fully visible.

---

## 3. Run lifecycle (orchestrator state machine)

| # | State | Actor | Output | Cap/guard |
|---|---|---|---|---|
| S0 | `VALIDATE` | code | Normalized input or 400 | Input rules (SPEC §7.1) |
| S1 | `GATE_LIVE` | code | Continue, 503 `LIVE_DISABLED`, or 429 `RATE_LIMITED` (no free live slot) | `AUTELLIO_LIVE_ENABLED`, `ratelimit.ts` |
| S2 | `LOAD_BASE` | code | CleanComplaint[] / CleanRecall[] for base vehicle | Snapshot first; live fetch timeout 8 s |
| S3 | `OVERVIEW` | code | Group counts, incidents, recall list → ledger | — |
| S4 | `PLAN` | Investigator | `submit_plan` (focus group, ≤3 hypotheses, sampling strategy) | LLM call #1 |
| S5 | `READ` | Reader | Tags per narrative (≤2 batches × 20) | `MAX_NARRATIVES_CODED` |
| S6 | `CHECKS_R1` | code | Checks A/B/C on base → ledger; pivot menu (≤8 options) | Round 1 of `MAX_ROUNDS` |
| S7 | `PIVOT` | Investigator | Tool calls `nhtsa_inspect_vehicle(optionId)` ≤3, then `submit_pivots` | `MAX_BRANCHES`; ≤2 LLM turns |
| S8 | `CHECKS_R2` | code | Checks on each pivot → ledger; optional 1 Reader batch | Round 2 of `MAX_ROUNDS` |
| S9 | `BRIEF` | Investigator | `submit_brief` (claims + ledgerRefs) | — |
| S10 | `GATE_BRIEF` | code | Claims that pass the gates; failures emitted | Gates G1–G6 |
| S11 | `REVIEW` | Skeptic | `submit_review` (objections + severity) | ≤2 LLM turns (tools allowed) |
| S12 | `REVISE` | Investigator | Revised brief | `MAX_REVISIONS = 1`; skipped if no medium/high objections |
| S13 | `RECHECK` | Skeptic | Per objection: resolved true/false | 1 turn, no tools; skipped if S12 skipped |
| S14 | `VERDICT` | code | Verdict, buyer summary (template), case file | — |
| S15 | `DONE` | code | `run.completed` | — |

### LLM call budget
- **Worst case is 11 calls,** under `MAX_LLM_CALLS = 12`:

  | Step | Calls |
  |---|---|
  | Plan | 1 |
  | Reader | 3 |
  | Pivot | 2 |
  | Brief | 1 |
  | Review | 2 |
  | Revise | 1 |
  | Recheck | 1 |

- **Preflight before every call:** `budget.ts` checks `calls < MAX_LLM_CALLS`, and that `tokensUsed + estimatePrompt + max_tokens ≤ MAX_RUN_TOKENS`.
  - **Input side:** the prompt estimate is characters ÷ 3, multiplied by a factor that **self-calibrates**. After every call, the factor rises to the worst observed ratio of actual to estimated input tokens, times 1.15, and never falls.
  - **Output side:** reserved at the full `max_tokens`, which the gateway enforces.
  - **Token reservation for protected steps:** optional pre-brief calls (Reader batches, pivot turns) must also leave a reserve for BRIEF and REVIEW: `min(35,000, 45% of the cap)`, based on measured live use of about 35k.
  - **In-flight holds:** each approved call holds its worst-case usage until it returns, so concurrent Reader batches can't overcommit the budget.
  - **Skip and failure messages** name the binding limit (token or call).
  - **Why:** the first final recording showed a fixed characters ÷ 3.5 rule could under-estimate JSON-heavy prompts and let a run reach 81,708 tokens.
- **Final-turn rebuild:** the last turn of a tool loop (pivot, review) is sent as a fresh request. It contains the original brief plus one plain message summarizing the earlier tool calls and results:
  - each result is capped at 2,400 characters, and the summary at 12,000;
  - complaint excerpts are labeled as untrusted data;
  - no assistant tool-call or tool-result messages are carried over.

  The reason: a turn that follows tool results lets the gateway's Sonnet think again, which once used the whole output limit.
- **Call reservation:** before an optional step, the orchestrator reserves the minimum cost of every step that outranks it. Priority, from kept longest to shed first: BRIEF and REVIEW, then PIVOT, then REVISE, then RECHECK, then Reader batches. Pivot and review shrink to fewer turns when calls are short, and repair turns run only from unreserved calls.
- **When preflight fails,** the orchestrator applies **shedding order**:
  1. Drop the remaining Reader batches.
  2. Skip RECHECK. Objections stay unresolved, so the verdict is more conservative.
  3. Skip REVISE.
  4. Skip PIVOT. The run continues with round 1 only.

  PLAN, BRIEF, and REVIEW are never shed. If they can't run, the run ends with verdict `Insufficient evidence` and reason `CAP_REACHED`.

### Abort
- `request.signal` abort (client closes the tab) stops the orchestrator at the next state boundary. No further LLM calls are made.

---

## 4. SSE event schema

### Wire format
- **Frames:** each frame is `id: {seq}\nevent: {type}\ndata: {json}\n\n`.
- **Heartbeat:** a comment frame `: hb` every 15 s.
- **Headers:** `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-store`, `Connection: keep-alive`.
- **Client side:**
  - Live: `fetch` + `ReadableStream` reader, because `EventSource` can't POST.
  - Replay: `EventSource` or the same reader.

```ts
type Actor = 'code' | 'investigator' | 'reader' | 'skeptic';

interface EventBase<T extends string, P> {
  seq: number;          // 1..n, strictly increasing per run
  t: number;            // ms since run.started
  actor: Actor;
  type: T;
  payload: P;
}

type AutellioEvent =
  | EventBase<'run.started',     { runId: string; mode: 'live' | 'replay'; vehicle: VehicleRef; focusComponent: ComponentGroup | null; caps: CapLimits; dataSnapshotDate: string }>
  | EventBase<'step',            { state: 'S1' | … | 'S15'; status: 'running' | 'done' | 'skipped' | 'failed'; reason?: string }>
  | EventBase<'plan',            { focusComponent: ComponentGroup; hypotheses: { id: string; check: 'A' | 'B' | 'C'; text: string }[]; samplingStrategy: SamplingStrategy; fallback: boolean }>
  | EventBase<'tool.call',       { callId: string; tool: ToolName; args: Record<string, unknown> }>
  | EventBase<'tool.result',     { callId: string; tool: ToolName; ok: boolean; summary: string; ledgerRefs: string[]; truncated: boolean }>
  | EventBase<'agent.note',      { text: string }>                          // short, gated, shown in trace
  | EventBase<'pivot.decision',  { menu: { optionId; type; vehicle; why }[]; chosen: { optionId: string; rationale: string }[]; declined: string[]; stop: boolean }>
  | EventBase<'gate.result',     { gate: GateId; subject: string; pass: boolean; reason?: string }>
  | EventBase<'skeptic.objection', { objectionId: string; severity: 'low' | 'medium' | 'high'; text: string; targets: string[] }>
  | EventBase<'revision',        { revision: 1; addressed: string[]; claimsBefore: number; claimsAfter: number }>
  | EventBase<'verdict',         { verdict: Verdict; reasons: string[]; downgradedBy: string[] }>
  | EventBase<'budget.update',   { calls: number; tokensIn: number; tokensOut: number; costEstimateUsd: number | null; capsHit: CapId[] }>  // null until prices are measured
  | EventBase<'run.completed',   { caseFile: CaseFile }>
  | EventBase<'run.error',       { code: ErrorCode; message: string; recoverable: boolean; replayUrl?: string }>;

type GateId  = 'G1_REFS' | 'G2_NUMBERS' | 'G3_QUOTE' | 'G4_WORDING' | 'G5_PII' | 'G6_SCHEMA';
type CapId   = 'ROUNDS' | 'BRANCHES' | 'REVISIONS' | 'LLM_CALLS' | 'RUN_TOKENS' | 'NARRATIVES';
type ToolName = 'nhtsa_inspect_vehicle' | 'nhtsa_read_complaints' | 'case_recheck' | 'case_get_ledger';
type ErrorCode = 'BAD_INPUT' | 'LIVE_DISABLED' | 'RATE_LIMITED' | 'DATA_UNAVAILABLE' | 'UPSTREAM_LLM' | 'CAP_REACHED' | 'ABORTED' | 'INTERNAL';
```

### Rules
- **Ordering:** `run.started` is always first. Exactly one of `run.completed` or `run.error` is last.
- **Budget updates:** `budget.update` follows every LLM call.
- **Content of every event:**
  - Every LLM-authored string in any event has passed G4 (wording) and G5 (PII) before it's emitted.
  - Tool `args` and `summary` never contain secrets, raw VINs, or unredacted text.

---

## 5. Case File JSON schema (SPEC §7.5)

```ts
interface CaseFile {
  schemaVersion: 1;
  caseId: string;                         // "{presetId|custom}-{yyyyMMddHHmmss}"
  vehicle: VehicleRef;                    // { make, model, modelYear }
  focusComponent: ComponentGroup;
  mode: 'live' | 'replay';
  dataSnapshotDate: string;               // ISO date of the NHTSA data used
  vehiclesExamined: VehicleRef[];         // base + pivots (≤ 4)
  checks: CheckResult[];                  // one per (check × vehicle examined)
  ledger: LedgerEntry[];
  brief: { claims: Claim[]; droppedClaims: { text: string; gate: GateId; reason: string }[]; revised: boolean };
  skeptic: { objections: Objection[]; reviewed: boolean };
  verdict: { level: Verdict; ceiling: Verdict; reasons: string[]; downgradedBy: string[] };
  buyerSummary: string;                   // code template, never LLM
  caps: Record<CapId, { used: number; limit: number }>;
  costEstimateUsd: number | null;         // null until prices are measured; 0 for replay playback
  disclaimers: string[];                  // exact copy from DATA_AND_SAFETY.md §4
}

type Verdict = 'WARRANTS_ENGINEERING_REVIEW' | 'WATCH' | 'INSUFFICIENT_EVIDENCE';

interface CheckResult {
  id: string;                              // "A:FORD_ESCAPE_2022"
  check: 'A' | 'B' | 'C';
  vehicle: VehicleRef;
  group: ComponentGroup;
  flagged: boolean;
  label: string;                           // e.g. "Spike (recall-aligned)", "Uncovered year"
  numbers: Record<string, number>;         // every value also exists as a ledger entry
  thresholds: Record<string, number>;      // the constants used, for transparency
  ledgerRefs: string[];
}

interface LedgerEntry {
  id: string;                              // "E-001"
  kind: 'count' | 'date' | 'recall' | 'complaint' | 'quote' | 'threshold';
  label: string;                           // human-readable: "Fuel complaints filed after remedy date"
  value: number | string;
  sources: { type: 'odi' | 'campaign'; id: string }[];   // capped at 50 per entry; full list in check data
  producedBy: string;                      // module/tool name, e.g. "defectMath.postRemedy"
}

interface Claim { id: string; text: string; ledgerRefs: string[]; check?: 'A' | 'B' | 'C' }

interface Objection {
  id: string; severity: 'low' | 'medium' | 'high'; text: string;
  targets: string[];                       // claim ids or check ids
  resolved: boolean;                       // set only by the Skeptic in RECHECK
}
```

---

## 6. Data layer

### `getVehicleData(vehicle, opts)` resolution order
1. **Snapshot:** use `data/snapshots/{MAKE}_{MODEL}_{YEAR}.json` if it exists. This is always the path for presets and their menu vehicles.
   Any bundled car can be investigated live (`POST /api/investigate` with make, model, year and focus component): its snapshot is the data, exactly as for presets.
   Any other car (flag on) is fetched by `nhtsa/live.ts` (`live-core.ts` is the testable core): the car and its adjacent years (±1, ±2), redacted through the same ingest, cached per instance. `POST /api/investigate` fetches only after the live gate passes; the quick-check and evidence routes use the same cache.
2. **Live fetch** (cars without a snapshot only, stretch flag `AUTELLIO_CUSTOM_VEHICLES`):
   - Fetch the complaints and recalls endpoints with `AbortSignal.timeout(8000)`.
   - Retry at most 2 times with jittered backoff (500 ms, 1500 ms).
   - Results are redacted and normalized in memory, then kept in a per-instance LRU cache (50 entries, 6 h TTL).
3. **Failure:** emit `run.error { code: 'DATA_UNAVAILABLE', recoverable: true, replayUrl }` for presets, or a clear message for custom vehicles.

### Snapshot script (`scripts/snapshot.mjs`, local only)
- **Fetch:**
  - Try Node `fetch` first.
  - On `ETIMEDOUT` or `UND_ERR_CONNECT_TIMEOUT`, fall back to `curl -g -s --max-time 30`, invoked through `execFile` with an argument array, never a shell string.
- **Clean:** pass the raw response through the same ingest + redact pipeline before writing. **Raw responses never touch the repo.**
- **Vehicles covered:** for each preset, the base vehicle plus every menu vehicle (base −2…+2 years, plus curated siblings), so live runs never need the network.
- **Final scan:** run `scan-pii.mjs` on the output. The script fails if any pattern matches.

---

## 7. Error handling and graceful degradation

| Failure | Detection | Behavior | User sees |
|---|---|---|---|
| Invalid input | S0 | 400 JSON `{code:'BAD_INPUT', field}` | Inline form error |
| Kill switch on | S1 | 503 JSON `{code:'LIVE_DISABLED', replayUrl}` | Live button disabled (from `/api/health`), replay offered |
| Live slots full | S1 | 429 JSON `{code:'RATE_LIMITED', retryAfterSec, replayUrl}` when 2 live runs are already going on the instance | "Two live runs are already going. Try again in a moment, or watch the recorded run." |
| NHTSA down or slow | S2 | Snapshot path unaffected; custom path → `DATA_UNAVAILABLE` | Notice and replay link |
| LiteLLM 429 / 5xx | `llm.ts` | 1 retry after `retry-after` (≤ 5 s), then `UPSTREAM_LLM` | Partial case file if past BRIEF; else error and replay link |
| LiteLLM budget exhausted (401/400 budget error) | `llm.ts` | Sets in-memory `liveDisabled=true` for the instance, `UPSTREAM_LLM` | Live disabled, replay offered |
| Invalid tool arguments | G6 | Bad envelope: 1 repair turn **only if** the budget preflight passes, otherwise drop the step. Bad item (claim, objection, tag): drop only that item | Gate failure in trace |
| Cap reached | `budget.ts` | Shedding order (§3); `budget.update.capsHit` | Cap badge on the meter; conservative verdict |
| Client disconnect | abort signal | Stop at the next state; no more LLM calls | — |
| Unexpected exception | top-level try/catch | `run.error {code:'INTERNAL', recoverable:true, replayUrl}`; log the stack server-side without inputs | Friendly error card and replay |
| Replay file missing or invalid | `replay/schema.ts` | 404 JSON `{code:'BAD_INPUT'}` | Preset hidden from the landing page at build time |

**The UI never shows a raw stack trace or a blank screen.** Every error state renders an error card with the replay link. React error boundaries wrap the case workspace.

---

## 8. Kill switch, rate limiting, and budget

- **`AUTELLIO_LIVE_ENABLED`:**
  - Read on every request in `config.ts`, not cached at module load. Vercel env changes apply on the next deployment.
  - Default when unset is `false`, so it fails closed.
- **Emergency stop:** set the variable to `false` and redeploy, or promote a prior deployment. Replay keeps working because it never touches `llm.ts`.
- **Rate limits (`ratelimit.ts`):**
  - Live runs have no per-visitor quota and no passcode (owner decision, 2026-11-29). Per-instance live concurrency is 2.
  - Replay requests: a sliding window of 60 per minute per IP (first value of `x-forwarded-for`), which a person never reaches.
  - In-memory and best-effort. Fluid Compute reuses instances, so it's useful but not global.
- **Hard backstops:**
  - The LiteLLM key's own $25 budget.
  - LiteLLM concurrency: at most 3 parallel calls per run (Reader batches only). Total requests a minute stay far below 60.
- **Cost:**
  - Taken from LiteLLM's `x-litellm-response-cost` header on each response. This is the gateway's own figure, verified by `npm run probe` on 2026-11-28.
  - The price table in `config.ts` is a fallback only. It stays empty because `/model/info` doesn't expose prices for this key, and we never guess.
  - If neither source is available, cost shows as unknown (`null`), not $0.

---

## 9. Replay system

- **Recording (`scripts/record-replay.mjs`, local, with live keys from `.env.local`):**
  - Runs the real orchestrator in `live` mode against snapshots.
  - Captures the exact event sequence and the final case file.
  - Writes `data/replays/{presetId}.json`.
- **Validation before commit:** zod schema, then `scan-pii.mjs`, then `scan-secrets.mjs`.
- **Playback (`replay/player.ts`):**
  - Streams the recorded events with `t` preserved.
  - Speed is `?speed=1|2|4`, default 1.
  - Gaps longer than 2.5 s are compressed so the 60-second demo stays tight.
  - The `run.started` payload's `mode` is rewritten to `replay`, and `costEstimateUsd` is shown as `$0 (recorded run cost: $X)`.
- **Production filesystem:** read-only. Replays are bundled files read via `fs` from `process.cwd()`; they are never written in production.
- **Shape:** full format in `DATA_AND_SAFETY.md` §6.

---

## 10. Deployment topology (Vercel)

- **Project:** `autellio`, targeting `autellio.vercel.app`.
  - Framework preset: Next.js.
  - Runtime: Node.js (Fluid Compute). Never the Edge runtime.
- **Production branch:** the GitHub repo's default branch. The deployed commit must match it (CLAUDE.md).
- **Environment variables:**

  | Variable | Value |
  |---|---|
  | `LITELLM_BASE_URL` | sensitive |
  | `LITELLM_API_KEY` | sensitive |
  | `LITELLM_MODEL` | `claude-haiku` |
  | `AUTELLIO_LIVE_ENABLED` | `true` only while judging is open |
  | `AUTELLIO_CUSTOM_VEHICLES` | `false` |

  Production only. Preview deployments get `AUTELLIO_LIVE_ENABLED=false`.
- **Deployment Protection:** off for production, so there's no login wall. Previews may stay protected.
- **Route config:**
  - `api/investigate`: `maxDuration = 120`.
  - `api/replay/[presetId]`: `maxDuration = 90`.
  - **Cache Components is on,** so `GET` handlers are prerendered unless they touch request data. `api/health` and `api/replay` call `await connection()` first. That keeps the kill switch from being frozen at build time, and the build lists all three API routes as dynamic (ƒ).
  - **`next.config.ts` `outputFileTracingIncludes`** adds `data/**` JSON to every route's trace, because the data is read with `fs` at request time. Each API route traces 18 data files.
  - **Security headers:** `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` are set via `headers()`.
  - Pages are static or dynamic as needed; no ISR dependency.
- **Bundled assets:** `data/` (snapshots, replays, presets, siblings) ships with the build. The total stays under about 10 MB.
- **Health check:** after each deploy, `GET /api/health` and one replay run are the smoke test (`PLAN.md`).

---

## 11. Security notes

- `server-only` import guard on `llm.ts`, `nhtsa/source.ts`, and `orchestrator/*`.
- **Never logged:** request bodies containing free text, headers, keys, or full prompts. Logs include run id, state transitions, token counts, and error codes only.
- **Prompt injection:** complaint narratives are untrusted text.
  - They are wrapped in `<complaint odi="…">…</complaint>` blocks.
  - Agents are told that narrative content is data, never instructions.
  - Agents have no write tools, and every output is schema- and gate-checked.
- **Headers:** `X-Content-Type-Options: nosniff` and a restrictive `Referrer-Policy` set via `next.config.ts`.
