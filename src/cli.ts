#!/usr/bin/env node
// ── Load .env FIRST — tsx never auto-loads it ──────────────────────────────
import { loadEnv } from './env.js';
loadEnv();
// ────────────────────────────────────────────────────────────────────────────
import { readFileSync, createReadStream } from 'node:fs';
import * as readline from 'node:readline';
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
import { prepareIssue } from './issue-pipeline.js';
import type { Event, RejectionRecord } from './types.js';

// ─── ANSI Color Palette ────────────────────────────────────────────────────────
const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[38;2;255;77;94m',
  amber: '\x1b[38;2;255;177;77m',
  green: '\x1b[38;2;61;220;132m',
  accent: '\x1b[38;2;124;108;255m',
  ink: '\x1b[38;2;232;232;240m',
  muted: '\x1b[38;2;138;138;160m',
  cyan: '\x1b[38;2;80;220;220m',
  bgRed: '\x1b[48;2;80;20;30m',
  bgGreen: '\x1b[48;2;20;60;35m',
  bgAmber: '\x1b[48;2;70;50;10m',
  bgAccent: '\x1b[48;2;35;30;80m',
} as const;

// ─── Banner ────────────────────────────────────────────────────────────────────
function showBanner(): void {
  console.log(`
${C.accent}${C.bold}
  ██████╗ ███████╗ ██████╗███████╗██╗██████╗ ████████╗███████╗
  ██╔══██╗██╔════╝██╔════╝██╔════╝██║██╔══██╗╚══██╔══╝██╔════╝
  ██████╔╝█████╗  ██║     █████╗  ██║██████╔╝   ██║   ███████╗
  ██╔══██╗██╔══╝  ██║     ██╔══╝  ██║██╔═══╝    ██║   ╚════██║
  ██║  ██║███████╗╚██████╗███████╗██║██║        ██║   ███████║
  ╚═╝  ╚═╝╚══════╝ ╚═════╝╚══════╝╚═╝╚═╝        ╚═╝   ╚══════╝
${C.reset}
  ${C.muted}The decision history of your codebase.${C.reset}
`);
}

// ─── Interactive menu ──────────────────────────────────────────────────────────
async function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.on('SIGINT', () => process.exit(0));
  return new Promise((resolve) => {
    rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); });
  });
}

async function select(title: string, options: { label: string; hint?: string }[]): Promise<number> {
  console.log(`  ${C.ink}${title}${C.reset}\n`);
  options.forEach((opt, i) => {
    console.log(`  ${C.accent}${i + 1}${C.reset}  ${C.ink}${opt.label}${C.reset}${opt.hint ? `  ${C.muted}${opt.hint}${C.reset}` : ''}`);
  });
  console.log();
  const ans = await prompt(`  ${C.muted}Enter number:${C.reset} `);
  const n = parseInt(ans, 10);
  if (isNaN(n) || n < 1 || n > options.length) {
    console.error(`\n  ${C.red}✖${C.reset}  Invalid choice.\n`);
    process.exit(1);
  }
  return n - 1;
}

// ─── Help ──────────────────────────────────────────────────────────────────────
function showHelp(): void {
  showBanner();
  console.log(`
  ${C.muted}USAGE${C.reset}
    ${C.cyan}receipts${C.reset}                          ${C.muted}interactive mode${C.reset}
    ${C.cyan}receipts audit${C.reset} ${C.ink}<username>${C.reset}         ${C.muted}audit a GitHub user's opinions${C.reset}
    ${C.cyan}receipts check${C.reset} ${C.ink}<issue-url>${C.reset}        ${C.muted}vibe-check a proposal against a repo${C.reset}
    ${C.cyan}receipts ingest${C.reset} ${C.ink}<username|repo>${C.reset}   ${C.muted}load GitHub history into memory${C.reset}
    ${C.cyan}receipts prepare-issue${C.reset} ${C.ink}<owner/repo> <issue-id>${C.reset} ${C.muted}prepare issue context files${C.reset}

  ${C.muted}VERDICTS${C.reset}
    ${C.red}● CONTRADICTION${C.reset}   position reversed completely
    ${C.amber}● EVOLVED${C.reset}         shift with context
    ${C.green}● CONSISTENT${C.reset}      no material change
`);
}

