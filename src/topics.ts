import type { Event, Pair, Topic } from './types.js';

const STOPWORDS = new Set(
  ('a an the i we you they he she it is are was were be been being do does did will would should could can cannot not never always my our your their of in on at to for with without and or but if then than so this that these those about into over under again more most some such no nor only own same too very just don won use using used'
  ).split(' '),
);

export function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOPWORDS.has(w)),
  );
}

function overlap(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n;
}

// Union-find over statements. Same topic iff keyword overlap >= 2.
// (Optional semantic assist via Supermemory search is wired in auditor.ts.)
export function groupTopics(events: Event[]): Topic[] {
  const kw = events.map((e) => keywords(e.content));
  const parent = events.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (i: number, j: number) => { parent[find(i)] = find(j); };

  for (let i = 0; i < events.length; i++)
    for (let j = i + 1; j < events.length; j++)
      if (overlap(kw[i], kw[j]) >= 2) union(i, j);

  const clusters = new Map<number, number[]>();
  events.forEach((_, i) => {
    const r = find(i);
    clusters.set(r, [...(clusters.get(r) ?? []), i]);
  });

  return [...clusters.values()].map((idx) => {
    const statements = idx
      .map((i) => events[i])
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    // Label = 2 most frequent keywords across the cluster.
    const freq = new Map<string, number>();
    idx.forEach((i) => kw[i].forEach((w) => freq.set(w, (freq.get(w) ?? 0) + 1)));
    const label = [...freq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([w]) => w)
      .join(', ');
    return { label: label || 'misc', statements };
  });
}

// One judged pair per topic: earliest vs latest. Middle statements are a
// timeline for the card, never judged (avoids O(n^2) LLM calls).
export function pickPairs(topics: Topic[]): Pair[] {
  return topics
    .filter((t) => t.statements.length >= 2)
    .map((t) => ({
      topic: t.label,
      earlier: t.statements[0],
      later: t.statements[t.statements.length - 1],
      timeline: t.statements.slice(1, -1),
    }));
}
