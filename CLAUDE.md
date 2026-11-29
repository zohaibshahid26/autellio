# Autellio.ai — Project Contract

Multi-agent investigator over public NHTSA complaint and recall data, built for SSI Agent-A-Thon 2026.
**Submission is due Mon 30 Nov 2026, 2:00 PM PKT.** The stack is Next.js 16 (App Router, TypeScript), Tailwind 4, and the `openai` client pointed at LiteLLM, deployed to Vercel.

## Source of truth (imported)
@SPEC.md
@ARCHITECTURE.md
@AGENTS.md
@DATA_AND_SAFETY.md
@DESIGN.md
@PLAN.md

If a doc listed above doesn't exist yet, don't invent its contents. Write it first, following `SPEC.md`, then stop for review.
When a decision changes, update the owning doc in the same change. The doc map is in `SPEC.md` §12.

## Commands
- `npm run dev`: local dev server
- `npm run build`: production build, which must pass before any "done"
- `npm run lint`: ESLint, which must pass before any "done"
- `npm test`: unit tests (added in Phase 1; see `PLAN.md`), which must pass before any "done"
- On this machine Node `fetch` to external hosts can time out. Snapshot scripts need a `curl` fallback. Vercel is unaffected.

## Workflow rules
1. **Plan before coding.** For each phase in `PLAN.md`, state the files you'll touch and the pass/fail checks, then build.
2. **Verify every phase.** Run that phase's checks and report each as PASS or FAIL with evidence (command output, test names, or a screenshot). If any check fails, the phase isn't done.
3. **Stop at phase gates** for the owner's review unless told to continue.
4. **Use the `frontend-design` skill for all UI work**, including new pages, components, and restyles. Follow `DESIGN.md`.
5. **Next.js has breaking changes.** Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code. The managed block in `AGENTS.md` says the same, so never delete it.
6. Keep edits scoped to the current phase. No unrelated refactors, no new dependencies without a stated reason.
7. Use `/clear` between unrelated tasks.

## Non-negotiable guardrails

### Keys and secrets
- LLM calls happen **only** in server code (`src/app/api/**` route handlers and `server-only` modules). Never call the model from client components.
- `LITELLM_BASE_URL`, `LITELLM_API_KEY`, and `LITELLM_MODEL` live in `.env.local` (git-ignored) and in Vercel env. Never use a `NEXT_PUBLIC_` prefix for any secret.
- `.env.example` holds placeholders only. Never write a real key into a tracked file, commit, log, trace event, or chat.
- Before every commit, run `git status` and `git diff`, and scan for `sk-`, `LITELLM_API_KEY=`, and `.env` files. Commit only when the owner asks.

### Budget and caps ($25 total, which must last through mid-December judging)
- All caps live in one config module and are enforced in code, not prompts:
  - `MAX_ROUNDS=2`
  - `MAX_BRANCHES=3`
  - `MAX_REVISIONS=1`
  - `MAX_LLM_CALLS=12`
  - `MAX_RUN_TOKENS=80000`
  - `MAX_NARRATIVES_CODED=40`
- Every loop has an explicit max-iteration constant. No unbounded retries: at most 2 transport retries per call.
- Kill switch: `AUTELLIO_LIVE_ENABLED=false` disables live runs. Replay must keep working.
- Replay presets cost $0 and are the default mode. Never call LiteLLM during replay, build, or tests.
- Stay under 60 requests a minute to LiteLLM. Calls are sequential or capped-parallel (at most 3 at once).
- During development, every live run's tokens and cost estimate are logged. Use few live runs and prefer recorded fixtures.

### Models (pass the model per call)
- `claude-sonnet-5-5`: Lead Investigator and Skeptic (planning, pivots, verification).
- `claude-haiku`: Complaint Reader (narrative tagging) and any other cheap extraction step.
- Create the client once, in a single `server-only` module (`src/lib/llm.ts`).

### Deterministic code, not the LLM
- Every count, date bucket, overlap, threshold, and verdict is computed by code with unit tests. **No LLM arithmetic.**
- LLMs receive computed results and IDs, never raw full datasets. Tool results are summaries capped at about 1,500 tokens.
- Gates reject:
  - a brief claim without valid ledger refs;
  - any number in prose that isn't in the ledger;
  - a Reader quote that isn't an exact substring of the redacted narrative;
  - banned wording (see `DATA_AND_SAFETY.md`).
- The Skeptic never sees the Investigator's reasoning. It can only lower confidence.

### Data and privacy
- Public NHTSA data only, plus synthetic fixtures. No client, customer, or SSI internal data, ever.
- Drop `vin` at ingest. Redact emails, phones, street addresses, and personal names in narratives before storage, display, or any LLM call.
- Show "Source: NHTSA", the unverified-reports notice, and the non-affiliation notice on every case view. No manufacturer logos.
- Never output "defect confirmed", causal claims, or rates. The strongest verdict is "Warrants engineering review".

### Deployment
- Public `*.vercel.app` URL (target `autellio.vercel.app`) with no login wall and no Vercel deployment protection on production.
- The deployed app must match the public GitHub repo's default branch.
- A crash-free demo comes first: every route degrades to a snapshot or replay with a visible notice instead of an error page.

## Definition of done (per phase)
- [ ] That phase's checks in `PLAN.md` all show PASS, with evidence
- [ ] `npm run build`, `npm run lint`, and `npm test` pass
- [ ] No secrets in the diff; caps and the kill switch still work
- [ ] UI changes went through the `frontend-design` skill, and the trace still shows plan, tool calls, and gates
- [ ] Owning docs updated if any decision changed