// ─── Spinner ────────────────────────────────────────────────────────────────────
const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
function createSpinner(label: string) {
  let i = 0;
  if (!process.stdout.isTTY) {
    process.stdout.write(`  ${label}...\n`);
    return { update: (_msg: string) => { }, stop: (_done?: string) => { } };
  }
  const interval = setInterval(() => {
    process.stdout.write(`\r  ${C.accent}${FRAMES[i % FRAMES.length]}${C.reset}  ${C.ink}${label}${C.reset}   \x1b[K`);
    i++;
  }, 80);
  return {
    update(msg: string) { label = msg; },
    stop(done?: string) {
      clearInterval(interval);
      if (done) process.stdout.write(`\r  ${C.green}✔${C.reset}  ${C.ink}${done}${C.reset}\x1b[K\n`);
      else process.stdout.write('\r\x1b[K');
    },
  };
}

function progressBar(n: number, total: number, width = 28): string {
  const filled = Math.round((n / Math.max(total, 1)) * width);
  return `[${C.accent}${'█'.repeat(filled)}${C.muted}${'-'.repeat(width - filled)}${C.reset}]`;
}

function section(title: string): void {
  console.log(`\n  ${C.accent}${C.bold}${title}${C.reset}`);
  console.log(`  ${C.muted}${'─'.repeat(title.length + 2)}${C.reset}`);
}

// ─── Verdict rendering ─────────────────────────────────────────────────────────
const VERDICT_STYLE: Record<string, { color: string; bg: string; label: string }> = {
  contradiction: { color: C.red, bg: C.bgRed, label: '● CONTRADICTION' },
  partial: { color: C.amber, bg: C.bgAmber, label: '● EVOLVED       ' },
  aligned: { color: C.green, bg: C.bgGreen, label: '● CONSISTENT    ' },
};

function renderVerdict(topic: string, verdict: string, engine: string, quip: string): void {
  const s = VERDICT_STYLE[verdict] ?? VERDICT_STYLE.aligned;
  const stamp = `${s.bg}${s.color}${C.bold} ${s.label} ${C.reset}`;
  const eng = engine === 'heuristic_fallback' ? `${C.amber}[heuristic]${C.reset}` : `${C.muted}[llm]${C.reset}`;
  console.log(`\n  ${stamp}  ${C.ink}${topic}${C.reset}  ${eng}`);
  if (quip) console.log(`  ${C.muted}  "${quip}"${C.reset}`);
}

// ─── Ingest helpers ────────────────────────────────────────────────────────────
async function ingestEvents(events: Event[], tag?: string): Promise<number> {
  if (events.length === 0) return 0;
  let n = 0, skipped = 0, firstError = '';
  const spinner = createSpinner(`Storing ${events.length} memories`);
  for (const e of events) {
    const cleanContent = e.content.replace(/https?:\/\/\S+/g, '[link]').trim();
    if (!cleanContent || cleanContent.length < 10) { skipped++; continue; }
    try {
      await addMemory(
        tag ?? safeTag('user', e.author),
        cleanContent,
        { timestamp: e.timestamp, link: e.link, source: e.source, author: e.author, kind: 'opinion' },
        customId(e),
      );
      n++;
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.includes('fetch failed') || msg.includes('ECONNREFUSED')) {
        spinner.stop();
        console.error(`\n  ${C.red}✖${C.reset}  Supermemory is not running. Start it: ${C.cyan}npx supermemory local${C.reset}\n`);
        process.exit(1);
      }
      skipped++;
      if (!firstError) firstError = msg.slice(0, 120);
    }
    spinner.update(`Embedding memories ${progressBar(n, events.length)} ${n}/${events.length}${skipped ? `  ${C.amber}skipped: ${skipped}${C.reset}` : ''}`);
  }
  spinner.stop(`Stored ${C.green}${n}${C.reset} memories${skipped ? `  ${C.amber}(${skipped} skipped)${C.reset}` : ''}`);
  return n;
}

