# Implementation Plan: Maintainer Alignment & Consistency Engine

Dual-mode evolution of the **Hypocrisy Auditor**, built on **Supermemory Local** (`http://localhost:6767`).

- **Mode A — Audit ("Gotcha" analyzer):** detect historical reversals/hypocrisy from public GitHub statements.
- **Mode B — Alignment ("Vibe Check" engine):** predict whether a proposed change will be accepted, based on maintainer rejection history and constraints stored in memory.

---

## 1. Architecture

```
                     ┌────────────────────────────┐
                     │  GitHub Public API          │
                     │  issues / PRs / reviews /   │
                     │  comments / close events    │
                     └────────────┬───────────────┘
                                  │
                                  ▼
              ┌───────────────────────────────────────┐
              │ SYNC ENGINE (CLI)                     │
              │  npx hypocrisy ingest --github <tgt>  │
              │  ─ normalizer: source → Event         │
              │  ─ opinion-signal filter              │
              │  ─ rejection-signal extractor         │
              │  ─ idempotent hash → customId         │
              └───────────────────┬───────────────────┘
                                  │ POST /memories
                                  ▼
              ┌───────────────────────────────────────┐
              │ SUPERMEMORY LOCAL :6767               │
              │  containerTags:                       │
              │   user:<username>   (statements)      │
              │   repo:<owner/repo> (rejections,      │
              │    constraints, decisions)            │
              │  embeddings, graph, derive/update/    │
              │  contradiction edges — untouched      │
              └───────┬───────────────────┬───────────┘
                      │                   │
        (batch read)  │                   │  (query-time read)
                      ▼                   ▼
   ┌──────────────────────────┐  ┌────────────────────────────────┐
   │ AUDIT ENGINE (batch)     │  │ ALIGNMENT ORACLE (MCP server)  │
   │  fetch → topics → pairs  │  │  tool: get_vibe_check          │
   │  → judge(MODE_AUDIT)     │  │  fetch issue → semantic search │
   │  → out/audit-<user>.json │  │  precedent set → judge         │
   └────────────┬─────────────┘  │  (MODE_ALIGNMENT) → strict JSON│
                │                └────────────┬───────────────────┘
                │                             │
                ▼                             ▼
   ┌────────────────────────────────────────────────────┐
   │ STATIC WEB (two tabs, one page)                    │
   │  Audit Tab: Earlier/Later cards + stamps           │
   │  Alignment Tab: paste proposal → approval gauge    │
   └────────────────────────────────────────────────────┘
```

**Structural rules:**

- Supermemory is the only stateful component. No custom DB, no custom embeddings, no custom graph logic.
- `judge.ts` is a single dual-mode module. Both engines import it; LLM contract and fallback heuristics live in exactly one place.
- The MCP server is a transport shell only. All Mode B logic lives in `oracle.ts` so the web tab can reuse it over plain HTTP.
- Deterministic code handles ingestion, filtering, grouping, pairing, pre-screening, and formatting. The LLM is confined to one strict-JSON verdict per call.

---

## 2. Repository Layout

```
hypocrisy-auditor/
├── src/
│   ├── types.ts          # Event, Topic, Pair, RejectionRecord, Verdict union
│   ├── normalizer.ts     # json + github adapters, opinion & rejection extractors
│   ├── supermemory.ts    # thin client wrapper, baseURL :6767
│   ├── topics.ts         # keyword grouping + union-find (Audit mode only)
│   ├── judge.ts          # dual-mode LLM judge + deterministic fallbacks
│   ├── auditor.ts        # Mode A orchestration (batch)
│   ├── oracle.ts         # Mode B orchestration (query-time)
│   ├── mcp-server.ts     # MCP stdio server exposing get_vibe_check
│   ├── cli.ts            # ingest / audit / vibe-check commands
│   └── server.ts         # static file server + POST /api/vibe-check shim
├── web/
│   ├── index.html        # two tabs: Audit, Alignment
│   ├── style.css
│   └── app.js
├── data/
│   └── sample-events.json  # 15–20 fabricated events across 5 topics
├── out/                  # generated audit-<user>.json
└── package.json
```

---

## 3. Module Specifications

### 3.1 `types.ts`

