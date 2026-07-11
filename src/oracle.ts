import type { AlignmentVerdict, Event, RejectionRecord } from './types.js';
import { safeTag, searchContainer } from './supermemory.js';
import { tagConstraints } from './normalizer.js';
import { judge } from './judge.js';

// Mode B orchestration (query-time). Pure function, no transport concerns:
// both the MCP server and the HTTP shim call this.

export class BadRequestError extends Error {
  readonly code = 'BAD_REQUEST';
  constructor(message: string) {
    super(message);
    this.name = 'BadRequestError';
  }
}

function parseIssueUrl(issueUrl: string): { repo: string; ref: string } {
  const m = issueUrl.match(/github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)/);
  if (!m) {
    throw new BadRequestError(`Not a GitHub issue/PR URL: ${issueUrl}`);
  }
  return { repo: m[1], ref: m[2] };
}

async function fetchIssueText(repo: string, ref: string): Promise<string> {
  try {
    const res = await fetch(`https://api.github.com/repos/${repo}/issues/${ref}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'hypocrisy-auditor',
        ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
      },
    });
    if (!res.ok) return '';
    const issue = (await res.json()) as { title?: string; body?: string };
    return `${issue.title ?? ''}\n${issue.body ?? ''}`.trim();
  } catch {
    return '';
  }
}

export async function getVibeCheck(
  issueUrl: string,
  proposal: string,
): Promise<AlignmentVerdict> {
  const { repo, ref } = parseIssueUrl(issueUrl);
  const issueText = await fetchIssueText(repo, ref);

  // Precedent retrieval via Supermemory semantic search (no custom embeddings).
  // One container per repo, written and read with the SAME safeTag. Rejections
  // and opinions are discriminated by metadata.kind, never by separate tags.
  const tag = safeTag('repo', repo);
  let memories = await searchContainer(tag, `${issueText}\n${proposal}`, 12).catch(() => []);
  const kindOf = (m: (typeof memories)[number]) =>
    m.metadata?.kind ?? (m.metadata?.constraintTags ? 'rejection' : 'opinion');

  // Diagnostics on stderr: stdout must stay clean for MCP protocol / JSON output.
  console.error(`[oracle] evidence: ${memories.length} item(s) in ${tag}`);
  if (memories.length === 0) {
    console.error(`[oracle] no stored memory for ${tag} - auto-ingesting from GitHub...`);
    const { fromGitHubRepo } = await import('./normalizer.js');
    const { ingestEvents, ingestRejections } = await import('./ingester.js');
    try {
      const ingestTask = (async () => {
        const { events, rejections } = await fromGitHubRepo(repo);
        await ingestEvents(events, tag);
        await ingestRejections(repo, rejections);
      })();
      await Promise.race([
        ingestTask,
        new Promise((_, reject) => setTimeout(() => reject(new Error('auto-ingest timeout')), 10000))
      ]);
      // Re-fetch memories
      memories = await searchContainer(tag, `${issueText}\n${proposal}`, 12).catch(() => []);
      if (memories.length === 0) {
        console.error(`[oracle] warning: memories still empty after auto-ingest for ${tag}`);
      }
    } catch (e) {
      console.error(`[oracle] auto-ingest failed or timed out:`, e);
    }
  }

  const rejMemories = memories.filter((m) => kindOf(m) === 'rejection');
  const opMemories = memories.filter((m) => kindOf(m) === 'opinion').slice(0, 5);

  const precedents: RejectionRecord[] = rejMemories.map((m) => ({
    timestamp: m.metadata?.timestamp ?? '',
    issueRef: m.metadata?.issueRef ?? '',
    rejectedApproach: m.content,
    statedReason: m.content,
    constraintTags: (m.metadata?.constraintTags ?? '').split(',').filter(Boolean),
    link: m.metadata?.link ?? '',
  }));

  const opinions: Event[] = opMemories.map((m) => ({
    timestamp: m.metadata?.timestamp ?? '',
    source: 'github' as const,
    content: m.content,
    link: m.metadata?.link ?? '',
    author: m.metadata?.author ?? repo.split('/')[0],
  }));

  // Deterministic pre-screen, injected into the prompt as evidence [P0].
  const proposalTags = tagConstraints(proposal);
  const matchedRejections = precedents.filter((r) =>
    r.constraintTags.some((t) => proposalTags.includes(t)),
  );
  const prescreen = {
    matchedTags: proposalTags,
    matchedRejections,
    summary:
      matchedRejections.length > 0
        ? `Heuristic pre-screen: proposal tagged [${proposalTags.join(', ')}]; ${matchedRejections.length} historical rejection(s) share these constraint tags.`
        : `Heuristic pre-screen: proposal tagged [${proposalTags.join(', ') || 'none'}]; no constraint-tag overlap with historical rejections.`,
  };

  return (await judge({
    mode: 'alignment',
    repo,
    issueUrl,
    issueText,
    proposal,
    precedents,
    opinions,
    prescreen,
  })) as AlignmentVerdict;
}
