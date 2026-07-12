/**
 * Load .env file into process.env at startup.
 * tsx/node do NOT auto-load .env — this must be called before any other import
 * reads process.env (so call it at the very top of cli.ts and server.ts).
 *
 * Rules:
 *  - Existing env vars are never overridden (so shell exports win).
 *  - Inline comments (#…) are stripped.
 *  - Quoted values have their outer quotes removed.
 *  - Blank lines and comment-only lines are skipped.
 */
import { readFileSync, existsSync } from 'node:fs';

export function loadEnv(path = '.env'): void {
  if (!existsSync(path)) return;
  const lines = readFileSync(path, 'utf8').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val  = line.slice(eq + 1).trim();
    // strip inline comments (only outside quotes)
    const commentIdx = val.search(/ +#/);
    if (commentIdx >= 0 && !val.startsWith('"') && !val.startsWith("'")) {
      val = val.slice(0, commentIdx).trim();
    }
    // strip surrounding quotes
    if ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}
