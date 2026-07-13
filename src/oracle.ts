import type { AlignmentVerdict, Event, RejectionRecord } from './types.js';
import { safeTag, searchContainer } from './supermemory.js';
import { tagConstraints } from './normalizer.js';
import { judge } from './judge.js';

// Mode B orchestration (query-time). Pure function, no transport concerns:
// both the MCP server and the HTTP shim call this.

function parseIssueUrl(issueUrl: string): { repo: string; ref: string } {
  const m = issueUrl.match(/github\.com\/([^/]+\/[^/]+)\/(?:issues|pull)\/(\d+)/);
  if (!m) throw new Error(`Not a GitHub issue/PR URL: ${issueUrl}`);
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
  maintainer?: string,  // optional: when set, filter rejections to this author only
): Promise<AlignmentVerdict> {
  const { repo, ref } = parseIssueUrl(issueUrl);
  const issueText = await fetchIssueText(repo, ref);

  // Precedent retrieval via Supermemory semantic search (no custom embeddings).
  // One container per repo, written and read with the SAME safeTag. Rejections
  // and opinions are discriminated by metadata.kind, never by separate tags.
  const tag = safeTag('repo', repo);
  const memories = await searchContainer(tag, `${issueText}\n${proposal}`, 100).catch(() => []);
  const kindOf = (m: (typeof memories)[number]) =>
    m.metadata?.kind ?? (m.metadata?.constraintTags ? 'rejection' : 'opinion');

  let rejMemories = memories.filter((m) => kindOf(m) === 'rejection');

  // When a specific maintainer is requested, narrow the rejection set to their
  // decisions only. This enables "would THIS maintainer reject this?" rather than
  // "has ANYONE in this repo ever said something rejection-shaped".
  let maintainerFiltered = false;
  if (maintainer) {
    const filtered = rejMemories.filter((m) => m.metadata?.author === maintainer);
    if (filtered.length > 0) {
      rejMemories = filtered;
      maintainerFiltered = true;
    }
    // If no records match, fall back to the full set with a note in the prescreen.
    console.error(`[oracle] maintainer filter "${maintainer}": ${filtered.length} of ${memories.filter(m => kindOf(m) === 'rejection').length} rejections matched`);
  }

  const opMemories = memories.filter((m) => kindOf(m) === 'opinion').slice(0, 5);

  // Diagnostics on stderr: stdout must stay clean for MCP protocol / JSON output.
  console.error(`[oracle] evidence: ${rejMemories.length} rejection(s), ${opMemories.length} opinion(s) in ${tag}`);
  if (memories.length === 0) {
    console.error(`[oracle] no stored memory for ${tag} - ingest first: npx tsx src/cli.ts ingest --github ${repo}`);
  }

  const precedents: RejectionRecord[] = rejMemories.map((m) => ({
    timestamp: m.metadata?.timestamp ?? '',
    issueRef: m.metadata?.issueRef ?? '',
    rejectedApproach: m.content,
    statedReason: m.content,
    constraintTags: (m.metadata?.constraintTags ?? '').split(',').filter(Boolean),
    link: m.metadata?.link ?? '',
    author: m.metadata?.author ?? 'unknown',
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
  const maintainerNote = maintainerFiltered
    ? ` (filtered to @${maintainer}'s decisions only)`
    : maintainer
      ? ` (maintainer filter @${maintainer} applied but no matching records found; using full pool)`
      : '';
  const prescreen = {
    matchedTags: proposalTags,
    matchedRejections,
    summary:
      matchedRejections.length > 0
        ? `Heuristic pre-screen${maintainerNote}: proposal tagged [${proposalTags.join(', ')}]; ${matchedRejections.length} historical rejection(s) share these constraint tags.`
        : `Heuristic pre-screen${maintainerNote}: proposal tagged [${proposalTags.join(', ') || 'none'}]; no constraint-tag overlap with historical rejections.`,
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