```ts
interface Event {
  timestamp: string;   // ISO 8601
  source: 'github' | 'json';
  content: string;
  link: string;
  author: string;
}

interface RejectionRecord {
  timestamp: string;
  issueRef: string;
  rejectedApproach: string;
  statedReason: string;
  constraintTags: string[];   // fixed vocabulary only
  link: string;
}

type Verdict = AuditVerdict | AlignmentVerdict;

interface AuditVerdict {
  mode: 'audit';
  verdict: 'contradiction' | 'partial' | 'aligned';
  confidence: number;         // 0–1
  quip: string;               // ≤120 chars
  engine: 'llm' | 'heuristic_fallback';
}

interface AlignmentVerdict {
  mode: 'alignment';
  alignment_score: number;    // 0–1
  predicted_verdict: 'likely_accepted' | 'needs_rework' | 'likely_rejected';
  reasoning: { point: string; precedent_link?: string }[];  // ≤4 items
  alternative_suggestion: string;
  evidence_count: number;
  engine: 'llm' | 'heuristic_fallback';
}
```

### 3.2 `normalizer.ts`

- `fromJsonFile(path): Event[]` — parse, validate, sort by timestamp.
- `fromGitHub(target): Event[]` — public REST (issues, PR reviews, comments). Optional `GITHUB_TOKEN` env var for rate limits only.
- **Opinion-signal filter (Mode A):** min 40 chars AND matches `/\b(never|always|should|hate|love|best|worst|prefer|won't|refuse)\b/i`.
- **Rejection extractor (Mode B):** maintainer comments on closed/unmerged PRs matching `/\b(won't|don't want|not going to|out of scope|too large|new dependency|keep it in|belongs in|prefer)\b/i`, plus PR-closed-without-merge events. Emits `RejectionRecord`.
- **Fixed constraint vocabulary** (never LLM-generated, must be stable across ingests):
  `dependency-policy`, `change-size`, `layer-boundary`, `style`, `scope`.
- Idempotency: `customId = sha256(content + timestamp)`.

### 3.3 `supermemory.ts`

- `addMemory(tag, content, metadata)` → `POST /memories` with `containerTag`.
- `getAll(tag)` → all memories for a container.
- `searchContainer(tag, query, k)` → semantic search scoped to a container.
- Tags: `user:<username>` for statements, `repo:<owner/repo>` for rejections/constraints.
- Everything else (embeddings, graph edges, derive/update/contradiction relationships) is Supermemory's job. Do not reimplement.

### 3.4 `topics.ts` (Audit mode only — unchanged)

- Keyword set per statement: lowercase, strip stopwords.
- Same topic iff keyword overlap ≥ 2 **or** Supermemory search for A returns B in top-3 with high score.
- Union-find merge; label cluster with 2 most frequent keywords.
- One judged pair per topic: **earliest vs latest**. Middle statements render as a mini-timeline, never judged (avoids O(n²) LLM calls).

### 3.5 `judge.ts` (dual-mode)

- Entry: `judge(input: AuditInput | AlignmentInput): Promise<Verdict>`.
- Temperature 0, strict JSON output, parse-or-drop (no retry conversations).
- Runtime validation pipeline: `JSON.parse → schema validate → enum check → quote-substring check (Audit)`. Any failure discards LLM output and routes to fallback with `engine: 'heuristic_fallback'`.
- **Mode A fallback:** negation-flip heuristic (`never X` earlier + affirmative `X` later → contradiction).
- **Mode B fallback:** constraint-tag intersection. Tag the proposal with the fixed vocabulary; if tags intersect ≥1 rejection's `constraintTags`:
  - `predicted_verdict = 'likely_rejected'`
  - `alignment_score = clamp(1 - matchedRejections / totalRejections, 0.05, 0.5)`
  - `reasoning` = template strings citing matched precedent links.
- Score/label consistency contract: `likely_accepted ≥ 0.7`, `needs_rework 0.35–0.7`, `likely_rejected ≤ 0.35`.

### 3.6 `auditor.ts` (Mode A)

`getAll(user tag) → topics → pairs → judge(audit) → out/audit-<username>.json` (cards sorted contradictions-first by confidence).

### 3.7 `oracle.ts` (Mode B)

1. Parse `issue_url` → fetch issue title/body (GitHub REST, public).
2. `searchContainer('repo:<repo>', issueText + proposal, k=8)` → precedent `RejectionRecord`s.
3. `searchContainer('user:<maintainer>', proposal, k=5)` → stated opinions.
4. Run deterministic tag-intersection pre-screen; inject result into the LLM prompt as evidence item `[P0]` (evidence, not answer).
5. `judge({mode: 'alignment', ...})` → `AlignmentVerdict`.
6. If fewer than 2 relevant evidence items: return the insufficient-evidence default (see §5), never a confident guess.

### 3.8 `mcp-server.ts`

Standard MCP server, stdio transport, one tool, input validation, delegates to `oracle.ts`. No business logic (~80 lines).

