# The Hypocrisy Auditor
### Maintainer Alignment & Consistency Engine

> Projects have memory. People don't. We built the mirror.

A dual-mode tool built on **[Supermemory Local](http://localhost:6767)** that turns public GitHub history into actionable project memory:

- **Audit Mode (the "Gotcha" analyzer)** — ingests a person's public statements over time and detects contradictions between earlier and later claims, rendered as playful "Earlier vs Later" cards with a Hypocrisy Score.
- **Alignment Mode (the "Vibe Check" engine)** — a proactive Maintainer Simulator. Paste a proposed change and get a **Maintainer Approval Probability** predicted from past rejection patterns, implicit tribal knowledge, and architectural constraints stored in memory.

## Why

In large codebases, the important context is rarely in the current file. Constraints like *"don't add new dependencies"* or *"keep changes local to the preview layer"* live in closed PR threads and maintainers' heads. Contributors (and vibe-coded AI) repeat rejected approaches because nobody remembers. This tool makes that memory queryable.

## Architecture

```
GitHub Public API → Sync Engine (CLI) → Supermemory Local (:6767)
                                             │
                    ┌─────────────────────┴───────────────────┐
                    ▼                                           ▼
            Audit Engine (batch)                 Alignment Oracle (MCP server)
            topics → pairs → judge               get_vibe_check → precedents → judge
                    │                                           │
                    └──────────┐   ┌───────────────────────┘
                               ▼   ▼
                     Static Web UI (two tabs)
```

- **Supermemory Local** is the only stateful component: storage, embeddings, graph edges, semantic search. Container tags: `user:<username>` (statements), `repo:<owner/repo>` (rejections and constraints).
- **Deterministic code** handles ingestion, filtering, topic grouping, pair selection, pre-screening, and formatting.
- **The LLM** is confined to one strict-JSON verdict per call (temperature 0, parse-or-drop). If it is unavailable or returns invalid output, deterministic fallbacks take over: a negation-flip heuristic for Audit mode and constraint-tag intersection for Alignment mode. The demo cannot die.

Full design: [implementation.md](implementation.md)

## Quick start

### Fastest path — one command

```bash
npm install && npm run demo
```

This single command:
1. Starts Supermemory Local (via Docker or `npx supermemory local` fallback)
2. Waits for it to be healthy
3. Ingests `data/sample-events.json` (18 events, 5 contradictory arcs)
4. Runs the contradiction audit for `sample-dev`
5. Starts the web UI at **http://localhost:8787**

Requirements: Node.js ≥ 18. Docker is optional (used if available; falls back to `npx supermemory local`).

---

### Manual steps (understand what's happening)

Requirements: Node.js ≥ 18 and Supermemory Local running at `http://localhost:6767`.

```bash
# Start Supermemory in a separate terminal
npx supermemory local

# Then, in this terminal:
npm install

# 1. Ingest the sample dataset (18 events, 5 contradictory arcs)
npx tsx src/cli.ts ingest --file data/sample-events.json --user sample-dev

# 2. Run the audit
npx tsx src/cli.ts audit sample-dev

# 3. Open the UI
npx tsx src/server.ts        # http://localhost:8787
```

Real GitHub data:

```bash
# A person's public opinion statements
npx tsx src/cli.ts ingest --github <username>

# A repo's rejection history and maintainer constraints
npx tsx src/cli.ts ingest --github <owner>/<repo>``

# Vibe-check a proposal from the terminal
echo "Add the foo package and refactor the model layer" | \
  npx tsx src/cli.ts vibe-check https://github.com/<owner>/<repo>/issues/123 --proposal -
```

## MCP server

The Alignment Oracle is exposed as a standard MCP tool so any MCP client (IDE agent, chat assistant) can vibe-check a proposal before writing code:

```bash
npx tsx src/mcp-server.ts
```

Tool: `get_vibe_check(issue_url, proposed_solution)` returns strict JSON:

```json
{
  "alignment_score": 0.18,
  "predicted_verdict": "likely_rejected",
  "reasoning": [{ "point": "...", "precedent_link": "https://github.com/..." }],
  "alternative_suggestion": "...",
  "evidence_count": 6,
  "engine": "llm"
}
```

Verdicts with `evidence_count < 2` or `engine: "heuristic_fallback"` are flagged low-confidence. Every reasoning point cites a real, linked GitHub precedent.

## Configuration

| Variable | Default | Purpose |
|----------|---------|---------|
| `SUPERMEMORY_URL` | `http://localhost:6767` | Supermemory Local endpoint |
| `SUPERMEMORY_API_KEY` | `local` | Supermemory auth |
| `LLM_BASE_URL` | *(unset)* | OpenAI-compatible endpoint; unset = heuristic fallbacks only |
| `LLM_API_KEY` | `local` | LLM auth |
| `LLM_MODEL` | `gpt-4o-mini` | Judge model |
| `GITHUB_TOKEN` | *(unset)* | Optional, raises GitHub rate limits (public data only) |
| `PORT` | `8787` | Web UI port |

## Repository layout

```
src/
├── types.ts          # Event, RejectionRecord, Topic, Pair, Verdict union
├── normalizer.ts     # adapters, opinion & rejection filters, constraint vocabulary
├── supermemory.ts    # thin client wrapper (:6767)
├── topics.ts         # keyword grouping + union-find, earliest-vs-latest pairing
├── judge.ts          # dual-mode judge + deterministic fallbacks
├── auditor.ts        # Mode A (batch) → out/audit-<user>.json
├── oracle.ts         # Mode B (query-time) with deterministic pre-screen
├── mcp-server.ts     # MCP stdio transport for get_vibe_check
├── cli.ts            # ingest / audit / vibe-check
└── server.ts         # static UI + POST /api/vibe-check
web/                  # two-tab UI: Audit cards + Vibe Check gauge
data/                 # sample dataset
```

## Non-goals

No chatbot. No dashboard-first product. No OAuth or private data. No custom embeddings, clustering, or graph logic — Supermemory owns all of that.
