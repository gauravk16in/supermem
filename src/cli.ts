#!/usr/bin/env node
// ── Load .env FIRST — tsx never auto-loads it ──────────────────────────────
import { loadEnv } from './env.js';
loadEnv();
// ────────────────────────────────────────────────────────────────────────────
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
import { prepareIssue } from './issue-pipeline.js';
import type { Event, RejectionRecord } from './types.js';

// ─── ANSI Color Palette (matches web UI) ─────────────────────────────────────
const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  // Colors
  red: '\x1b[38;2;255;77;94m',
  amber: '\x1b[38;2;255;177;77m',
  green: '\x1b[38;2;61;220;132m',
  accent: '\x1b[38;2;124;108;255m',
  ink: '\x1b[38;2;232;232;240m',
  muted: '\x1b[38;2;138;138;160m',
  cyan: '\x1b[38;2;80;220;220m',
  // BG
  bgRed: '\x1b[48;2;80;20;30m',
  bgGreen: '\x1b[48;2;20;60;35m',
  bgAmber: '\x1b[48;2;70;50;10m',
  bgAccent: '\x1b[48;2;35;30;80m',
} as const;

const VERSION = '0.1.0';

// ─── ASCII Art Banner (dotted Daytona style) ──────────────────────────────────
const LOGO_LEFT = [
  '                                          ',
  '     ·██·····  ·██████·  ·█████████·     ',
  '     ·██·····  ·██···██· ·██·······      ',
  '     ·██████·  ·██···██· ·███████·       ',
  '     ·██·····  ·██···██· ·██·······      ',
  '     ·██·····  ·██···██· ·██·            ',
  '     ·██·····  ·██████·  ·█████████·     ',
  '                                          ',
  '   ·▄▄·  ·█·   ·█·  ·█████·             ',
  '   ·█··  ·█·   ·█·  ·█·               ',
  '   ·███· ·██████·   ·█████·           ',
  '   ·█··  ·█·   ·█·  ·█·             ',
  '   ·▀▀·  ·█·   ·█·  ·█████·          ',
  '                                          ',
];

const LOGO_RIGHT = [
  '',
  `  ${C.accent}${C.bold}Receipts${C.reset}`,
  `  ${C.muted}Projects have memory.${C.reset}`,
  `  ${C.muted}People don't.${C.reset}`,
  `  ${C.muted}We built the mirror.${C.reset}`,
  '',
  `  ${C.dim}v${VERSION}${C.reset}`,
  '',
  `  ${C.muted}─────────────────────────${C.reset}`,
  '',
  `  ${C.ink}Get started${C.reset}`,
  '',
  `  ${C.green}>${C.reset} ${C.cyan}receipts ingest${C.reset} ${C.muted}--github <user>${C.reset}`,
  `    ${C.muted}receipts audit <user>${C.reset}`,
  `    ${C.muted}receipts vibe-check <url>${C.reset}`,
  '',
  `  ${C.muted}view all commands: ${C.accent}receipts --help${C.reset}`,
];

function showWelcome(): void {
  process.stdout.write('\n');
  const maxLines = Math.max(LOGO_LEFT.length, LOGO_RIGHT.length);
  for (let i = 0; i < maxLines; i++) {
    const left = C.accent + (LOGO_LEFT[i] ?? ''.padEnd(42)) + C.reset;
    const right = LOGO_RIGHT[i] ?? '';
    process.stdout.write(`${left}  ${right}\n`);
  }
  process.stdout.write('\n');
}