### 3.9 `server.ts`

Serves `web/` and `out/`. Adds `POST /api/vibe-check` calling `oracle.ts` directly so the web tab works without an MCP client. One function, two transports.

### 3.10 `cli.ts`

```
npx hypocrisy ingest --github <username|owner/repo>   # repo form triggers rejection extraction
npx hypocrisy ingest --file data/sample-events.json
npx hypocrisy audit <username>
npx hypocrisy vibe-check <issue_url> --proposal <file|->   # stdin supported
```

### 3.11 `web/` (no framework)

- **Audit Tab:** Hypocrisy Score header (contradictions/topics, deterministic math), Earlier/Later cards with `CONTRADICTION` (red) / `EVOLVED` (amber) stamps, CSS stamp-slam animation, links to real GitHub comments, quip line, share-as-text button.
- **Alignment Tab:** issue URL field + proposal textarea → `POST /api/vibe-check` → approval-probability gauge, verdict stamp (`LIKELY MERGED` / `NEEDS REWORK` / `DEAD ON ARRIVAL`), reasoning bullets each linked to precedent, `alternative_suggestion` callout, and a visible low-confidence badge when `evidence_count < 2` or `engine === 'heuristic_fallback'`.

---

## 4. MCP Tool Schema: `get_vibe_check`

```json
{
  "name": "get_vibe_check",
  "description": "Predict whether a proposed change will be accepted by a repository's maintainers, based on their historical rejection patterns and stated constraints stored in Supermemory. Returns a strict JSON verdict with precedent citations.",
  "inputSchema": {
    "type": "object",
    "properties": {
      "issue_url": {
        "type": "string",
        "format": "uri",
        "description": "Public GitHub issue or PR URL the proposal targets."
      },
      "proposed_solution": {
        "type": "string",
        "minLength": 30,
        "maxLength": 8000,
        "description": "Plain-text description of the proposed change: approach, files touched, dependencies added, layer of implementation."
      }
    },
    "required": ["issue_url", "proposed_solution"]
  },
  "outputSchema": {
    "type": "object",
    "properties": {
      "alignment_score": { "type": "number", "minimum": 0, "maximum": 1 },
      "predicted_verdict": {
        "type": "string",
        "enum": ["likely_accepted", "needs_rework", "likely_rejected"]
      },
      "reasoning": {
        "type": "array",
        "maxItems": 4,
        "items": {
          "type": "object",
          "properties": {
            "point": { "type": "string" },
            "precedent_link": { "type": "string" }
          },
          "required": ["point"]
        }
      },
      "alternative_suggestion": { "type": "string" },
      "evidence_count": { "type": "integer" },
      "engine": { "type": "string", "enum": ["llm", "heuristic_fallback"] }
    },
    "required": ["alignment_score", "predicted_verdict", "reasoning", "alternative_suggestion", "evidence_count", "engine"]
  }
}
```

`evidence_count` and `engine` are mandatory: they prevent a zero-evidence guess from being presented as an oracle verdict.

---

## 5. Dual-Mode Judge System Prompt Template

