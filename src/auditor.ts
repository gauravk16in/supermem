import { mkdirSync, writeFileSync } from 'node:fs';
import type { AuditReport, AuditVerdict, Event } from './types.js';
import { getAll, safeTag } from './supermemory.js';
import { groupTopics, pickPairs } from './topics.js';
import { judge } from './judge.js';

// Mode A orchestration (batch): fetch -> topics -> pairs -> judge -> JSON.
export async function runAudit(username: string): Promise<AuditReport> {
  const memories = await getAll(safeTag('user', username));
  const events: Event[] = memories
    .map((m) => ({
      // Prefer the ingested statement timestamp; fall back to Supermemory's
      // createdAt so shape differences never zero out the audit.
      timestamp: m.metadata?.timestamp ?? m.createdAt ?? '',
      source: (m.metadata?.source as Event['source']) ?? 'json',
      content: m.content,
      link: m.metadata?.link ?? '',
      author: username,
    }))
    .filter((e) => e.content && e.timestamp);
  console.log(`Fetched ${memories.length} memories -> ${events.length} usable events`);

  const topics = groupTopics(events);
  const pairs = pickPairs(topics);

  const cards: { pair: (typeof pairs)[number]; verdict: AuditVerdict }[] = [];
  for (const pair of pairs) {
    const verdict = (await judge({ mode: 'audit', pair })) as AuditVerdict;
    cards.push({ pair, verdict });
  }

  // Contradictions first, then by confidence.
  const rank = { contradiction: 0, partial: 1, aligned: 2 } as const;
  cards.sort(
    (a, b) =>
      rank[a.verdict.verdict] - rank[b.verdict.verdict] ||
      b.verdict.confidence - a.verdict.confidence,
  );

  const contradictions = cards.filter((c) => c.verdict.verdict === 'contradiction').length;
  const report: AuditReport = {
    username,
    generatedAt: new Date().toISOString(),
    hypocrisyScore: pairs.length ? contradictions / pairs.length : 0,
    topicsJudged: pairs.length,
    cards,
  };

  mkdirSync('out', { recursive: true });
  const safeFilename = username.replace(/\//g, '-');
  writeFileSync(`out/audit-${safeFilename}.json`, JSON.stringify(report, null, 2));
  return report;
}
