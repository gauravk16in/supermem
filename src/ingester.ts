import { addMemory, safeTag } from './supermemory.js';
import { customId } from './normalizer.js';
import type { Event, RejectionRecord } from './types.js';

export async function ingestEvents(events: Event[], tag?: string): Promise<number> {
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
    process.stderr.write(`\r  memories stored: ${n}${skipped ? `, skipped: ${skipped}` : ''}`);
  }
  process.stderr.write('\n');
  return n;
}

export async function ingestRejections(repo: string, rejections: RejectionRecord[]): Promise<number> {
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
    process.stderr.write(`\r  rejection records stored: ${n}${skipped ? `, skipped: ${skipped}` : ''}`);
  }
  process.stderr.write('\n');
  return n;
}