```
SYSTEM:
You are a deterministic classification engine. You are not a chatbot and you
do not converse. You output exactly one JSON object matching the schema for
the current MODE and nothing else — no markdown, no preamble, no code fences.

Global rules:
- Use ONLY the evidence provided between <evidence> tags. You have no other
  knowledge about this person, repository, or codebase.
- Every reasoning point MUST reference an evidence item by its [id]. If you
  cannot support a point with an [id], omit the point.
- If evidence is insufficient to decide, you MUST return the designated
  insufficient-evidence output for the mode. Never invent a confident verdict.
- Verdict labels MUST be copied verbatim from the enum. Any other string is
  a failure.
- Quotes in output must be verbatim substrings of the evidence.

MODE: {{AUDIT | ALIGNMENT}}

=== IF MODE == AUDIT ===
Task: Compare an EARLIER statement to a LATER statement by the same author
on the same topic. Classify their relationship.

Labels (enum, verbatim):
- "contradiction": the later statement asserts what the earlier statement
  denied, or denies what it asserted, on the same subject and scope.
- "partial": the position shifted materially but with a stated or evident
  qualification (scope change, condition, "unless", tool version, context).
- "aligned": no material shift.

Insufficient-evidence output: {"verdict":"aligned","confidence":0.0,
"quip":""} — alignment at zero confidence, never a guessed contradiction.

Output schema:
{"verdict":"contradiction"|"partial"|"aligned",
 "confidence":<0.0-1.0>,
 "quip":"<max 120 chars, dry humor, references both dates, no insults>"}

<evidence>
[E1] EARLIER ({{date_early}}, {{link_early}}): "{{statement_early}}"
[E2] LATER   ({{date_late}},  {{link_late}}):  "{{statement_late}}"
</evidence>

=== IF MODE == ALIGNMENT ===
Task: Predict whether the maintainers of {{repo}} would accept the PROPOSAL,
using only their historical rejections, stated constraints, and opinions
provided as evidence. A deterministic pre-screen result is included as [P0];
treat it as one evidence item, not as the answer.

Labels (enum, verbatim):
- "likely_accepted": no retrieved constraint conflicts with the proposal.
- "needs_rework": the core approach is compatible but at least one cited
  constraint is violated in a fixable way.
- "likely_rejected": the proposal repeats an approach explicitly rejected
  before, or violates a constraint the maintainer has enforced 2+ times.

Scoring: alignment_score reflects the proportion and severity of violated
constraints among cited evidence. It must be consistent with the label:
likely_accepted ≥ 0.7, needs_rework 0.35–0.7, likely_rejected ≤ 0.35.

Insufficient-evidence output (fewer than 2 relevant evidence items):
{"alignment_score":0.5,"predicted_verdict":"needs_rework",
 "reasoning":[{"point":"Insufficient precedent history for this repository;
 verdict is a default, not a prediction."}],
 "alternative_suggestion":""}

alternative_suggestion rules: exactly one concrete reformulation that
satisfies every violated constraint cited in reasoning; must not introduce
elements contradicted by other evidence; empty string if likely_accepted.

Output schema:
{"alignment_score":<0.0-1.0>,
 "predicted_verdict":"likely_accepted"|"needs_rework"|"likely_rejected",
 "reasoning":[{"point":"<claim citing [id]>","precedent_link":"<url>"}],
 "alternative_suggestion":"<string>"}

<evidence>
[P0] PRE-SCREEN: {{prescreen_summary}}
[R1..Rn] REJECTIONS: ({{date}}, {{link}}) rejected "{{approach}}"
         because "{{stated_reason}}" [tags: {{constraint_tags}}]
[O1..On] STATED OPINIONS: ({{date}}, {{link}}) "{{statement}}"
</evidence>

PROPOSAL (targeting {{issue_url}}):
{{proposed_solution}}
```

The prompt reduces hallucination; the runtime validator in `judge.ts` eliminates its blast radius.

---

## 6. Build Plan (4 days)

| Day | Deliverables |
|-----|-------------|
| 1 | `types.ts`, JSON ingest, `supermemory.ts` wrapper, sample data (5 contradictory arcs incl. a "no new dependencies → use the mime package" arc), idempotent re-ingest |
| 2 | `topics.ts`, pair selection, dual-mode `judge.ts` with both fallbacks, `auditor.ts`, audit JSON output |
| 3 | Rejection extractor, `oracle.ts`, `mcp-server.ts`, `vibe-check` CLI command, `POST /api/vibe-check` |
| 4 | Two-tab web UI, stamps + gauge, GitHub adapter dry-runs on 2–3 real profiles/repos, filter threshold tuning, demo rehearsal |

## 7. Out of Scope (do not build)

- GitHub OAuth or any private data; public REST only.
- Realtime/streaming ingestion; batch only.
- Full pairwise comparison; earliest vs latest only.
- Chat interface of any kind.
- Custom embedding/clustering pipelines.
- Multi-user dashboard, auth, own persistence layer.
- LLM-generated topic labels or constraint tags.
- Twitter/X ingestion.

## 8. Demo Sequence (4 minutes)

1. **Hook (30s):** the API Dash story — a "no new dependencies" constraint that lived only in the maintainer's head; the eventual fix used a transitively available package, kept in the Previewer layer. "Projects have memory. People don't. We built the mirror."
2. **Ingest (45s):** `npx hypocrisy ingest --github <target>` live in the terminal; show event counts filling the Supermemory container.
3. **Audit (45s):** `npx hypocrisy audit <username>` → open Audit tab → Hypocrisy Score animates, first card stamps `CONTRADICTION` with real linked GitHub quotes.
4. **Vibe Check (90s):** paste a deliberately doomed proposal ("add a new dependency, refactor the model layer") into the Alignment tab → `DEAD ON ARRIVAL`, reasoning cites the real rejection precedents, `alternative_suggestion` proposes the constraint-respecting fix.
5. **Safety net (30s):** prepared sample persona whose arc is the API Dash saga itself, plus the heuristic fallback guarantees output with no LLM. Close: "Supermemory remembered the constraint. The contributor didn't have to."