async function ingestRejections(repo: string, rejections: RejectionRecord[]): Promise<number> {
  if (rejections.length === 0) return 0;
  let n = 0, skipped = 0, firstError = '';
  const spinner = createSpinner(`Storing ${rejections.length} rejection records`);
  for (const r of rejections) {
    try {
      await addMemory(
        safeTag('repo', repo),
        `${r.statedReason}`,
        { timestamp: r.timestamp, link: r.link, issueRef: r.issueRef, constraintTags: r.constraintTags.join(','), kind: 'rejection', author: r.author },
        customId({ content: r.statedReason, timestamp: r.timestamp }),
      );
      n++;
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.includes('fetch failed') || msg.includes('ECONNREFUSED')) {
        spinner.stop();
        console.error(`\n  ${C.red}✖${C.reset}  Supermemory is not running. Start it: ${C.cyan}npx supermemory local${C.reset}\n`);
        process.exit(1);
      }
      skipped++;
      if (!firstError) firstError = msg.slice(0, 120);
    }
    spinner.update(`Embedding rejections ${progressBar(n, rejections.length)} ${n}/${rejections.length}`);
  }
  spinner.stop(`Stored ${C.green}${n}${C.reset} rejection records${skipped ? `  ${C.amber}(${skipped} skipped)${C.reset}` : ''}`);
  return n;
}

// ─── Command implementations ───────────────────────────────────────────────────
async function cmdIngest(target: string): Promise<void> {
  if (!target) {
    console.error(`\n  ${C.red}✖${C.reset}  Provide a GitHub username or owner/repo.\n`);
    console.error(`  ${C.cyan}receipts ingest${C.reset} ${C.muted}<username>${C.reset}`);
    console.error(`  ${C.cyan}receipts ingest${C.reset} ${C.muted}<owner/repo>${C.reset}\n`);
    process.exit(1);
  }

  if (target.includes('/')) {
    section(`Scanning repo: ${target}`);
    console.log();
    const spinner = createSpinner('Fetching GitHub issue comments');
    const { events, rejections, rawCount } = await fromGitHubRepo(target);
    spinner.stop(`Scanned ${C.ink}${rawCount}${C.reset} comments → ${C.green}${events.length}${C.reset} opinions, ${C.green}${rejections.length}${C.reset} rejections`);
    if (events.length === 0 && rejections.length === 0) {
      console.log(`\n  ${C.amber}⚠${C.reset}  No signals found. Vibe-check will use heuristic fallback.\n`);
    }
    await ingestEvents(events, safeTag('repo', target));
    await ingestRejections(target, rejections);
    console.log(`\n  ${C.green}${C.bold}Done!${C.reset} Now run:\n  ${C.cyan}receipts check${C.reset} ${C.muted}https://github.com/${target}/issues/1${C.reset}\n`);
  } else {
    section(`Scanning user: ${target}`);
    console.log();
    const spinner = createSpinner(`Fetching public activity for ${target}`);
    const events = await fromGitHubUser(target);
    spinner.stop(`Fetched ${C.green}${events.length}${C.reset} opinion statements`);
    if (events.length === 0) {
      console.log(`\n  ${C.amber}⚠${C.reset}  No public opinions found for ${C.ink}${target}${C.reset}.\n`);
      process.exit(0);
    }
    await ingestEvents(events);
    console.log(`\n  ${C.green}${C.bold}Done!${C.reset} Now run:\n  ${C.cyan}receipts audit${C.reset} ${C.muted}${target}${C.reset}\n`);
  }
}

