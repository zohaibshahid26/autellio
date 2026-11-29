# Autellio

**Did the recall fix hold?** Autellio investigates public NHTSA complaint and recall data for a vehicle. It shows where a recall missed, whether the fix held, and which defect signals are real, with evidence for every claim.

- **Live app:** https://autellio.vercel.app (no sign-in; recorded investigations play for $0)
- **Built for:** SSI Agent-A-Thon 2026, by one builder, in one weekend
- **Stack:** Next.js 16 (App Router, TypeScript), Tailwind 4, the `openai` client pointed at SSI's LiteLLM gateway, Vercel

---

## Who it's for

| Who | The question they ask | What Autellio gives them |
|---|---|---|
| Risk analysts at used-car marketplaces, lenders, insurers, extended-warranty providers | Does this make, model and year need extra disclosure, an inspection, or a pricing adjustment? | A verdict with a plain-English summary, and the three checks behind it |
| Field quality engineers at carmakers and suppliers | Did a recall miss model years or sister vehicles, and did the remedy actually hold? | The evidence ledger, the complaint timeline, and recall coverage across the vehicles examined |
| Car buyers, through those businesses | Is this car's known problem actually fixed? | One sentence they can act on |

Complaint sites show counts. Autellio investigates them. It answers three questions no lookup tool answers:

1. **Recall coverage:** do complaints sit in model years or vehicles that no recall reaches?
2. **After the fix:** are owners still reporting the problem after the recall remedy was available?
3. **Signal shape:** is this a steady build-up, or a short spike around a recall announcement?

## Try it in 60 seconds

1. Open the live app and press **Watch an investigation**. It plays the recorded 2022 Ford Escape fuel-system case.
2. Watch the routing sheet on the left. Each of the 15 steps lights up as the agents and code work, and tool calls, pivot decisions and evidence gates expand inline.
3. Read the case file:
   - the **verdict tag**;
   - **How this verdict was reached**, the run's story in seven lines;
   - the **Skeptic review**;
   - the three **checks**;
   - the **timeline**;
   - the **cited brief**;
   - the **evidence ledger**.
4. Select any claim to highlight its evidence. Open any complaint or recall number to read the redacted source record.
5. Download the full case file as JSON.

There are three recorded cases:

| Case | Why it was picked |
|---|---|
| 2022 Ford Escape, fuel system | After the fix: complaints keep arriving after the recall remedy |
| 2018 Honda CR-V, engine | Recall coverage: hundreds of engine complaints, no recall in any examined year |
| 2022 Mazda CX-30, engine | Control: too little evidence, and the app says so |

## How the agents work together

Three agents with separate jobs hand work to each other. Deterministic code sits between every handoff: it counts, checks quotes, gates claims, and sets the verdict.

```mermaid
flowchart TD
    U[Browser] -->|"GET /api/replay/{id}  (recorded, $0)"| R[Replay player]
    U -->|"POST /api/investigate  (live, capped)"| G{Kill switch, passcode,<br/>rate limit, budget}
    G --> O[Orchestrator<br/>state machine S1–S15]

    subgraph Data["Code: data and math"]
        S[(Redacted NHTSA snapshots)] --> M[Checks A/B/C, incidents,<br/>pivot menu, verdict rules]
        M --> L[(Evidence ledger<br/>E-001…)]
    end

    O --> S
    O -->|plan| INV[Investigator<br/>claude-sonnet-5-5]
    O -->|"≤40 redacted narratives"| RD[Reader<br/>claude-haiku]
    RD -->|tags + exact quotes| GQ[Gate G3:<br/>quote must match word for word]
    GQ --> M
    M -->|"code-built menu (≤8 options)"| INV
    INV -->|"pivot picks (≤3)"| M
    INV -->|cited brief| GB[Gates G1–G6:<br/>refs, numbers, wording, PII, schema]
    GB -->|surviving claims only| SK[Skeptic<br/>claude-sonnet-5-5]
    SK -->|"objections (can only lower)"| INV
    INV -->|one revision| SK
    SK --> V[Code sets the verdict]
    L --> V
    V -->|SSE events| U
    R -->|SSE events| U
```

| Actor | Model | Does | Can't |
|---|---|---|---|
| Code | none | Fetches snapshots, redacts, counts, buckets, builds the pivot menu, runs evidence gates, sets the verdict, writes the buyer summary | Use a model for any number |
| Investigator | `claude-sonnet-5-5` | Plans the case, chooses which neighboring years or sister vehicles to check next from a code-built menu, writes a cited brief, revises it once | Invent vehicles, numbers, or complaint ids; set the verdict |
| Reader | `claude-haiku` | Tags complaint narratives with the failure mode, repair mentioned, and recurrence after repair, each with an exact quote | Keep a tag whose quote isn't a word-for-word substring |
| Skeptic | `claude-sonnet-5-5` | Challenges the brief against the ledger, with read-only tools to recheck results and read cited complaints | See the investigator's reasoning, or raise the verdict |

The investigator's round-2 choice depends on round-1 results. For example, recall coverage in one year changes which year to fetch next, and that is the agentic core. The Skeptic is independent in three ways:

