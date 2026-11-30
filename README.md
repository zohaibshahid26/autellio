# Autellio.ai

**Did the recall fix hold?** Autellio is a team of AI agents that investigates public NHTSA complaint and recall data for a car. It finds where a recall missed, whether the fix held, and which signals are real. Every claim comes with its evidence.

- **Live app:** https://autellio.vercel.app. No sign-in, no passcode. Recorded investigations cost nothing to watch, and live runs work for everyone.
- **Built for:** SSI Agent-A-Thon 2026, by one builder, in one weekend.
- **Stack:** Next.js 16 (App Router, TypeScript), Tailwind 4, and the `openai` client pointed at SSI's LiteLLM gateway, deployed on Vercel.

---

## Contents

1. [Judge's guide: five minutes, step by step](#judges-guide-five-minutes-step-by-step)
2. [The problem and who it's for](#the-problem-and-who-its-for)
3. [How the agents work together (diagrams)](#how-the-agents-work-together)
4. [What each page does](#what-each-page-does)
5. [Why the answer can be trusted](#why-the-answer-can-be-trusted)
6. [Safety, budget and privacy](#safety-budget-and-privacy)
7. [Run it locally](#run-it-locally)
8. [Deploy your own copy](#deploy-your-own-copy)
9. [Project layout and docs](#project-layout-and-docs)

---

## Judge's guide: five minutes, step by step

| Step | Do this | What you'll see | Rubric criterion it shows |
|---|---|---|---|
| 1 | Open https://autellio.vercel.app | "Did the recall fix hold? AI agents find out.", a box to type any car, and a live demo replaying a real run: the orchestration map lights up whichever AI agent is working and animates each handoff, then ends on the verdict and three plain answers. Below: **What Autellio.ai does** (six steps) and **Why it takes AI agents** (filled from a real recorded run) | Presentation and live product |
| 2 | Scroll to **Why it takes AI agents** | Each hard part of the problem next to what the agents did in the recorded 2019 Honda Civic run: the cars it picked from code's options (and its own reason), quotes verified word for word, the Skeptic's doubts and the revision, and the evidence checks | Completeness and creativity: why a single prompt or a script couldn't do this |
| 3 | Under **Recorded investigations**, press **Watch it** on the 2019 Honda Civic | The case page starts playing at once. The top panel shows the current step, a progress bar, the live map, and the agents' conversation. The left column lists all 15 steps, with tool calls, pivot choices and evidence gates | Completeness, technical execution |
| 4 | When it finishes, read the **Summary** | The verdict tag, what it means for a buyer, three questions answered in plain words, charts, the second opinion's doubts, and how the verdict was reached | Business value, presentation |
| 5 | Switch to **Full investigation**, then select any finding | Its evidence highlights in the sources table. Open a complaint number to read the redacted NHTSA record | Technical execution: every number traced |
| 6 | On any case page choose **Live run**, then **Run the AI agents live** | The real agents run now through the LiteLLM gateway, in about a minute, within hard caps. The meter shows calls, tokens and the gateway's own cost | Works end to end, live |
| 7 | Type any car in the box on the home page, for example **2020 Toyota Camry**, pick a part, then press **Run the AI agents on the {part}** | NHTSA data fetched live for that car and its neighbouring years, a free code-only check of every part, then a live investigation of the part you pick. The 2019 Civic case shows what the second opinion can do: in a real run it lowered the verdict from "Warrants engineering review" to "Watch" | Completeness and business value: the agents work on any car, not only the recorded ones |
| 8 | Try the CR-V and the Mazda CX-30 | One case flags a recall-coverage gap; the control case says plainly that the evidence is thin | Creativity: honest about uncertainty |

## The problem and who it's for

Complaint sites show counts. Autellio investigates them. It answers three questions no lookup tool answers:

1. **Does a recall cover the problem?** Do complaints pile up in model years or sister cars that no recall reaches?
2. **Did the recall fix work?** Are owners still reporting the problem after the fix was available?
3. **Is it a lasting problem or a short burst?** Is this a steady build-up, or a spike around a recall announcement?

| Who | The question they ask | What Autellio gives them |
|---|---|---|
| Risk analysts at used-car marketplaces, lenders, insurers and warranty providers | Does this make, model and year need disclosure, an inspection, or a price adjustment? | A verdict, a plain-English summary, and the checks behind it |
| Field quality engineers at carmakers and suppliers | Did a recall miss vehicles, and did the remedy hold? | The evidence sources, the complaint timeline, and recall coverage across related cars |
| Car buyers, through those businesses | Is this car's known problem actually fixed? | One sentence they can act on |

The four recorded cases:

| Case | Why it was picked | Recorded verdict |
|---|---|---|
| 2019 Honda Civic, fuel system | Three fuel recalls: did any of them fix the problem? | Watch (the evidence alone pointed to "Warrants engineering review"; 4 of the Skeptic's 5 doubts lowered it) |
| 2022 Ford Escape, fuel system | Complaints keep arriving after the recall fix | Warrants engineering review (the second opinion raised a doubt, and the findings were revised) |
| 2018 Honda CR-V, engine | Hundreds of engine complaints, and no recall in any examined year | Warrants engineering review (6 doubts; the findings were revised and 2 doubts resolved) |
| 2022 Mazda CX-30, engine | Control case: too little evidence, and the app says so | Insufficient evidence |

## How the agents work together

### 1. Who does what: the orchestration hub

Every handoff passes through the orchestrator: plain code, no AI. The Skeptic's only line is to code, so it never sees the Investigator's reasoning. This is the same picture the app animates live.

```mermaid
flowchart LR
    INV["Investigator<br/>claude-sonnet-5-5<br/>plans, picks cars, writes findings"]
    RD["Reader<br/>claude-haiku<br/>quotes owner complaints"]
    SK["Skeptic<br/>claude-sonnet-5-5<br/>doubts the findings"]
    CODE{{"Orchestrator (code, no AI)<br/>routes work, counts, checks every claim,<br/>sets the verdict"}}
    DATA[("Redacted NHTSA<br/>snapshots")]
    LEDGER[("Evidence ledger<br/>E-001 ...")]

    INV <-->|"plan, picks, findings"| CODE
    RD <-->|"exact quotes"| CODE
    SK <-->|"findings and sources only"| CODE
    DATA --> CODE
    CODE --> LEDGER
```

| Actor | Model | Does | Can't |
|---|---|---|---|
| Orchestrator (code) | none | Routes work between the agents, loads snapshots, redacts, counts, answers the three questions, builds the menu of cars to compare, runs the evidence gates, sets the verdict, writes the buyer summary | Use a model for any number |
| Investigator | `claude-sonnet-5-5` | Plans the case, picks which neighboring years or sister cars to check from a code-built menu, writes cited findings, revises them once | Invent cars, numbers or complaint ids; set the verdict |
| Reader | `claude-haiku` | Tags complaints with the failure, whether a repair happened, and whether the problem came back, each with an exact quote | Keep a tag whose quote isn't word for word in the complaint |
| Skeptic | `claude-sonnet-5-5` | Challenges the findings against the evidence, with read-only tools to recheck results and read cited complaints | See the Investigator's plan or reasoning, or raise the verdict |

### 2. One investigation, handoff by handoff

```mermaid
sequenceDiagram
    autonumber
    participant C as Orchestrator
    participant I as Investigator
    participant R as Reader
    participant S as Skeptic

    C->>C: Load complaints and recalls, count by part
    C->>I: Overview of the car
    I->>C: Plan: focus part, ideas to test, which complaints to read
    C->>R: Up to 30 redacted complaints
    R->>C: Tags with exact quotes
    C->>C: Keep only quotes that match word for word, then answer the three questions
    C->>I: Results and a menu of up to 8 related cars
    I->>C: Inspect up to 3 cars, then pick which to compare
    C->>C: Answer the three questions for each picked car
    C->>I: All results and the evidence index
    I->>C: Findings, each citing evidence ids
    C->>C: Evidence gates drop any finding that fails
    C->>S: Surviving findings and the evidence (no reasoning)
    S->>C: Rechecks, then doubts with a severity
    C->>I: The doubts
    I->>C: One revision
    C->>S: Revised findings
    S->>C: Each doubt resolved or not
    C->>C: Set the verdict: doubts can lower it, never raise it
```

The Investigator's picks in round 2 depend on round-1 results. For example, recall coverage in one year changes which year to check next. That decision is the agentic core.

### 3. The 15 steps (the left column of the case page)

```mermaid
flowchart LR
    S1["1 Check access"] --> S2["2 Load data"] --> S3["3 Count by part"] --> S4["4 Plan<br/>Investigator"]
    S4 --> S5["5 Read complaints<br/>Reader"] --> S6["6 Three questions"] --> S7["7 Pick cars<br/>Investigator"]
    S7 --> S8["8 Check those cars"] --> S9["9 Write findings<br/>Investigator"] --> S10["10 Evidence gates"]
    S10 --> S11["11 Second opinion<br/>Skeptic"] --> S12["12 Revise<br/>Investigator"] --> S13["13 Recheck<br/>Skeptic"]
    S13 --> S14["14 Set verdict"] --> S15["15 Done"]
```

If a cap gets close, optional steps are skipped in a fixed order: Reader batches first, then the recheck, the revision, and the car picks. Planning, findings and the second opinion are never skipped. A skipped step shows "Skipped" and the reason.

### 4. How a finding survives

```mermaid
flowchart TD
    F["A finding from the Investigator"] --> G1{"G1: every cited<br/>evidence id exists?"}
    G1 -- no --> X["Removed, and shown under<br/>'Removed by evidence checks'"]
    G1 -- yes --> G2{"G2: every number appears<br/>in cited evidence?"}
    G2 -- no --> X
    G2 -- yes --> G4{"G4: no banned wording<br/>(causes, defect confirmed, rates)?"}
    G4 -- no --> X
    G4 -- yes --> G5{"G5: no personal data?"}
    G5 -- no --> X
    G5 -- yes --> K["Kept, and sent to the Skeptic"]
```

Reader quotes pass their own gate (G3): a quote counts only if it appears word for word in the redacted complaint. Every tool argument and submission is schema-checked (G6).

### 5. Recorded and live runs take the same path

```mermaid
flowchart LR
    B["Browser"] -->|"GET /api/replay/{case}<br/>recorded, $0"| P["Replay player"]
    B -->|"POST /api/investigate<br/>live"| K{"Kill switch on?<br/>Free live slot?"}
    K -- yes --> O["Orchestrator<br/>steps 1 to 15"]
    K -- no --> E["Clear message,<br/>and the recorded run offered"]
    O --> L["LiteLLM gateway<br/>(server only)"]
    O -->|"events, streamed"| B
    P -->|"the same events,<br/>recorded"| B
```

The recorded runs are real live runs saved as event streams. They are never hand-edited. The browser shows both kinds with the same screens.

## What each page does

| Page | What it's for |
|---|---|
| `/` | The pitch and a live demo of a recorded run; what Autellio does, step by step; why it takes agents, proven with a recorded run; the recorded investigations; who it's for |
| `/case/{case}` | Watch a recorded investigation or run the agents live. A **Summary** of plain answers first, and the **Full investigation** one click away: second opinion, the three checks per car, complaint timeline, cited findings, every source, and a JSON export |
| `/check` | Search any car NHTSA lists, or start from a recorded investigation |
| `/car` | The quick check of a searched car, with its NHTSA data fetched live |
| `/car/investigate` | A live agent investigation of a searched car and part |
| `/check/{car}` | A free, code-only quick check of every part of one car, with a button to run the agents on the part you pick |
| `/investigate/{car}/{part}` | A live agent investigation of any bundled car and part: the same screens as a case, live-only |

## Why the answer can be trusted

- **Code does every count.** Checks, thresholds and dates are pure TypeScript with unit tests. The models only choose between options and write prose.
- **Every claim is cited.** Findings must reference evidence entries, and the gates above drop any that fail. Dropped findings stay visible.
- **A second opinion can only lower the verdict.** The Skeptic works from different inputs, can only raise doubts, and has its own tools to recheck results. A serious doubt caps the verdict at Watch. The strongest possible verdict is "Warrants engineering review": the app never says a defect is confirmed.
- **Limits are stated.** Complaints are unverified consumer reports, and counts are not rates, because no sales denominator exists. Every case page says so.

## Safety, budget and privacy

- **Keys stay on the server.** The model is called only from `src/app/api/**` and `server-only` modules. No secret uses a `NEXT_PUBLIC_` prefix. Keys live in `.env.local` (git-ignored) and in Vercel environment variables. `npm run scan:secrets` checks tracked files and the full git history.
- **Hard caps in code, per live run:**

  | Cap | Limit |
  |---|---|
  | Model calls | 12 |
  | Tokens | 80,000 |
  | Rounds | 2 |
  | Cars picked | 3 |
  | Revisions | 1 |
  | Complaints read | 40 |

  - A check before every call reserves tokens for the findings and the second opinion.
  - There are at most 2 transport retries per call.
- **Open to everyone:** no login, no passcode and no per-visitor quota. At most 2 live runs go at once per server instance.
- **Off switch:** `AUTELLIO_LIVE_ENABLED=false` turns live runs off. Recorded runs keep working with no keys at all.
- **Measured cost:** a full live investigation costs about $0.15–0.16, as reported by the gateway. Recorded runs cost $0.
- **Public data only:**
  - NHTSA complaint and recall data comes from api.nhtsa.gov.
  - VINs are dropped at ingest.
  - Emails, phones, addresses, IDs and personal names are redacted before storage, display, or any model call.
  - `npm run scan:pii` checks every committed data file.
- **Not affiliated:** Autellio isn't affiliated with or endorsed by NHTSA, the U.S. Department of Transportation, or any manufacturer, and shows no manufacturer logos.

## Run it locally

1. Install Node.js 20 or newer.
2. Install and copy the example settings:

   ```bash
   npm install
   cp .env.example .env.local    # fill in your own values; never commit them
   ```

3. Start the app at http://localhost:3000:

   ```bash
   npm run dev
   ```

4. Recorded runs and quick checks work now, with no keys. For live runs, set these in `.env.local` and restart:

   | Variable | Value |
   |---|---|
   | `LITELLM_BASE_URL` | the gateway address |
   | `LITELLM_API_KEY` | your key |
   | `LITELLM_MODEL` | `claude-haiku` |
   | `AUTELLIO_LIVE_ENABLED` | `true` |
   | `AUTELLIO_CUSTOM_VEHICLES` | `true` to search any car (fetched live from NHTSA) |

| Command | What it does |
|---|---|
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm test` | Unit tests: 28 files, 577 tests, zero model calls, zero network |
| `npm run scan:pii` | Personal-data scan over `data/**` |
| `npm run scan:secrets` | Secret scan over tracked files and git history |
| `npm run screen` | Case screening table from the snapshots (no model, no network) |
| `npm run probe` | A few tiny gateway calls to verify models and tool calling (spends cents) |
| `npm run record -- --preset <id> --confirm-spend` | Records a replay from a real live run (about $0.15; aborts past $1) |

## Deploy your own copy

1. Push the repository to GitHub.
2. In Vercel, import the repository. The framework preset is Next.js, and the default Node.js runtime is right.
3. Add the four variables from step 4 above for **Production**, and mark the key and gateway address as Sensitive.
4. Turn Deployment Protection off for Production, so visitors need no login.
5. Deploy, then open `/api/health`. It reports whether live runs are on and which commit is running, and never shows a key.

## Project layout and docs

```
src/app/                 Pages and API routes (investigate, replay, evidence, health)
src/components/          UI: landing demo, orchestration map, case workspace, quick check
src/lib/agents/          Prompts, delegation briefs, tool specs, bounded call patterns
src/lib/orchestrator/    State machine, budget preflight and shedding, case file
src/lib/defectMath/      The three checks, incidents, menu of cars, sampling, verdict (pure)
src/lib/gates/           Evidence gates G1-G6 (pure)
src/lib/ingest/          Date parsing, part mapping, personal-data redaction (pure)
src/lib/replay/          Replay schema, store and player
src/lib/client/          Event folding, plain answers, demo timeline, quick check (pure)
data/                    Redacted NHTSA snapshots, cases, sister cars, recorded runs
tests/                   Vitest suites, including scripted-model orchestrator tests
```

| Doc | Covers |
|---|---|
| [`SPEC.md`](SPEC.md) | What and why |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Modules, state machine, events, replay format |
| [`AGENTS.md`](AGENTS.md) | Prompts, tools, gates |
| [`DATA_AND_SAFETY.md`](DATA_AND_SAFETY.md) | Data, redaction, wording, budget |
| [`DESIGN.md`](DESIGN.md) | The interface |
| [`PLAN.md`](PLAN.md) | Build log and decisions |

## Data attribution

Source: NHTSA (National Highway Traffic Safety Administration), via api.nhtsa.gov. Complaints are unverified consumer reports submitted to NHTSA. For research and triage only; not legal, safety, or purchasing advice.