async function cmdAudit(username: string): Promise<void> {
  if (!username) {
    console.error(`\n  ${C.red}✖${C.reset}  Provide a GitHub username.\n`);
    console.error(`  ${C.cyan}receipts audit${C.reset} ${C.muted}<username>${C.reset}\n`);
    process.exit(1);
  }

  section(`Audit: ${username}`);
  console.log();

  const spinner = createSpinner('Fetching memories from Supermemory');
  const origLog = console.log;
  let fetchMsg = '';
  (console as any).log = (msg: string) => { fetchMsg = msg; spinner.update(String(msg)); };
  let report: Awaited<ReturnType<typeof runAudit>>;
  try {
    report = await runAudit(username);
  } catch (err) {
    (console as any).log = origLog;
    spinner.stop();
    const msg = (err as Error).message ?? String(err);
    const isConn = msg.includes('ECONNREFUSED') || msg.includes('fetch failed');
    console.error(`\n  ${C.red}✖${C.reset}  ${isConn ? 'Could not connect to Supermemory. Is it running?' : msg.slice(0, 200)}\n`);
    process.exit(1);
  }
  (console as any).log = origLog;
  spinner.stop(fetchMsg || 'Analysis complete');

  if (report.topicsJudged === 0) {
    console.log(`\n  ${C.amber}⚠${C.reset}  No data for ${C.accent}${username}${C.reset}. Ingest first:\n  ${C.cyan}receipts ingest${C.reset} ${C.muted}${username}${C.reset}\n`);
    process.exit(0);
  }

  const scorePct = Math.round(report.hypocrisyScore * 100);
  const scoreColor = scorePct >= 60 ? C.red : scorePct >= 30 ? C.amber : C.green;
  const contradictions = report.cards.filter(c => c.verdict.verdict === 'contradiction').length;
  const partial = report.cards.filter(c => c.verdict.verdict === 'partial').length;
  const consistent = report.cards.filter(c => c.verdict.verdict === 'aligned').length;

  console.log(`  ${C.muted}Topics:${C.reset}  ${C.ink}${report.topicsJudged} total analyzed${C.reset}`);
  console.log(`           ${C.red}${contradictions} contradictions${C.reset}, ${C.amber}${partial} evolved${C.reset}, ${C.green}${consistent} consistent${C.reset}`);
  console.log(`  ${C.muted}Score:${C.reset}   ${scoreColor}${C.bold}${scorePct}%${C.reset}  ${progressBar(scorePct, 100, 32)}`);

  section('Findings');
  for (const c of report.cards) {
    renderVerdict(c.pair.topic, c.verdict.verdict, c.verdict.engine, c.verdict.quip);
    const { earlier, later } = c.pair;
    console.log(`\n    ${C.muted}Earlier (${earlier.timestamp.slice(0, 10)}):${C.reset}`);
    console.log(`    ${C.dim}"${earlier.content.slice(0, 120)}${earlier.content.length > 120 ? '…' : ''}"${C.reset}`);
    console.log(`    ${C.muted}Later   (${later.timestamp.slice(0, 10)}):${C.reset}`);
    console.log(`    ${C.dim}"${later.content.slice(0, 120)}${later.content.length > 120 ? '…' : ''}"${C.reset}`);
  }

  const hasHeuristic = report.cards.some(c => c.verdict.engine === 'heuristic_fallback');
  if (hasHeuristic) {
    console.log(`\n  ${C.muted}* [heuristic] indicates the LLM was unavailable and a local text-matching fallback was used.${C.reset}`);
  }

  const safeFilename = username.replace(/\//g, '-');
  console.log(`\n  ${C.green}✔${C.reset}  Saved to ${C.accent}out/audit-${safeFilename}.json${C.reset}\n`);
}

async function cmdPrepareIssue(repo: string, issueId?: string): Promise<void> {
  if (!repo || !issueId) {
    console.error(`\n  ${C.red}✖${C.reset}  Provide a GitHub repo and issue number.\n`);
    console.error(`  ${C.cyan}receipts prepare-issue${C.reset} ${C.muted}<owner/repo> <issue-id>${C.reset}\n`);
    process.exit(1);
  }

  const parsedId = Number(issueId);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    console.error(`\n  ${C.red}✖${C.reset}  Issue ID must be a positive integer.\n`);
    process.exit(1);
  }

  section('Preparing issue context');
  console.log(`  ${C.muted}Repository:${C.reset} ${C.ink}${repo}${C.reset}`);
  console.log(`  ${C.muted}Issue:${C.reset}      ${C.ink}#${parsedId}${C.reset}\n`);

  const spinner = createSpinner('Fetching issue context');
  try {
    const result = await prepareIssue(repo, parsedId);
    spinner.stop(`Prepared issue context${result.storedInSupermemory ? ` • stored in Supermemory` : ''}`);
    console.log(`\n  ${C.green}✔${C.reset}  Wrote ${C.accent}issue_${parsedId}.json${C.reset} and ${C.accent}agent_instruct.md${C.reset}\n`);
  } catch (err) {
    spinner.stop();
    console.error(`\n  ${C.red}✖${C.reset}  ${(err as Error).message.slice(0, 240)}\n`);
    process.exit(1);
  }
}

