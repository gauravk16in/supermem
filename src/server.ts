// Static server + HTTP shim for the Alignment tab. One oracle, two transports
// (this shim and the MCP server) - no duplicated logic.
// ── Load .env FIRST — tsx never auto-loads it ──────────────────────────────
import { loadEnv } from './env.js';
loadEnv();
// ────────────────────────────────────────────────────────────────────────────
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { getVibeCheck } from './oracle.js';
import { runAudit } from './auditor.js';
import { getAll } from './supermemory.js';

const PORT = Number(process.env.PORT ?? 8787);
const VERSION = '0.1.0';

const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
};

function jsonResp(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(JSON.stringify(body));
}

const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

  // ── CORS preflight ────────────────────────────────────────────────────────
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }

  // ── Health check ──────────────────────────────────────────────────────────
  if (req.method === 'GET' && url.pathname === '/api/health') {
    jsonResp(res, 200, { ok: true, version: VERSION });
    return;
  }

  // ── Serve cached audit JSON ───────────────────────────────────────────────
  if (req.method === 'GET' && url.pathname.startsWith('/api/audit/')) {
    const username = url.pathname.replace('/api/audit/', '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!username) { jsonResp(res, 400, { error: 'Invalid username' }); return; }

    const file = `out/audit-${username}.json`;
    if (existsSync(file)) {
      try {
        const data = await readFile(file, 'utf8');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(data);
        return;
      } catch {
        jsonResp(res, 500, { error: 'Failed to read audit file' });
        return;
      }
    }

    // Not cached — try running a live audit only if Supermemory is reachable.
    // We probe with a real lightweight call rather than checking env vars, because
    // supermemory.ts defaults SUPERMEMORY_API_KEY to 'local' when unset, so an
    // env-var check would always return false for a default local setup.
    let smReachable = false;
    try {
      await Promise.race([
        getAll('__healthcheck__'),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 2000)),
      ]);
      smReachable = true;
    } catch {
      smReachable = false;
    }

    if (!smReachable) {
      jsonResp(res, 404, {
        error: `No audit found for "${username}"`,
        hint: `Run the CLI first: hypocrisy ingest --file data/sample-events.json --user ${username}`,
        cli_command: `hypocrisy ingest --file data/sample-events.json --user ${username} && hypocrisy audit ${username}`,
      });
      return;
    }

    try {
      const origLog = console.log;
      (console as any).log = () => {};
      const report = await runAudit(username);
      (console as any).log = origLog;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(report));
    } catch (e) {
      jsonResp(res, 500, { error: (e as Error).message });
    }
    return;
  }

  // ── Vibe check ────────────────────────────────────────────────────────────
  if (req.method === 'POST' && url.pathname === '/api/vibe-check') {
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      const { issue_url, proposed_solution } = JSON.parse(body);
      if (
        typeof issue_url !== 'string' ||
        typeof proposed_solution !== 'string' ||
        proposed_solution.length < 30
      ) {
        jsonResp(res, 400, { error: 'issue_url and proposed_solution (min 30 chars) required' });
        return;
      }
      const verdict = await getVibeCheck(issue_url, proposed_solution);
      jsonResp(res, 200, verdict);
    } catch (e) {
      jsonResp(res, 500, { error: (e as Error).message });
    }
    return;
  }

  // ── Static files: web/ for the UI, out/ for audit reports ────────────────
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  const isOut = path.startsWith('/out/');
  const root  = isOut ? '.' : 'web';
  const file  = normalize(join(root, path)).replace(/^\.\.(\/|$)/, '');
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404).end('not found');
  }
});

server.listen(PORT, () => {
  const green  = '\x1b[38;2;61;220;132m';
  const accent = '\x1b[38;2;124;108;255m';
  const reset  = '\x1b[0m';
  console.log(`\n  ${accent}\u2736${reset}  Hypocrisy Auditor UI: ${green}http://localhost:${PORT}${reset}\n`);
});
