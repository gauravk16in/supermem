// Thin client for Supermemory Local. It is the ONLY stateful component.
// We rely on it for storage, embeddings, graph edges and semantic search.
const BASE = process.env.SUPERMEMORY_URL ?? 'http://localhost:6767';
const KEY = process.env.SUPERMEMORY_API_KEY ?? 'local';

async function api<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${KEY}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`Supermemory ${path} -> ${res.status}: ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}

export interface Memory {
  id?: string;
  customId?: string;
  content: string;
  metadata?: Record<string, string>;
  createdAt?: string;
}

// --- Container tags ----------------------------------------------------------
// ALL container tags must be built through these helpers, on both the write
// side (ingest) and the read side (audit getAll, oracle search). Any drift in
// the tag string (case, '/' vs '-') makes search return 0 results silently and
// every vibe-check degrades to a heuristic fallback.
function sanitizeTag(raw: string): string {
  return raw.toLowerCase().replace(/\//g, '-').replace(/[^a-z0-9._-]/g, '-');
}

export function userTag(author: string): string {
  return `user:${sanitizeTag(author)}`;
}

export function repoTag(repo: string): string {
  return `repo:${sanitizeTag(repo)}`;
}

export async function addMemory(
  containerTag: string,
  content: string,
  metadata: Record<string, string>,
  customId: string,
): Promise<void> {
  // The /v3/documents endpoint rejects requests that include both tag shapes.
  // Use the singular form for writes and keep the read-side compatibility layer
  // below for list/search calls.
  await api('/v3/documents', {
    content,
    containerTag,
    customId,
    metadata,
  });
}

export async function getAll(containerTag: string): Promise<Memory[]> {
  // Supermemory Local list endpoint returns documents with `title` (truncated)
  // and no `content` field. Full content lives in chunks[0].content (search result shape).
  // We accept all known field shapes so memories are never silently dropped.
  const res = await api<Record<string, unknown>>('/v3/documents/list', {
    containerTags: [containerTag],
    limit: 500,
  });
  const rows = (res.memories ?? res.documents ?? res.results ?? []) as Record<string, unknown>[];
  return rows
    .map((r) => {
      // chunks array (search shape) has the full untruncated text
      const chunks = r.chunks as { content?: string }[] | undefined;
      const chunkText = chunks?.[0]?.content ?? '';
      return {
        id: r.id as string | undefined,
        customId: r.customId as string | undefined,
        // Prefer chunk content (full) > content > summary > memory > title (truncated)
        content: (chunkText || (r.content ?? r.summary ?? r.memory ?? r.title ?? '')) as string,
        metadata: (r.metadata ?? {}) as Record<string, string>,
        createdAt: (r.createdAt ?? r.created_at) as string | undefined,
      };
    })
    .filter((m) => m.content);
}

export async function searchContainer(
  containerTag: string,
  q: string,
  limit: number,
): Promise<Memory[]> {
  // NOTE: the search endpoint uses `containerTags` (array), NOT `containerTag` (string).
  // Using the singular form returns 0 results silently — this was the root cause of
  // all vibe-checks falling back to heuristics even with ingested data.
  type SearchResult = {
    chunks?: { content?: string; isRelevant?: boolean }[];
    title?: string;
    memory?: string;
    content?: string;
    metadata?: Record<string, string>;
  };
  const res = await api<{ results?: SearchResult[] }>(
    '/v3/search',
    { q, containerTags: [containerTag], limit },
  );
  return (res.results ?? []).map((r) => {
    // Extract full text from the first relevant chunk, falling back to title/content
    const chunk = r.chunks?.find((c) => c.isRelevant) ?? r.chunks?.[0];
    const content = chunk?.content ?? r.content ?? r.memory ?? r.title ?? '';
    return { content, metadata: r.metadata };
  });
}

