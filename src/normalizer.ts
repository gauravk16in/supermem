import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Event, RejectionRecord } from './types.js';

// --- Deterministic filters -------------------------------------------------

// Opinion signal: things people say that reveal a preference or belief.
// Real GitHub comments almost never say "I hate" or "I love" — they say
// "I think", "we should", "please don't", "this is not the right way", etc.
const OPINION_SIGNAL =
  /\b(never|always|should|shouldn't|should not|hate|love|best|worst|prefer|prefer(red|ring)|won't|wont|refuse|recommend|think|believe|suggest|feel like|i\s+(think|feel|believe|suggest|recommend|prefer|would|rather|wouldn't|don't think)|we\s+(should|shouldn't|never|always|prefer|think|want|don't|do not)|please\s+(don't|avoid|use|stop|keep)|not\s+(a\s+good|the\s+right|the\s+best|ideal)|this\s+(is|isn't|should|needs)|better\s+(to|off|approach)|instead\s+of|rather\s+than|ideally|personally|honestly|frankly|in\s+my\s+(opinion|view|experience))\b/i;

// Rejection signal: maintainer decisions to close/decline/redirect a contribution.
const REJECTION_SIGNAL =
  /\b(won't|wont|will\s+not|don't\s+want|dont\s+want|not\s+going\s+to|out\s+of\s+scope|too\s+(large|big|complex|broad|general|specific)|new\s+dependency|add(ing)?\s+(a\s+)?new\s+(dep|package|library)|keep\s+it\s+(in|simple|minimal)|belongs\s+in|prefer(s|red)?|closing|won't\s+fix|wontfix|not\s+planned|not\s+accept|can't\s+accept|cannot\s+accept|duplicate|already\s+(covered|handled|done|exists)|this\s+(is|was|would\s+be)\s+(a\s+)?(duplicate|breaking|out\s+of|not)|not\s+the\s+(right|correct|intended)\s+(place|way|approach|fix)|we\s+(don't|do\s+not|won't|won't\s+be|aren't|are\s+not)\s+(support|accept|add|include|merge|want|plan|intend)|let's\s+(keep|not|avoid|stick)|please\s+(don't|avoid|keep|use|revert)|should\s+(be\s+in|stay\s+in|go\s+in|remain|not\s+be|avoid)|not\s+our\s+(goal|focus|scope|responsibility|job)|beyond\s+(the\s+)?scope)\b/i;

// Fixed constraint vocabulary. NEVER LLM-generated: tags must be stable
// across ingests or precedent search degrades.
export const CONSTRAINT_VOCAB: Record<string, RegExp> = {
  'dependency-policy': /\b(dependenc(y|ies)|package|library|libraries|import|npm|pub|pip|add(ing)?\s+(a\s+)?new)\b/i,
  'change-size': /\b(large|huge|big|refactor|rewrite|massive|many files|too long|hundreds of lines)\b/i,
  'layer-boundary': /\b(model layer|widget|previewer|architecture|belongs in|move (it|this)|separation|rendering hint|ui layer)\b/i,
  style: /\b(style|format(ting)?|lint|naming|convention)\b/i,
  scope: /\b(scope|out of scope|feature creep|unrelated)\b/i,
};

export function tagConstraints(text: string): string[] {
  return Object.entries(CONSTRAINT_VOCAB)
    .filter(([, re]) => re.test(text))
    .map(([tag]) => tag);
}

// Minimum-specificity gate for isOpinion (design choice: option 1 over --strict flag).
// Require the matched statement to also contain at least one "technical noun" heuristic:
// a word of >= 5 chars that is NOT in the hedge-word adjacency list below.
// This significantly reduces false positives on real GitHub threads where "should",
// "I think", "prefer" appear in nuanced technical discussion without being simple
// opinion flip-flops that we can audit for consistency.
const HEDGE_WORDS = new Set([
  'think', 'maybe', 'probably', 'wonder', 'guess', 'seems', 'might', 'could', 'would',
  'often', 'sometimes', 'usually', 'generally', 'simply', 'really', 'quite', 'those',
  'these', 'there', 'their', 'other', 'which', 'where', 'about', 'after', 'before',
  'again', 'every', 'being', 'doing', 'going', 'thing', 'stuff', 'place', 'point',
  'great', 'small', 'large', 'first', 'still', 'while', 'since', 'until', 'right',
  'wrong', 'clear', 'using', 'would', 'having', 'making', 'given', 'looks', 'feels',
]);

