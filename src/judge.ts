import type {
  AlignmentInput,
  AlignmentVerdict,
  AuditInput,
  AuditVerdict,
  JudgeInput,
  Verdict,
} from './types.js';
import { tagConstraints } from './normalizer.js';

// ---------------------------------------------------------------------------
// Single dual-mode judge. LLM confined to one strict-JSON verdict per call.
// Any parse/validation failure routes to the deterministic fallback.
// ---------------------------------------------------------------------------

const GLOBAL_RULES = `You are a deterministic classification engine. You are not a chatbot and you
do not converse. You output exactly one JSON object matching the schema for
the current MODE and nothing else - no markdown, no preamble, no code fences.

Global rules:
- Use ONLY the evidence provided between <evidence> tags. You have no other
  knowledge about this person, repository, or codebase.
- Every reasoning point MUST reference an evidence item by its [id]. If you
  cannot support a point with an [id], omit the point.
- If evidence is insufficient to decide, you MUST return the designated
  insufficient-evidence output for the mode. Never invent a confident verdict.
- Verdict labels MUST be copied verbatim from the enum. Any other string is
  a failure.
- Quotes in output must be verbatim substrings of the evidence.`;

function auditPrompt(input: AuditInput): string {
  const { earlier, later } = input.pair;
  return `${GLOBAL_RULES}

MODE: AUDIT
Task: Compare an EARLIER statement to a LATER statement by the same author
on the same topic. Classify their relationship.

Labels (enum, verbatim):
- "contradiction": the later statement asserts what the earlier statement
  denied, or denies what it asserted, on the same subject and scope.
- "partial": the position shifted materially but with a stated or evident
  qualification (scope change, condition, "unless", tool version, context).
- "aligned": no material shift.

Insufficient-evidence output: {"verdict":"aligned","confidence":0.0,"quip":""}

Output schema:
{"verdict":"contradiction"|"partial"|"aligned","confidence":<0.0-1.0>,"quip":"<max 120 chars, dry humor, references both dates, no insults>"}

<evidence>
[E1] EARLIER (${earlier.timestamp}, ${earlier.link}): "${earlier.content}"
[E2] LATER   (${later.timestamp}, ${later.link}): "${later.content}"
</evidence>`;
}

function alignmentPrompt(input: AlignmentInput): string {
  const rej = input.precedents
    .map((r, i) => `[R${i + 1}] REJECTION (${r.timestamp}, ${r.link}) rejected "${r.rejectedApproach}" because "${r.statedReason}" [tags: ${r.constraintTags.join(', ')}]`)
    .join('\n');
  const ops = input.opinions
    .map((o, i) => `[O${i + 1}] STATED OPINION (${o.timestamp}, ${o.link}) "${o.content}"`)
    .join('\n');
  return `${GLOBAL_RULES}

MODE: ALIGNMENT
Task: Predict whether the maintainers of ${input.repo} would accept the PROPOSAL,
using only their historical rejections, stated constraints, and opinions
provided as evidence. A deterministic pre-screen result is included as [P0];
treat it as one evidence item, not as the answer.

Labels (enum, verbatim):
- "likely_accepted": no retrieved constraint conflicts with the proposal.
- "needs_rework": the core approach is compatible but at least one cited
  constraint is violated in a fixable way.
- "likely_rejected": the proposal repeats an approach explicitly rejected
  before, or violates a constraint the maintainer has enforced 2+ times.

Scoring: alignment_score must be consistent with the label:
likely_accepted >= 0.7, needs_rework 0.35-0.7, likely_rejected <= 0.35.

Insufficient-evidence output (fewer than 2 relevant evidence items):
{"alignment_score":0.5,"predicted_verdict":"needs_rework","reasoning":[{"point":"Insufficient precedent history for this repository; verdict is a default, not a prediction."}],"alternative_suggestion":""}

alternative_suggestion rules: exactly one concrete reformulation that
satisfies every violated constraint cited in reasoning; must not introduce
elements contradicted by other evidence; empty string if likely_accepted.

Output schema:
{"alignment_score":<0.0-1.0>,"predicted_verdict":"likely_accepted"|"needs_rework"|"likely_rejected","reasoning":[{"point":"<claim citing [id]>","precedent_link":"<url>"}],"alternative_suggestion":"<string>"}

<evidence>
[P0] PRE-SCREEN: ${input.prescreen.summary}
${rej}
${ops}
</evidence>

PROPOSAL (targeting ${input.issueUrl}):
${input.proposal}`;
}

// --- LLM transport (OpenAI-compatible; local or hosted, temperature 0) ------

