#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import {
  customId,
  fromGitHubRepo,
  fromGitHubUser,
  fromJsonFile,
  isOpinion,
} from './normalizer.js';
import { addMemory, safeTag } from './supermemory.js';
import { runAudit } from './auditor.js';
import { getVibeCheck } from './oracle.js';
import type { Event, RejectionRecord } from './types.js';

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function ingestEvents(events: Event[], tag?: string): Promise<number> {
  let n = 0;
  let skipped = 0;
  for (const e of events) {
    try {
      await addMemory(
        tag ?? safeTag('user', e.author),
        e.content,
        { timestamp: e.timestamp, link: e.link, source: e.source, author: e.author, kind: 'opinion' },
        customId(e),
      );
      n++;
    } catch (err) {
      // One bad record must never abort the batch.
      skipped++;
      console.error(`\n  skipped event (${(err as Error).message.slice(0, 120)})`);
    }
    process.stdout.write(`\r  memories stored: ${n}${skipped ? `, skipped: ${skipped}` : ''}`);
  }
  process.stdout.write('\n');
  return n;
}

async function ingestRejections(repo: string, rejections: RejectionRecord[]): Promise<number> {
  let n = 0;
  let skipped = 0;
  for (const r of rejections) {
    try {
      await addMemory(
        safeTag('repo', repo),
        `${r.statedReason}`,
        {
          timestamp: r.timestamp,
          link: r.link,
          issueRef: r.issueRef,
          constraintTags: r.constraintTags.join(','),
          kind: 'rejection',
        },
        customId({ content: r.statedReason, timestamp: r.timestamp }),
      );
      n++;
    } catch (err) {
      skipped++;
      console.error(`\n  skipped rejection (${(err as Error).message.slice(0, 120)})`);
    }
    process.stdout.write(`\r  rejection records stored: ${n}${skipped ? `, skipped: ${skipped}` : ''}`);
  }
  process.stdout.write('\n');
  return n;
}

const cmd = process.argv[2];

if (cmd === 'ingest') {
  const gh = arg('--github');
  const file = arg('--file');
  if (file) {
    const author = arg('--user') ?? 'sample-dev';
    const events = fromJsonFile(file, author).filter((e) => isOpinion(e.content));
    console.log(`Ingesting ${events.length} opinion statements for user:${author}`);
    await ingestEvents(events);
  } else if (gh && gh.includes('/')) {
    console.log(`Scanning repo ${gh} for opinions and rejection signals...`);
    const { events, rejections } = await fromGitHubRepo(gh);
    console.log(`Found ${events.length} opinion statements, ${rejections.length} rejection records`);
    console.log(`Storing everything under container ${safeTag('repo', gh)}`);
    await ingestEvents(events, safeTag('repo', gh));
    await ingestRejections(gh, rejections);
  } else if (gh) {
    console.log(`Scanning public activity for user ${gh}...`);
    const events = await fromGitHubUser(gh);
    console.log(`Found ${events.length} opinion statements`);
    await ingestEvents(events);
  } else {
    console.error('Usage: hypocrisy ingest --github <username|owner/repo> | --file <events.json> [--user <name>]');
    process.exit(1);
  }
} else if (cmd === 'audit') {
  const username = process.argv[3];
  if (!username) {
    console.error('Usage: hypocrisy audit <username>');
    process.exit(1);
  }
  const report = await runAudit(username);
  if (report.topicsJudged === 0) {
    console.log(`No comparable statements found for user:${username}.`);
    console.log(`Did you ingest first? Try: npx tsx src/cli.ts ingest --file data/sample-events.json --user ${username}`);
  }
  console.log(`Topics judged: ${report.topicsJudged}`);
  console.log(`Hypocrisy score: ${(report.hypocrisyScore * 100).toFixed(0)}%`);
  for (const c of report.cards) {
    console.log(`  [${c.verdict.verdict.toUpperCase()}] ${c.pair.topic} (${c.verdict.engine})`);
  }
  console.log(`Report written to out/audit-${username}.json`);
} else if (cmd === 'vibe-check') {
  const issueUrl = process.argv[3];
  const proposalArg = arg('--proposal');
  if (!issueUrl || !proposalArg) {
    console.error('Usage: hypocrisy vibe-check <issue_url> --proposal <file|->');
    process.exit(1);
  }
  const proposal =
    proposalArg === '-' ? readFileSync(0, 'utf8') : readFileSync(proposalArg, 'utf8');
  const verdict = await getVibeCheck(issueUrl, proposal);
  console.log(JSON.stringify(verdict, null, 2));
} else {
  console.error('Commands: ingest | audit | vibe-check');
  process.exit(1);
}
