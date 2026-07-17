# Receipts

> The decision history of your codebase.

Receipts helps you check whether a proposed change fits how a repository has evolved — before you spend hours on a pull request.

It looks through public GitHub issues, pull requests, and maintainer feedback to find similar decisions. Instead of guessing, you see the patterns directly: what was rejected, what constraints keep coming up, and what direction is more likely to fit.

---

## How it works

```
GitHub Public API → Ingest CLI → Supermemory Local (:6767)
                                        │
                   ┌────────────────────┴────────────────────┐
                   ▼                                          ▼
          Audit Engine (batch)               Alignment Oracle (query-time)
          topics → pairs → judge            precedents → judge → verdict
                   │                                          │
                   └──────────────────┬───────────────────────┘
                                      ▼
                               CLI output / MCP tool
```

**[Supermemory Local](https://supermemory.ai)** is the only stateful component — storage, embeddings, and semantic search. The LLM is confined to one strict-JSON verdict per call. If it's unavailable, deterministic fallbacks take over. The tool cannot die.

---

## Modes

**Audit** — scan a GitHub user's public statements over time. Surface contradictions between earlier and later positions, grouped by topic, with a hypocrisy score.

**Vibe Check** — paste a proposed change and a GitHub issue URL. Get a predicted maintainer approval probability based on the repo's past rejection patterns, architectural constraints, and implicit tribal knowledge.

## Setup Requirements

**macOS / Linux:**
- Node.js ≥ 18
- Docker (optional, but recommended for Supermemory Local)

**Windows:**
Receipts relies on Supermemory Local, which requires a Linux environment.
1. Install [Docker Desktop](https://docs.docker.com/desktop/install/windows-install/)
2. Install WSL2 (Windows Subsystem for Linux) and Ubuntu:
   ```powershell
   wsl --install -d Ubuntu
   ```
3. Run all commands below inside your WSL/Ubuntu terminal, not PowerShell.

---

## Quick start

```bash
npm install && npm run demo
```

This starts Supermemory Local, ingests the sample dataset (18 events, 5 contradictory arcs), runs the audit, and prints the results.

Requirements: Node.js ≥ 18. Docker is optional — falls back to `npx supermemory local`.

---

## Manual steps

```bash
# Start Supermemory in a separate terminal
npx supermemory local

# Install deps and link the CLI
npm install && npm link

# Ingest the sample dataset
receipts ingest --file data/sample-events.json --user sample-dev

# Run the audit
receipts audit sample-dev
```

Real GitHub data:

```bash
# Ingest a person's public opinions
receipts ingest <username>

# Ingest a repo's rejection history
receipts ingest <owner>/<repo>

# Vibe-check a proposal
receipts check https://github.com/<owner>/<repo>/issues/123 \
  --proposal "Add the foo package and refactor the model layer"
```

---

## MCP server

The Alignment Oracle is also exposed as an MCP tool, so any MCP client (IDE agent, chat assistant) can vibe-check a proposal before writing code.

```bash
npx tsx src/mcp-server.ts
```

Tool: `get_vibe_check(issue_url, proposed_solution)` — returns:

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

Results with `evidence_count < 2` or `engine: "heuristic_fallback"` are flagged low-confidence. Every reasoning point links to a real GitHub thread.

---

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `SUPERMEMORY_URL` | `http://localhost:6767` | Supermemory Local endpoint |
| `SUPERMEMORY_API_KEY` | `local` | Supermemory auth |
| `LLM_BASE_URL` | *(unset)* | OpenAI-compatible endpoint; unset = heuristic fallbacks |
| `LLM_API_KEY` | `local` | LLM auth |
| `LLM_MODEL` | `gpt-4o-mini` | Judge model |
| `GITHUB_TOKEN` | *(unset)* | Raises GitHub rate limits (public data only) |

---

## Repository layout

```
src/
├── types.ts        # core types: Event, Topic, Pair, Verdict
├── normalizer.ts   # adapters, opinion filters, constraint vocabulary
├── supermemory.ts  # thin client wrapper
├── topics.ts       # keyword grouping, earliest-vs-latest pairing
├── judge.ts        # dual-mode judge + deterministic fallbacks
├── auditor.ts      # Audit mode → out/audit-<user>.json
├── oracle.ts       # Vibe Check mode (query-time)
├── mcp-server.ts   # MCP stdio transport
├── cli.ts          # ingest / audit / vibe-check commands
└── server.ts       # API server
web/                # docs site (React + Tailwind)
data/               # sample dataset
```

---

## Non-goals

No chatbot. No dashboard. No OAuth or private data. No custom embeddings or graph logic — Supermemory owns all of that.
