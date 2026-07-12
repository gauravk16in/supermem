import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Event, RejectionRecord } from './types.js';

// --- Deterministic filters -------------------------------------------------

const OPINION_SIGNAL =
  /\b(never|always|should|hate|love|best|worst|prefer|won't|wont|refuse)\b/i;

const REJECTION_SIGNAL =
  /\b(won't|wont|don't want|dont want|not going to|out of scope|too large|too big|new dependency|keep it in|belongs in|prefer)\b/i;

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

export function isOpinion(content: string): boolean {
  // Strip URLs first: link-only comments are not opinions, and Supermemory
  // treats URL-like content as a webpage to fetch/extract (fails on 404s).
  const withoutUrls = content.replace(/https?:\/\/\S+/g, '').trim();
  return withoutUrls.length >= 40 && OPINION_SIGNAL.test(withoutUrls);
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
  if (!res.ok) {
    let isRateLimit = res.status === 429;
    if (res.status === 403) {
      if (res.headers.get('x-ratelimit-remaining') === '0') {
        isRateLimit = true;
      } else {
        const bodyText = await res.clone().text().catch(() => '');
        if (bodyText.toLowerCase().includes('rate limit')) {
          isRateLimit = true;
        }
      }
    }
    if (isRateLimit) {
      throw new Error(`GitHub API Rate Limit Exceeded (${res.status}). Please add a GITHUB_TOKEN to .env.`);
    }
    throw new Error(`GitHub ${path} -> ${res.status}`);
  }
  return res.json() as Promise<T>;
}

function handleGitHubError(e: unknown): [] {
  if (e instanceof Error && e.message.includes('Rate Limit')) throw e;
  return [];
}

// User form: public IssueCommentEvents from the events feed.
export async function fromGitHubUser(username: string): Promise<Event[]> {
  type Ev = {
    type: string;
    created_at: string;
    payload?: { comment?: { body?: string; html_url?: string } };
  };
  const pages = await Promise.all(
    [1, 2, 3].map((p) => gh<Ev[]>(`/users/${username}/events/public?per_page=100&page=${p}`).catch(handleGitHubError)),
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
): Promise<{ events: Event[]; rejections: RejectionRecord[] }> {
  type Comment = {
    body?: string;
    created_at: string;
    html_url: string;
    issue_url?: string;
    user?: { login?: string };
  };
  const pages = await Promise.all(
    [1, 2, 3].map((p) =>
      gh<Comment[]>(`/repos/${repo}/issues/comments?per_page=100&page=${p}&sort=created&direction=desc`).catch(handleGitHubError),
    ),
  );
  const comments = pages.flat().filter((c) => c.body);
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
      rejections.push({
        ...base,
        issueRef: c.issue_url ?? '',
        rejectedApproach: content.slice(0, 400),
        statedReason: content.slice(0, 400),
        constraintTags: tagConstraints(content),
      });
    }
  }
  return { events, rejections };
}
