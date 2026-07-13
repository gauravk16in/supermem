// Unit test for topic grouping — uses node:test (no extra dependencies).
// Run: npx tsx --test src/topics.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { Event } from './types.js';
import { groupTopics, pickPairs } from './topics.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

test('sample-events.json produces exactly 5 judged pairs', () => {
  const samplePath = join(__dirname, '..', 'data', 'sample-events.json');
  const events = JSON.parse(readFileSync(samplePath, 'utf8')) as Event[];

  const topics = groupTopics(events);
  const pairs = pickPairs(topics);

  // The 5 expected contradictory arcs:
  //  1. ORM / raw SQL
  //  2. TypeScript vs JavaScript
  //  3. Microservices vs monolith
  //  4. New dependencies policy
  //  5. Unit tests for UI
  assert.equal(
    pairs.length,
    5,
    `Expected 5 pairs but got ${pairs.length}. Topics found: ${topics.map((t) => `"${t.label}" (${t.statements.length} stmts)`).join(', ')}`,
  );
});

test('each pair has earlier timestamp before later timestamp', () => {
  const samplePath = join(__dirname, '..', 'data', 'sample-events.json');
  const events = JSON.parse(readFileSync(samplePath, 'utf8')) as Event[];

  const topics = groupTopics(events);
  const pairs = pickPairs(topics);

  for (const p of pairs) {
    assert.ok(
      p.earlier.timestamp <= p.later.timestamp,
      `Pair "${p.topic}": earlier timestamp ${p.earlier.timestamp} is not <= later ${p.later.timestamp}`,
    );
  }
});

test('all expected topic arcs are represented (stemmed forms)', () => {
  const samplePath = join(__dirname, '..', 'data', 'sample-events.json');
  const events = JSON.parse(readFileSync(samplePath, 'utf8')) as Event[];

  const topics = groupTopics(events);
  const labels = topics.map((t) => t.label.toLowerCase()).join(' ');

  // Keywords may be stemmed (e.g. "orms"→"orm", "tests"→"test",
  // "microservices"→"microservice"). Check for prefix substrings that survive stemming.
  const expectedSubstrings = ['orm', 'typescript', 'microservice', 'depend', 'test'];
  for (const substr of expectedSubstrings) {
    assert.ok(
      labels.includes(substr),
      `Expected to find "${substr}" (stemmed) in topic labels: [${topics.map((t) => t.label).join(', ')}]`,
    );
  }
});