// ─── --help ───────────────────────────────────────────────────────────────────
function showHelp(): void {
  const h = (s: string) => `${C.accent}${C.bold}${s}${C.reset}`;
  const cmd = (s: string) => `${C.green}${s}${C.reset}`;
  const flag = (s: string) => `${C.cyan}${s}${C.reset}`;
  const dim = (s: string) => `${C.muted}${s}${C.reset}`;

  console.log(`
${h('RECEIPTS')} ${dim(`v${VERSION}`)}
${dim('Maintainer Alignment & Consistency Engine')}

${h('USAGE')}
  ${cmd('receipts')} ${flag('<command>')} ${dim('[options]')}

${h('COMMANDS')}

  ${cmd('ingest')}
    ${dim('Load opinions and rejection signals into memory.')}

    ${flag('--github')} ${dim('<username>')}      Scan all public activity for a user
    ${flag('--github')} ${dim('<owner/repo>')}    Scan repo issues/PRs for rejection signals
    ${flag('--file')}   ${dim('<events.json>')}   Load a local JSON events file
    ${flag('--user')}   ${dim('<name>')}           Tag events to this username (with --file)

    ${dim('Examples:')}
      ${C.ink}receipts ingest --github torvalds${C.reset}
      ${C.ink}receipts ingest --github torvalds/linux${C.reset}
      ${C.ink}receipts ingest --file data/sample-events.json --user sample-dev${C.reset}

  ${cmd('audit')} ${flag('<username>')}
    ${dim('Run the consistency audit for a user. Produces a JSON report')}
    ${dim('in out/audit-<username>.json and prints a verdict summary.')}

    ${dim('Example:')}
      ${C.ink}receipts audit sample-dev${C.reset}

  ${cmd('vibe-check')} ${flag('<issue_url>')} ${flag('--proposal')} ${dim('<file|->')}
    ${dim('Predict whether a PR/issue proposal will be accepted')}
    ${dim('by the repo maintainers, based on their rejection history.')}

    ${dim('Examples:')}
      ${C.ink}receipts vibe-check https://github.com/org/repo/issues/42 --proposal ./my-rfc.md${C.reset}
      ${C.ink}echo "Add a new CLI flag" | receipts vibe-check <url> --proposal -${C.reset}

  ${cmd('prepare-issue')} ${flag('<owner/repo>')} ${flag('<issue_id>')}
    ${dim('Prepare repository context for issue implementation.')}

    ${dim('Example:')}
      ${C.ink}npx tsx src/cli.ts prepare-issue foss42/apidash 123${C.reset}

${h('ENV VARS')}
  ${flag('LLM_BASE_URL')}    ${dim('OpenAI-compatible base URL (e.g. http://localhost:11434/v1)')}
  ${flag('LLM_API_KEY')}     ${dim('API key (default: "local")')}
  ${flag('LLM_MODEL')}       ${dim('Model name (default: gpt-4o-mini)')}
  ${flag('GITHUB_TOKEN')}    ${dim('GitHub PAT to avoid rate limits')}
  ${flag('SUPERMEMORY_API_KEY')} ${dim('Your Supermemory key')}

${h('OUTPUT')}
  Verdicts are color-coded:
  ${C.red}${C.bold}● CONTRADICTION${C.reset}  ${dim('— The position reversed completely')}
  ${C.amber}${C.bold}● EVOLVED${C.reset}       ${dim('— Shift with stated qualification')}
  ${C.green}${C.bold}● CONSISTENT${C.reset}    ${dim('— No material change detected')}
`);
}

// ─── Spinner ──────────────────────────────────────────────────────────────────
const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

function createSpinner(label: string) {
  let i = 0;
  const isTTY = process.stdout.isTTY;
  if (!isTTY) {
    process.stdout.write(`  ${label}...\n`);
    return { update: (_msg: string) => { }, stop: (_done?: string) => { } };
  }
  const interval = setInterval(() => {
    process.stdout.write(`\r  ${C.accent}${FRAMES[i % FRAMES.length]}${C.reset}  ${C.ink}${label}${C.reset}  ${C.muted}(this may take a moment)${C.reset}   `);
    i++;
  }, 80);
  return {
    update(msg: string) {
      label = msg;
    },
    stop(done?: string) {
      clearInterval(interval);
      if (done) {
        process.stdout.write(`\r  ${C.green}✔${C.reset}  ${C.ink}${done}${C.reset}                           \n`);
      } else {
        process.stdout.write('\r                                                              \r');
      }
    },
  };
}

// ─── Progress bar ─────────────────────────────────────────────────────────────
function progressBar(n: number, total: number, width = 28): string {
  const filled = Math.round((n / Math.max(total, 1)) * width);
  const bar = C.accent + '█'.repeat(filled) + C.muted + '░'.repeat(width - filled) + C.reset;
  return `[${bar}]`;
}