- it gets different inputs;
- it can only produce objections;
- it has its own tools to recheck results.

Its high-severity objections cap the verdict at Watch. The strongest possible verdict is "Warrants engineering review": the app never says a defect is confirmed.

Full detail:

- [`SPEC.md`](SPEC.md): what and why
- [`ARCHITECTURE.md`](ARCHITECTURE.md): modules, state machine, events, replay format
- [`AGENTS.md`](AGENTS.md): prompts, tools, gates
- [`DATA_AND_SAFETY.md`](DATA_AND_SAFETY.md): data, redaction, wording, budget
- [`DESIGN.md`](DESIGN.md): the interface
- [`PLAN.md`](PLAN.md): build log and decisions

## Why the answer can be trusted

- **Code does every count.** Checks, thresholds and dates are pure TypeScript with unit tests. The models only choose between options and write prose.
- **Every claim is cited.** Claims must reference ledger entries. Each one is checked against these gates, and a claim that fails is dropped and shown under "Removed by evidence checks":
  - every reference must exist (G1);
  - every number must appear in a cited entry (G2);
  - banned wording, such as causal or "defect confirmed", is rejected (G4);
  - personal data is rejected (G5).
- **Quotes are verified.** A Reader quote counts only if it appears word for word in the redacted complaint.
- **Limits are stated.** Complaints are unverified consumer reports, and counts are not rates, because no sales denominator exists. Every case view says so.

## Safety, budget and privacy

- **Keys stay on the server.** The model is called only from `src/app/api/**` and `server-only` modules. No secret uses a `NEXT_PUBLIC_` prefix. Keys live in `.env.local` (git-ignored) and in Vercel environment variables. `npm run scan:secrets` checks tracked files and the full git history.
- **Hard caps in code**, per live run:

  | Cap | Limit |
  |---|---|
  | Model calls | 12 |
  | Tokens | 80,000 |
  | Rounds | 2 |
  | Pivots | 3 |
  | Revisions | 1 |
  | Narratives coded | 40 |

  - A preflight before every call reserves tokens for the brief and the review.
  - Optional steps are shed in a fixed order when a cap is close.
  - There are at most 2 transport retries per call.
- **Kill switch:** `AUTELLIO_LIVE_ENABLED=false` turns live runs off. Replays keep working with no keys at all.
- **Live passcode:** an optional `LIVE_PASSCODE` locks only the paid live runs. It's a budget lock, not a login: everything else is open.
- **Rate limits:** 3 live runs per hour per IP, and 2 concurrent live runs per instance.
- **Measured cost:** a full live investigation costs about $0.15 (the recorded runs cost $0.146–$0.159). Replays cost $0.
- **Public data only:**
  - NHTSA complaint and recall data comes from api.nhtsa.gov.
  - VINs are dropped at ingest.
  - Emails, phones, addresses, IDs and personal names in narratives are redacted before storage, display, or any model call.
  - `npm run scan:pii` checks every committed data file.
- **Not affiliated:** Autellio isn't affiliated with or endorsed by NHTSA, the U.S. Department of Transportation, or any manufacturer, and shows no manufacturer logos.

## Run it locally

You need Node.js 20 or newer.

```bash
npm install
cp .env.example .env.local    # then fill in your own values; never commit them
npm run dev                   # http://localhost:3000
```

Replays work without any keys. For live runs, set these in `.env.local`:

| Variable | Value |
|---|---|
| `LITELLM_BASE_URL` | the gateway address |
| `LITELLM_API_KEY` | your key |
| `LITELLM_MODEL` | `claude-haiku` |
| `AUTELLIO_LIVE_ENABLED` | `true` |
| `LIVE_PASSCODE` | optional |

| Command | What it does |
|---|---|
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm test` | Unit tests: 514 tests, zero model calls, zero network |
| `npm run scan:pii` | Personal-data scan over `data/**` |
| `npm run scan:secrets` | Secret scan over tracked files and git history |
| `npm run screen` | Preset screening table from the snapshots (no model, no network) |
| `npm run probe` | A few tiny gateway calls to verify models and tool calling (spends cents) |
| `npm run record -- --preset <id> --confirm-spend` | Records a replay from a real live run (about $0.15; aborts past $1) |

## Project layout

```
src/app/                 Pages and API routes (investigate, replay, evidence, health)
src/components/          UI: landing page, case workspace, routing sheet, verdict tag
src/lib/agents/          Prompts, delegation briefs, tool specs, bounded call patterns
src/lib/orchestrator/    State machine, budget preflight and shedding, case file
src/lib/defectMath/      Checks A/B/C, incidents, pivot menu, sampling, verdict (pure)
src/lib/gates/           Evidence gates G1–G6 (pure)
src/lib/ingest/          Date parsing, component mapping, PII redaction (pure)
src/lib/replay/          Replay schema, store and player
data/                    Redacted NHTSA snapshots, presets, siblings, recorded replays
tests/                   Vitest suites, including scripted-model orchestrator tests
```

## Data attribution

Source: NHTSA (National Highway Traffic Safety Administration), via api.nhtsa.gov. Complaints are unverified consumer reports submitted to NHTSA. For research and triage only; not legal, safety, or purchasing advice.