function hasTechnicalNoun(text: string): boolean {
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/);
  return words.some((w) => w.length >= 5 && !HEDGE_WORDS.has(w));
}

export function isOpinion(content: string): boolean {
  // Strip URLs first: link-only comments are not opinions, and Supermemory
  // treats URL-like content as a webpage to fetch/extract (fails on 404s).
  const withoutUrls = content.replace(/https?:\/\/\S+/g, '').trim();
  // Shorter threshold (25 chars) because maintainer decisions can be terse.
  // Both the opinion-signal regex AND the technical-noun gate must match to
  // reduce false positives on generic "I think this is fine" comments.
  return (
    withoutUrls.length >= 25 &&
    OPINION_SIGNAL.test(withoutUrls) &&
    hasTechnicalNoun(withoutUrls)
  );
}

export function isRejection(content: string): boolean {
  return REJECTION_SIGNAL.test(content);
}

// Idempotency: re-running ingest never duplicates memories.
export function customId(e: { content: string; timestamp: string }): string {
  return createHash('sha256').update(e.content + e.timestamp).digest('hex').slice(0, 24);
}

// --- Adapters ---------------------------------------------------------------

export function fromJsonFile(path: string, author: string): Event[] {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Partial<Event>[];
  return raw
    .filter((e): e is Event => Boolean(e.timestamp && e.content))
    .map((e) => ({
      timestamp: e.timestamp,
      source: (e.source as Event['source']) ?? 'json',
      content: e.content.trim(),
      link: e.link ?? '',
      author: e.author ?? author,
    }))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

const GH = 'https://api.github.com';

function ghHeaders(): Record<string, string> {
  const h: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'hypocrisy-auditor',
  };
  if (process.env.GITHUB_TOKEN) h.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return h;
}

async function gh<T>(path: string): Promise<T> {
  const res = await fetch(`${GH}${path}`, { headers: ghHeaders() });
  if (!res.ok) throw new Error(`GitHub ${path} -> ${res.status}`);
  return res.json() as Promise<T>;
}

// User form: public IssueCommentEvents from the events feed.
export async function fromGitHubUser(username: string): Promise<Event[]> {
  type Ev = {
    type: string;
    created_at: string;
    payload?: { comment?: { body?: string; html_url?: string } };
  };
  const pages = await Promise.all(
    [1, 2, 3].map((p) => gh<Ev[]>(`/users/${username}/events/public?per_page=100&page=${p}`).catch(() => [])),
  );
  return pages
    .flat()
    .filter((e) => e.type === 'IssueCommentEvent' && e.payload?.comment?.body)
    .map((e) => ({
      timestamp: e.created_at,
      source: 'github' as const,
      content: e.payload!.comment!.body!.trim(),
      link: e.payload!.comment!.html_url ?? '',
      author: username,
    }))
    .filter((e) => isOpinion(e.content))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

// Repo form: issue comments scanned for rejection signals -> RejectionRecords,
// plus opinion statements attributed to their authors.
export async function fromGitHubRepo(
  repo: string,
): Promise<{ events: Event[]; rejections: RejectionRecord[]; rawCount: number }> {
  type Comment = {
    body?: string;
    created_at: string;
    html_url: string;
    issue_url?: string;
    user?: { login?: string };
  };
  // Fetch up to 5 pages (500 comments) sorted newest first so we get recent signals
  const pages = await Promise.all(
    [1, 2, 3, 4, 5].map((p) =>
      gh<Comment[]>(`/repos/${repo}/issues/comments?per_page=100&page=${p}&sort=created&direction=desc`).catch(() => []),
    ),
  );
  const comments = pages.flat().filter((c) => c.body);
  const rawCount = comments.length;
  const events: Event[] = [];
  const rejections: RejectionRecord[] = [];
  for (const c of comments) {
    const content = c.body!.trim();
    const base = {
      timestamp: c.created_at,
      link: c.html_url,
    };
    if (isOpinion(content)) {
      events.push({ ...base, source: 'github', content, author: c.user?.login ?? 'unknown' });
    }
    if (isRejection(content)) {
      // Extract numeric issue ref from issue_url like .../issues/123
      const issueRef = (c.issue_url ?? '').match(/\/(\d+)$/)?.[1] ?? '';
      rejections.push({
        ...base,
        issueRef,
        rejectedApproach: content.slice(0, 400),
        statedReason: content.slice(0, 400),
        constraintTags: tagConstraints(content),
        author: c.user?.login ?? 'unknown',
      });
    }
  }
  return { events, rejections, rawCount };
}