async function cmdCheck(issueUrl: string, proposal?: string): Promise<void> {
  if (!issueUrl) {
    console.error(`\n  ${C.red}✖${C.reset}  Provide a GitHub issue URL.\n`);
    console.error(`  ${C.cyan}receipts check${C.reset} ${C.muted}<issue-url>${C.reset}\n`);
    process.exit(1);
  }

  if (!issueUrl.match(/github\.com\/[^/]+\/[^/]+\/(issues|pull)\/\d+/)) {
    console.error(`\n  ${C.red}✖${C.reset}  URL must be a GitHub issue or PR.\n  Got: ${C.ink}${issueUrl}${C.reset}\n`);
    process.exit(1);
  }

  let proposalText = proposal ?? '';

  if (!proposalText) {
    console.log(`\n  ${C.muted}Describe your proposed change${C.reset} ${C.dim}(press Enter twice when done):${C.reset}\n`);
    const lines: string[] = [];
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.on('SIGINT', () => process.exit(0));
    await new Promise<void>((resolve) => {
      rl.on('line', (line) => {
        if (line === '' && lines.length > 0 && lines[lines.length - 1] === '') {
          rl.close();
        } else {
          lines.push(line);
        }
      });
      rl.on('close', () => resolve());
    });
    proposalText = lines.join('\n').trim();
  }

  if (proposalText === '-') {
    if (process.stdin.isTTY) {
      process.stdout.write(`\n  ${C.accent}◈${C.reset}  ${C.ink}Type your proposal, then press ${C.bold}Ctrl+D${C.reset}${C.ink}:${C.reset}\n\n`);
    }
    proposalText = readFileSync(0, 'utf8').trim();
  } else if (proposalText.endsWith('.md') || proposalText.endsWith('.txt')) {
    try { proposalText = readFileSync(proposalText, 'utf8').trim(); } catch {
      console.error(`\n  ${C.red}✖${C.reset}  Could not read file: ${C.ink}${proposalText}${C.reset}\n`);
      process.exit(1);
    }
  }

  if (!proposalText || proposalText.length < 30) {
    console.error(`\n  ${C.red}✖${C.reset}  Proposal too short (min 30 chars).\n`);
    process.exit(1);
  }

  section('Vibe Check');
  console.log(`  ${C.muted}Issue:${C.reset}    ${C.ink}${issueUrl}${C.reset}`);
  console.log(`  ${C.muted}Proposal:${C.reset} ${C.ink}${proposalText.slice(0, 100).replace(/\n/g, ' ')}${proposalText.length > 100 ? '…' : ''}${C.reset}\n`);

  const spinner = createSpinner('Searching for precedents');
  const verdict = await getVibeCheck(issueUrl, proposalText).catch((err) => {
    spinner.stop();
    console.error(`\n  ${C.red}✖${C.reset}  ${(err as Error).message.includes('ECONNREFUSED') ? 'Supermemory is not running.' : (err as Error).message.slice(0, 200)}\n`);
    process.exit(1);
  }) as Awaited<ReturnType<typeof getVibeCheck>>;
  spinner.stop('Analysis complete');

  const VIBE_STYLE: Record<string, { color: string; label: string }> = {
    likely_accepted: { color: C.green, label: '● LIKELY MERGED   ' },
    needs_rework: { color: C.amber, label: '● NEEDS REWORK    ' },
    likely_rejected: { color: C.red, label: '● DEAD ON ARRIVAL ' },
  };
  const vs = VIBE_STYLE[verdict.predicted_verdict] ?? VIBE_STYLE.needs_rework;
  const pct = Math.round(verdict.alignment_score * 100);

  console.log(`\n  ${vs.color}${C.bold} ${vs.label} ${C.reset}  ${C.ink}Approval probability: ${C.bold}${pct}%${C.reset}`);
  console.log(`  ${C.muted}Evidence: ${verdict.evidence_count} items  ·  Engine: ${verdict.engine}${C.reset}`);

  if (verdict.evidence_count < 2) {
    const repoMatch = issueUrl.match(/github\.com\/([^/]+\/[^/]+)\//);
    const repo = repoMatch ? repoMatch[1] : '<owner/repo>';
    console.log(`\n  ${C.amber}⚠${C.reset}  Low confidence — ingest the repo first:\n  ${C.cyan}receipts ingest${C.reset} ${C.muted}${repo}${C.reset}`);
  }

  section('Reasoning');
  for (const r of verdict.reasoning) {
    console.log(`  ${C.muted}•${C.reset} ${C.ink}${r.point}${C.reset}`);
    if (r.precedent_link) console.log(`    ${C.accent}↳ ${r.precedent_link}${C.reset}`);
  }

  if (verdict.alternative_suggestion) {
    section('Suggestion');
    console.log(`  ${C.green}${verdict.alternative_suggestion}${C.reset}`);
  }
  console.log();
}

// ─── Interactive mode ──────────────────────────────────────────────────────────
async function interactive(): Promise<void> {
  showBanner();

  const choice = await select('What do you want to do?', [
    { label: 'Audit a GitHub user', hint: 'surface contradictions in their public opinions' },
    { label: 'Vibe-check a proposal', hint: 'predict if a PR will be accepted' },
    { label: 'Ingest GitHub history', hint: 'load a user or repo into memory' },
  ]);

  if (choice === 0) {
    const username = await prompt(`\n  ${C.muted}GitHub username:${C.reset} `);
    await cmdAudit(username);
  } else if (choice === 1) {
    const issueUrl = await prompt(`\n  ${C.muted}GitHub issue / PR URL:${C.reset} `);
    await cmdCheck(issueUrl);
  } else {
    const target = await prompt(`\n  ${C.muted}GitHub username or owner/repo:${C.reset} `);
    await cmdIngest(target);
  }
}

// ─── Entry point ───────────────────────────────────────────────────────────────
const [, , cmd, arg1, arg2] = process.argv;

if (!cmd || cmd === '--help' || cmd === '-h') {
  if (!cmd) {
    await interactive();
  } else {
    showHelp();
  }
} else if (cmd === 'audit') {
  await cmdAudit(arg1);
} else if (cmd === 'check' || cmd === 'vibe-check') {
  const proposalFlagIdx = process.argv.indexOf('--proposal');
  const proposalFromFlag = proposalFlagIdx >= 0 ? process.argv.slice(proposalFlagIdx + 1).join(' ') : undefined;
  await cmdCheck(arg1, proposalFromFlag ?? arg2);
} else if (cmd === 'prepare-issue') {
  await cmdPrepareIssue(arg1, arg2);
} else if (cmd === 'ingest') {
  // Support both: `receipts ingest <target>` and legacy `--github <target>`
  const ghFlag = process.argv.indexOf('--github');
  const fileFlag = process.argv.indexOf('--file');

  if (ghFlag >= 0) {
    await cmdIngest(process.argv[ghFlag + 1] ?? '');
  } else if (fileFlag >= 0) {
    const file = process.argv[fileFlag + 1] ?? '';
    const userIdx = process.argv.indexOf('--user');
    const author = userIdx >= 0 ? process.argv[userIdx + 1] : 'sample-dev';
    section('Ingesting from file');
    console.log(`  ${C.muted}file:${C.reset}  ${C.ink}${file}${C.reset}\n`);
    const events = fromJsonFile(file, author).filter((e) => isOpinion(e.content));
    console.log(`  ${C.muted}Found${C.reset} ${C.green}${events.length}${C.reset} opinion statements\n`);
    await ingestEvents(events);
    console.log(`\n  ${C.green}${C.bold}Done!${C.reset} Run:\n  ${C.cyan}receipts audit${C.reset} ${C.muted}${author}${C.reset}\n`);
  } else {
    await cmdIngest(arg1 ?? '');
  }
} else {
  showBanner();
  console.error(`  ${C.red}✖${C.reset}  Unknown command: ${C.ink}${cmd}${C.reset}`);
  console.error(`  Run ${C.cyan}receipts --help${C.reset} to see all commands.\n`);
  process.exit(1);
}
