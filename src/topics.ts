import type { Event, Pair, Topic } from './types.js';

const STOPWORDS = new Set(
  // Standard English stopwords + generic content words that lack topic specificity.
  // The extended set prevents common verbs/adjectives from bridging unrelated
  // topic clusters during IDF-weighted grouping (e.g., "write", "code", "take"
  // appear across many different technical discussions without defining a topic).
  ('a an the i we you they he she it is are was were be been being do does did will would should could can cannot not never always my our your their of in on at to for with without and or but if then than so this that these those about into over under again more most some such no nor only own same too very just don won use using used ' +
   'new add got raw get put write wrote code them refuse worst take now fast type keep still best plain today another big single small refactor change local layer feature'
  ).split(/\s+/).filter(Boolean),
);

// Lightweight stemmer: strip common English suffixes so "orms"/"orm",
// "tests"/"test", "dependencies"/"dependency" map to the same token.
// Guard at length <= 3 to avoid over-stemming short tokens.
function stem(w: string): string {
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 5) return w.slice(0, -3) + 'y';
  if (w.endsWith('ing') && w.length > 6) return w.slice(0, -3);
  if (w.endsWith('tion') && w.length > 6) return w.slice(0, -4);
  if (w.endsWith('ed') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('s') && w.length > 3) return w.slice(0, -1);
  return w;
}

export function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
      .map(stem)
      .filter((w) => !STOPWORDS.has(w)),  // filter AFTER stemming so "adds"→"add" is also excluded
  );
}

function overlap(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n;
}

// IDF-lite scoring: idf(w) = log(N / df(w))
// where df(w) = number of events containing stemmed keyword w.
// Rare domain terms receive high weight; ubiquitous words receive low weight.
function buildIdf(kwSets: Set<string>[], n: number): Map<string, number> {
  const df = new Map<string, number>();
  for (const kws of kwSets) {
    for (const w of kws) df.set(w, (df.get(w) ?? 0) + 1);
  }
  const idf = new Map<string, number>();
  for (const [w, freq] of df) idf.set(w, Math.log(n / freq));
  return idf;
}

// IDF-weighted sum over shared keywords: each shared term w contributes idf(w).
function weightedOverlap(a: Set<string>, b: Set<string>, idf: Map<string, number>): number {
  let score = 0;
  for (const w of a) {
    if (b.has(w)) score += idf.get(w) ?? 0;
  }
  return score;
}

// True iff a and b share at least one keyword with:
//   - stemmed length >= MIN_SPECIFIC_LEN (filters out short generic words), AND
//   - idf >= MIN_SPECIFIC_IDF (word appears in ≤ N/e ≈ 26% of events; filters omnipresent terms).
// This path catches rare domain terms even when the overall weighted score is below
// the sum threshold — e.g. a single shared "dependency" or "test".
const MIN_SPECIFIC_LEN = 4;   // length of stemmed "test", "mime", "dependency", etc.
const MIN_SPECIFIC_IDF = 1.5; // ≈ log(N/4): must appear in ≤ 4 of 18 events

function hasSpecificSharedKeyword(a: Set<string>, b: Set<string>, idf: Map<string, number>): boolean {
  for (const w of a) {
    if (w.length >= MIN_SPECIFIC_LEN && (idf.get(w) ?? 0) >= MIN_SPECIFIC_IDF && b.has(w)) return true;
  }
  return false;
}

// Union-find over statements. Same topic iff EITHER:
//   (a) IDF-weighted sum of shared keywords >= WEIGHTED_SUM_THRESHOLD — catches
//       pairs that share multiple moderately-rare terms (e.g. "raw"+"sql"+"orm"),
//       OR
//   (b) overlap >= 1 with a shared keyword that is both long (>= MIN_SPECIFIC_LEN)
//       and rare (idf >= MIN_SPECIFIC_IDF) — catches single-word domain arcs like
//       "microservices", "dependency", "test" that the old overlap >= 2 rule missed.
//
// Union-find transitivity means A→B and B→C automatically yields A↔B↔C,
// so the dependency arc (3→8 via "dependency", 8→13 via "mime"+"sniff") clusters
// correctly even though events 3 and 13 share no direct keyword.
//
// Design choice (option 1 over --strict flag): an inline scoring gate is less
// invasive than a new CLI flag and leaves all call-sites unchanged.
//
// (Optional semantic assist via Supermemory search is wired in auditor.ts.)
const WEIGHTED_SUM_THRESHOLD = 2.0;

export function groupTopics(events: Event[]): Topic[] {
  const kw = events.map((e) => keywords(e.content));
  const idf = buildIdf(kw, events.length);

  const parent = events.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (i: number, j: number) => { parent[find(i)] = find(j); };

  for (let i = 0; i < events.length; i++)
    for (let j = i + 1; j < events.length; j++) {
      if (
        weightedOverlap(kw[i], kw[j], idf) >= WEIGHTED_SUM_THRESHOLD ||
        hasSpecificSharedKeyword(kw[i], kw[j], idf)
      ) {
        union(i, j);
      }
    }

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