async function callLLM(prompt: string): Promise<string | null> {
  const base = process.env.LLM_BASE_URL;
  if (!base) return null;
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.LLM_API_KEY ?? 'local'}`,
      },
      body: JSON.stringify({
        model: process.env.LLM_MODEL ?? 'gpt-4o-mini',
        temperature: 0,
        max_tokens: 300,
        messages: [{ role: 'system', content: prompt }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content ?? null;
  } catch {
    return null; // unresponsive LLM -> deterministic fallback
  }
}

// --- Runtime validation: parse-or-drop, never retry into a conversation -----

function extractJson(raw: string): string {
  const start = raw.indexOf('{');
  if (start === -1) return raw.trim();
  let depth = 0;
  for (let i = start; i < raw.length; i++) {
    if (raw[i] === '{') depth++;
    else if (raw[i] === '}') {
      depth--;
      if (depth === 0) {
        return raw.substring(start, i + 1);
      }
    }
  }
  return raw.trim();
}

function parseAudit(raw: string): AuditVerdict | null {
  try {
    const v = JSON.parse(extractJson(raw));
    if (!['contradiction', 'partial', 'aligned'].includes(v.verdict)) return null;
    if (typeof v.confidence !== 'number' || v.confidence < 0 || v.confidence > 1) return null;
    if (typeof v.quip !== 'string' || v.quip.length > 160) return null;
    return { mode: 'audit', verdict: v.verdict, confidence: v.confidence, quip: v.quip, engine: 'llm' };
  } catch {
    return null;
  }
}

function parseAlignment(raw: string, evidenceCount: number): AlignmentVerdict | null {
  try {
    const v = JSON.parse(extractJson(raw));
    if (!['likely_accepted', 'needs_rework', 'likely_rejected'].includes(v.predicted_verdict)) return null;
    if (typeof v.alignment_score !== 'number' || v.alignment_score < 0 || v.alignment_score > 1) return null;
    if (!Array.isArray(v.reasoning) || v.reasoning.length > 4) return null;
    if (typeof v.alternative_suggestion !== 'string') return null;
    return {
      mode: 'alignment',
      alignment_score: v.alignment_score,
      predicted_verdict: v.predicted_verdict,
      reasoning: v.reasoning,
      alternative_suggestion: v.alternative_suggestion,
      evidence_count: evidenceCount,
      engine: 'llm',
    };
  } catch {
    return null;
  }
}

// --- Deterministic fallbacks -------------------------------------------------

const NEGATION = /\b(never|won't|wont|refuse|no longer|hate|worst|stop using|don't|dont)\b/i;

export function auditFallback(input: AuditInput): AuditVerdict {
  const { earlier, later } = input.pair;
  const flip = NEGATION.test(earlier.content) !== NEGATION.test(later.content);
  return {
    mode: 'audit',
    verdict: flip ? 'contradiction' : 'aligned',
    confidence: flip ? 0.6 : 0.3,
    quip: flip
      ? `Strong words in ${earlier.timestamp.slice(0, 4)}. Different words in ${later.timestamp.slice(0, 4)}.`
      : '',
    engine: 'heuristic_fallback',
  };
}

export function alignmentFallback(input: AlignmentInput): AlignmentVerdict {
  const proposalTags = tagConstraints(input.proposal);
  const matched = input.precedents.filter((r) =>
    r.constraintTags.some((t) => proposalTags.includes(t)),
  );
  const evidenceCount = input.precedents.length + input.opinions.length;
  if (matched.length === 0) {
    return {
      mode: 'alignment',
      alignment_score: 0.5,
      predicted_verdict: 'needs_rework',
      reasoning: [{ point: 'No constraint conflicts detected by heuristic pre-screen; verdict is a default, not a prediction.' }],
      alternative_suggestion: '',
      evidence_count: evidenceCount,
      engine: 'heuristic_fallback',
    };
  }
  const score = Math.min(0.5, Math.max(0.05, 1 - matched.length / Math.max(1, input.precedents.length)));
  return {
    mode: 'alignment',
    alignment_score: score,
    predicted_verdict: 'likely_rejected',
    reasoning: matched.slice(0, 4).map((r) => ({
      point: `Proposal matches previously rejected pattern [tags: ${r.constraintTags.join(', ')}]: "${r.statedReason.slice(0, 120)}"`,
      precedent_link: r.link,
    })),
    alternative_suggestion:
      'Reformulate the change to avoid the violated constraints cited above (no new dependencies, keep the change local to the affected layer, minimize diff size).',
    evidence_count: evidenceCount,
    engine: 'heuristic_fallback',
  };
}

// --- Entry -------------------------------------------------------------------

export async function judge(input: JudgeInput): Promise<Verdict> {
  if (input.mode === 'audit') {
    const raw = await callLLM(auditPrompt(input));
    return (raw && parseAudit(raw)) || auditFallback(input);
  }
  const evidenceCount = input.precedents.length + input.opinions.length;
  if (evidenceCount < 2) return alignmentFallback(input);
  const raw = await callLLM(alignmentPrompt(input));
  return (raw && parseAlignment(raw, evidenceCount)) || alignmentFallback(input);
}