// ─── Arg helpers ──────────────────────────────────────────────────────────────
function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
function hasFlag(flag: string): boolean {
  return process.argv.includes(flag);
}

// ─── Section header ───────────────────────────────────────────────────────────
function section(title: string): void {
  console.log(`\n  ${C.accent}${C.bold}${title}${C.reset}`);
  console.log(`  ${C.muted}${'─'.repeat(title.length + 2)}${C.reset}`);
}

// ─── Verdict rendering ────────────────────────────────────────────────────────
const VERDICT_STYLE: Record<string, { color: string; bg: string; label: string }> = {
  contradiction: { color: C.red, bg: C.bgRed, label: '● CONTRADICTION' },
  partial: { color: C.amber, bg: C.bgAmber, label: '● EVOLVED       ' },
  aligned: { color: C.green, bg: C.bgGreen, label: '● CONSISTENT    ' },
};

function renderVerdict(topic: string, verdict: string, engine: string, quip: string): void {
  const s = VERDICT_STYLE[verdict] ?? VERDICT_STYLE.aligned;
  const stamp = `${s.bg}${s.color}${C.bold} ${s.label} ${C.reset}`;
  const eng = engine === 'heuristic_fallback'
    ? `${C.amber}[heuristic]${C.reset}`
    : `${C.muted}[llm]${C.reset}`;
  console.log(`\n  ${stamp}  ${C.ink}${topic}${C.reset}  ${eng}`);
  if (quip) console.log(`  ${C.muted}  "${quip}"${C.reset}`);
}

// ─── Ingest helpers ───────────────────────────────────────────────────────────
async function ingestEvents(events: Event[], tag?: string): Promise<number> {
  if (events.length === 0) return 0;
  let n = 0;
  let skipped = 0;
  let firstError = '';
  const spinner = createSpinner(`Storing ${events.length} memories`);
  for (const e of events) {
    // Strip embedded URLs — Supermemory treats URL-like strings as pages to scrape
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
      skipped++;
      if (!firstError) firstError = (err as Error).message.slice(0, 120);
    }
    spinner.update(`Storing memories ${progressBar(n, events.length)} ${n}/${events.length}${skipped ? `  ${C.amber}skipped: ${skipped}${C.reset}` : ''}`);
  }
  spinner.stop(`Stored ${C.green}${n}${C.reset} memories${skipped ? `  ${C.amber}(${skipped} skipped)${C.reset}` : ''}`);
  if (skipped > 0 && firstError) {
    const isConn = firstError.includes('fetch failed') || firstError.includes('ECONNREFUSED');
    if (isConn) {
      console.log(`\n  ${C.red}✖${C.reset}  ${C.ink}Supermemory is not running!${C.reset}`);
      console.log(`  ${C.muted}  Start it with: ${C.cyan}npx supermemory local${C.reset}`);
      console.log(`  ${C.muted}  Then re-run this command.${C.reset}\n`);
    } else {
      console.log(`  ${C.amber}⚠${C.reset}  First error: ${C.muted}${firstError}${C.reset}`);
    }
  }
  return n;
}


async function ingestRejections(repo: string, rejections: RejectionRecord[]): Promise<number> {
  if (rejections.length === 0) return 0;
  let n = 0;
  let skipped = 0;
  let firstError = '';
  const spinner = createSpinner(`Storing ${rejections.length} rejection records`);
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
      if (!firstError) firstError = (err as Error).message.slice(0, 120);
    }
    spinner.update(`Storing rejections ${progressBar(n, rejections.length)} ${n}/${rejections.length}`);
  }
  spinner.stop(`Stored ${C.green}${n}${C.reset} rejection records${skipped ? `  ${C.amber}(${skipped} skipped)${C.reset}` : ''}`);
  if (skipped > 0 && firstError && (firstError.includes('fetch failed') || firstError.includes('ECONNREFUSED'))) {
    console.log(`\n  ${C.red}✖${C.reset}  ${C.ink}Supermemory is not running! Start it: ${C.cyan}npx supermemory local${C.reset}\n`);
  }
  return n;
}

// ─── Main ─────────────────────────────────────────────────────────────────────
const cmd = process.argv[2];

