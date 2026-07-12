// Static server + HTTP shim for the Alignment tab. One oracle, two transports
// (this shim and the MCP server) - no duplicated logic.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { getVibeCheck, BadRequestError } from './oracle.js';

const PORT = Number(process.env.PORT ?? 8787);
const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

  if (req.method === 'POST' && url.pathname === '/api/vibe-check') {
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      const { issue_url, proposed_solution } = JSON.parse(body);
      if (typeof issue_url !== 'string' || typeof proposed_solution !== 'string' || proposed_solution.length < 30) {
        res.writeHead(400).end(JSON.stringify({ error: 'issue_url and proposed_solution (min 30 chars) required' }));
        return;
      }
      const verdict = await getVibeCheck(issue_url, proposed_solution);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(verdict));
    } catch (e: any) {
      const isRateLimit = typeof e?.message === 'string' && e.message.includes('Rate Limit');
      const code = e instanceof BadRequestError ? 400 : (isRateLimit ? 429 : 500);
      res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: e?.message ?? 'Unknown error' }));
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/audit') {
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      const { username } = JSON.parse(body);
      if (typeof username !== 'string' || !username) {
        res.writeHead(400).end(JSON.stringify({ error: 'username required' }));
        return;
      }
      const { fromGitHubUser } = await import('./normalizer.js');
      const { ingestEvents } = await import('./ingester.js');
      const { runAudit } = await import('./auditor.js');
      
      const events = await fromGitHubUser(username);
      await ingestEvents(events);
      await runAudit(username);
      
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ success: true }));
    } catch (e) {
      res.writeHead(500).end(JSON.stringify({ error: (e as Error).message }));
    }
    return;
  }

  // Static: web/ for the UI, out/ for audit reports.
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  const root = path.startsWith('/out/') ? '.' : 'web';
  const file = normalize(join(root, path.startsWith('/out/') ? path : path)).replace(/^\.\.(\/|$)/, '');
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404).end('not found');
  }
});

server.listen(PORT, () => console.log(`Hypocrisy Auditor UI: http://localhost:${PORT}`));