// No command or --help/-h
if (!cmd || cmd === '--help' || cmd === '-h') {
  if (!cmd) showWelcome();
  else showHelp();
  process.exit(0);
}

if (cmd === 'ingest') {
  const gh = arg('--github');
  const file = arg('--file');

  if (file) {
    const author = arg('--user') ?? 'sample-dev';
    section(`Ingesting from file`);
    console.log(`  ${C.muted}file:${C.reset}   ${C.ink}${file}${C.reset}`);
    console.log(`  ${C.muted}user:${C.reset}   ${C.ink}${author}${C.reset}`);
    const events = fromJsonFile(file, author).filter((e) => isOpinion(e.content));
    console.log(`  ${C.muted}Found${C.reset}   ${C.green}${events.length}${C.reset} opinion statements\n`);
    await ingestEvents(events);
    console.log(`\n  ${C.green}${C.bold}Done!${C.reset} Run: ${C.cyan}npx tsx src/cli.ts audit ${author}${C.reset}\n`);

  } else if (gh && gh.includes('/')) {
    section(`Scanning repo`);
    console.log(`  ${C.muted}repo:${C.reset}   ${C.ink}${gh}${C.reset}\n`);
    const spinner = createSpinner('Fetching GitHub issue comments');
    const { events, rejections, rawCount } = await fromGitHubRepo(gh);
    spinner.stop(`Scanned ${C.ink}${rawCount}${C.reset} comments → ${C.green}${events.length}${C.reset} opinions, ${C.green}${rejections.length}${C.reset} rejections`);
    if (events.length === 0 && rejections.length === 0) {
      console.log(`\n  ${C.amber}⚠${C.reset}  ${C.ink}No opinion/rejection signals found in ${rawCount} comments.${C.reset}`);
      console.log(`  ${C.muted}  This is normal for repos with short/bot-heavy comments.`);
      console.log(`  ${C.muted}  Vibe-check will still run with heuristic fallback.${C.reset}\n`);
    }
    console.log(`  ${C.muted}Container:${C.reset} ${C.accent}${safeTag('repo', gh)}${C.reset}\n`);
    await ingestEvents(events, safeTag('repo', gh));
    await ingestRejections(gh, rejections);
    const exampleIssue = `https://github.com/${gh}/issues/1`;
    console.log(`\n  ${C.green}${C.bold}Done!${C.reset} Now run a vibe-check:`);
    console.log(`  ${C.cyan}echo${C.reset} ${C.muted}"<your proposal text>"${C.reset} | ${C.cyan}npx tsx src/cli.ts vibe-check${C.reset} ${exampleIssue} ${C.cyan}--proposal${C.reset} -\n`);

  } else if (gh) {
    section(`Scanning user`);
    console.log(`  ${C.muted}user:${C.reset}   ${C.ink}${gh}${C.reset}\n`);
    const spinner = createSpinner(`Fetching public activity for ${gh}`);
    const events = await fromGitHubUser(gh);
    spinner.stop(`Fetched ${C.green}${events.length}${C.reset} opinion statements`);
    if (events.length === 0) {
      console.log(`\n  ${C.amber}⚠${C.reset}  No public opinions found for ${C.ink}${gh}${C.reset}.`);
      console.log(`  ${C.muted}    Make sure the username is correct and has public activity.${C.reset}\n`);
      process.exit(0);
    }
    console.log();
    await ingestEvents(events);
    console.log(`\n  ${C.green}${C.bold}Done!${C.reset} Run: ${C.cyan}receipts audit ${gh}${C.reset}\n`);

  } else {
    console.error(`\n  ${C.red}✖${C.reset}  Missing required option.\n`);
    console.error(`  Usage: ${C.cyan}receipts ingest${C.reset} ${C.muted}--github <username|owner/repo>${C.reset}`);
    console.error(`         ${C.cyan}receipts ingest${C.reset} ${C.muted}--file <events.json> [--user <name>]${C.reset}\n`);
    process.exit(1);
  }

} else if (cmd === 'audit') {
  const username = process.argv[3];
  if (!username) {
    console.error(`\n  ${C.red}✖${C.reset}  Missing username.\n`);
    console.error(`  Usage: ${C.cyan}receipts audit${C.reset} ${C.muted}<username>${C.reset}\n`);
    process.exit(1);
  }

  section(`Audit: ${username}`);
  console.log();

  const spinner = createSpinner('Fetching memories from Supermemory');
  // We monkey-patch console.log used inside runAudit to suppress it during spinner
  const origLog = console.log;
  let fetchMsg = '';
  const patchedLog = (msg: string) => { fetchMsg = msg; spinner.update(String(msg)); };
  (console as any).log = patchedLog;
  let report: Awaited<ReturnType<typeof runAudit>>;
  try {
    report = await runAudit(username);
  } catch (err) {
    (console as any).log = origLog;
    spinner.stop();
    const msg = (err as Error).message ?? String(err);
    const isConn = msg.includes('ECONNREFUSED') || msg.includes('fetch failed');
    console.error(`\n  ${C.red}✖${C.reset}  ${isConn ? 'Could not connect to Supermemory.' : `Error: ${msg.slice(0, 200)}`}`);
    if (isConn) {
      console.error(`\n  ${C.muted}  Make sure your SUPERMEMORY_API_KEY is set and the service is reachable.`);
      console.error(`  ${C.muted}  Check your .env file or run: ${C.cyan}export SUPERMEMORY_API_KEY=your-key${C.reset}\n`);
    }
    process.exit(1);
  }
  (console as any).log = origLog;
  spinner.stop(fetchMsg || 'Analysis complete');

  if (report.topicsJudged === 0) {
    console.log(`\n  ${C.amber}⚠${C.reset}  ${C.ink}No comparable statements found for ${C.accent}${username}${C.reset}.`);
    console.log(`\n  ${C.muted}Did you ingest first? Try:${C.reset}`);
    console.log(`  ${C.cyan}receipts ingest --file data/sample-events.json --user ${username}${C.reset}`);
    console.log(`  ${C.muted}or${C.reset}`);
    console.log(`  ${C.cyan}receipts ingest --github ${username}${C.reset}\n`);
    process.exit(0);
  }

  // Score bar
  const scorePct = Math.round(report.hypocrisyScore * 100);
  const scoreColor = scorePct >= 60 ? C.red : scorePct >= 30 ? C.amber : C.green;
  const scoreBar = progressBar(scorePct, 100, 32);
  console.log(`  ${C.muted}Hypocrisy Score:${C.reset}  ${scoreColor}${C.bold}${scorePct}%${C.reset}  ${scoreBar}`);
  console.log(`  ${C.muted}Topics judged:${C.reset}    ${C.ink}${report.topicsJudged}${C.reset}`);
  console.log(`  ${C.muted}Generated:${C.reset}        ${C.ink}${new Date(report.generatedAt).toLocaleString()}${C.reset}`);

  // Cards
  section('Findings');
  for (const c of report.cards) {
    renderVerdict(c.pair.topic, c.verdict.verdict, c.verdict.engine, c.verdict.quip);
    const earlier = c.pair.earlier;
    const later = c.pair.later;
    console.log(`\n    ${C.muted}Earlier (${earlier.timestamp.slice(0, 10)}):${C.reset}`);
    console.log(`    ${C.dim}"${earlier.content.slice(0, 120)}${earlier.content.length > 120 ? '…' : ''}"${C.reset}`);
    console.log(`    ${C.muted}Later   (${later.timestamp.slice(0, 10)}):${C.reset}`);
    console.log(`    ${C.dim}"${later.content.slice(0, 120)}${later.content.length > 120 ? '…' : ''}"${C.reset}`);
  }

  console.log(`\n  ${C.green}✔${C.reset}  Report saved to ${C.accent}out/audit-${username}.json${C.reset}`);
  console.log(`  ${C.muted}    Open the web UI to view cards + export PNG: ${C.accent}npm run serve${C.reset}\n`);

} else if (cmd === 'prepare-issue') {
  const repo = process.argv[3];
  const issueIdString = process.argv[4];
  const issueId = Number(issueIdString);

  if (!repo || !issueIdString || Number.isNaN(issueId)) {
    console.error(`\n  ${C.red}✖${C.reset}  Missing or invalid arguments.\n`);
    console.error(`  Usage: ${C.cyan}npx tsx src/cli.ts prepare-issue${C.reset} ${C.muted}<owner/repo>${C.reset} ${C.muted}<issue_id>${C.reset}\n`);
    process.exit(1);
  }

  section(`Prepare issue: ${repo}#${issueId}`);
  const spinner = createSpinner('Preparing issue context');
  let prepareResult;
  try {
    prepareResult = await prepareIssue(repo, issueId);
  } catch (err) {
    spinner.stop();
    const message = (err as Error).message;
    if (message.includes('not found')) {
      console.error(`\n  ${C.red}✖${C.reset}  ${C.ink}${message}${C.reset}\n`);
      process.exit(1);
    }
    if (message.includes('GitHub')) {
      console.error(`\n  ${C.red}✖${C.reset}  Failed to fetch GitHub issue: ${C.ink}${message}${C.reset}\n`);
      process.exit(1);
    }
    console.error(`\n  ${C.red}✖${C.reset}  ${C.ink}${message}${C.reset}\n`);
    process.exit(1);
  }
  spinner.stop('Ready for implementation agent');
  console.log(`\n  ${C.green}✔${C.reset} Repository guidelines loaded`);
  console.log(`  ${C.green}✔${C.reset} Repository memory ready`);
  console.log(`  ${C.green}✔${C.reset} GitHub issue fetched`);
  console.log(`  ${C.green}✔${C.reset} Issue analyzed`);
  console.log(`  ${C.green}✔${C.reset} issue_${issueId}.json generated`);
  console.log(`  ${C.green}✔${C.reset} agent_instruct.md generated`);
  if (prepareResult?.storedInSupermemory) {
    console.log(`  ${C.green}✔${C.reset} Stored in Supermemory\n`);
  } else {
    console.log(`  ${C.amber}⚠${C.reset}  Supermemory storage failed; local artifacts generated successfully\n`);
  }

} else if (cmd === 'vibe-check') {
  const issueUrl = process.argv[3];
  const proposalArg = arg('--proposal');

  if (!issueUrl) {
    console.error(`\n  ${C.red}✖${C.reset}  Missing GitHub issue URL.\n`);
    console.error(`  Usage: ${C.cyan}npx tsx src/cli.ts vibe-check${C.reset} ${C.ink}<issue_url>${C.reset} ${C.cyan}--proposal${C.reset} ${C.muted}<path/to/proposal.txt|->${C.reset}\n`);
    console.error(`  Examples:`);
    console.error(`    ${C.muted}# From a file:${C.reset}`);
    console.error(`    ${C.cyan}npx tsx src/cli.ts vibe-check${C.reset} https://github.com/org/repo/issues/42 ${C.cyan}--proposal${C.reset} ./my-proposal.md`);
    console.error(`\n    ${C.muted}# Typed inline (end with Ctrl+D):${C.reset}`);
    console.error(`    ${C.cyan}npx tsx src/cli.ts vibe-check${C.reset} https://github.com/org/repo/issues/42 ${C.cyan}--proposal${C.reset} -`);
    console.error(`\n    ${C.muted}# Piped from echo:${C.reset}`);
    console.error(`    ${C.green}echo${C.reset} ${C.muted}"Add dark mode toggle via a ThemeProvider wrapper"${C.reset} | ${C.cyan}npx tsx src/cli.ts vibe-check${C.reset} <url> ${C.cyan}--proposal${C.reset} -\n`);
    process.exit(1);
  }

  // Validate URL looks like a GitHub issue/PR
  if (!issueUrl.match(/github\.com\/[^/]+\/[^/]+\/(issues|pull)\/\d+/)) {
    console.error(`\n  ${C.red}✖${C.reset}  URL doesn't look like a GitHub issue or PR.\n`);
    console.error(`  Expected: ${C.muted}https://github.com/<owner>/<repo>/issues/<number>${C.reset}`);
    console.error(`  Got:      ${C.ink}${issueUrl}${C.reset}\n`);
    process.exit(1);
  }

  if (!proposalArg) {
    console.error(`\n  ${C.red}✖${C.reset}  Missing ${C.cyan}--proposal${C.reset} argument.\n`);
    console.error(`  ${C.muted}Pass a file path or ${C.cyan}-${C.reset}${C.muted} to read from stdin:${C.reset}`);
    console.error(`    ${C.cyan}--proposal${C.reset} ./my-proposal.md`);
    console.error(`    ${C.cyan}--proposal${C.reset} -  ${C.muted}(then type your proposal and press Ctrl+D)${C.reset}\n`);
    process.exit(1);
  }

  let proposal: string;
  if (proposalArg === '-') {
    if (process.stdin.isTTY) {
      // Interactive mode — show a prompt
      process.stdout.write(`\n  ${C.accent}◈${C.reset}  ${C.ink}Type your proposal below, then press ${C.bold}Ctrl+D${C.reset}${C.ink} when done:${C.reset}\n`);
      process.stdout.write(`  ${C.muted}${'─'.repeat(60)}${C.reset}\n\n`);
    }
    proposal = readFileSync(0, 'utf8').trim();
    if (!proposal || proposal.length < 30) {
      console.error(`\n  ${C.red}✖${C.reset}  Proposal is too short (min 30 chars). Please describe your change.\n`);
      process.exit(1);
    }
  } else {
    try {
      proposal = readFileSync(proposalArg, 'utf8').trim();
    } catch {
      console.error(`\n  ${C.red}✖${C.reset}  Could not read file: ${C.ink}${proposalArg}${C.reset}\n`);
      console.error(`  ${C.muted}Make sure the path is correct and the file exists.${C.reset}\n`);
      process.exit(1);
    }
  }

  section('Vibe Check');
  console.log(`  ${C.muted}Issue:${C.reset}    ${C.ink}${issueUrl}${C.reset}`);
  console.log(`  ${C.muted}Proposal:${C.reset} ${C.ink}${proposal.slice(0, 100).replace(/\n/g, ' ')}${proposal.length > 100 ? '…' : ''}${C.reset}\n`);

  const spinner = createSpinner('Fetching GitHub issue context');
  spinner.update('Searching Supermemory for precedents');
  const verdict = await getVibeCheck(issueUrl, proposal).catch((err) => {
    spinner.stop();
    console.error(`\n  ${C.red}✖${C.reset}  ${(err as Error).message.includes('ECONNREFUSED') ? 'Could not connect to Supermemory (is it running?)' : (err as Error).message.slice(0, 200)}\n`);
    process.exit(1);
  }) as Awaited<ReturnType<typeof getVibeCheck>>;
  spinner.stop('Analysis complete');

  const VIBE_STYLE: Record<string, { color: string; label: string }> = {
    likely_accepted: { color: C.green, label: '● LIKELY MERGED    ' },
    needs_rework: { color: C.amber, label: '● NEEDS REWORK     ' },
    likely_rejected: { color: C.red, label: '● DEAD ON ARRIVAL  ' },
  };
  const vs = VIBE_STYLE[verdict.predicted_verdict] ?? VIBE_STYLE.needs_rework;
  const pct = Math.round(verdict.alignment_score * 100);

  console.log(`\n  ${vs.color}${C.bold} ${vs.label} ${C.reset}  ${C.ink}Approval probability: ${C.bold}${pct}%${C.reset}`);
  console.log(`  ${C.muted}Evidence used: ${verdict.evidence_count} items  Engine: ${verdict.engine}${C.reset}\n`);

  if (verdict.evidence_count < 2) {
    console.log(`  ${C.amber}⚠${C.reset}  ${C.muted}Low confidence — sparse precedent history. Ingest the repo first:${C.reset}`);
    const repoMatch = issueUrl.match(/github\.com\/([^/]+\/[^/]+)\//);
    const repo = repoMatch ? repoMatch[1] : '<owner/repo>';
    console.log(`  ${C.cyan}receipts ingest --github ${repo}${C.reset}\n`);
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

} else {
  showWelcome();
  console.error(`  ${C.red}✖${C.reset}  Unknown command: ${C.ink}${cmd}${C.reset}\n`);
  console.error(`  Run ${C.cyan}receipts --help${C.reset} to see all available commands.\n`);
  process.exit(1);
}
