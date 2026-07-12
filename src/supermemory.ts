// Thin client for Supermemory Local. It is the ONLY stateful component.
// We rely on it for storage, embeddings, graph edges and semantic search.
const BASE = process.env.SUPERMEMORY_URL ?? 'http://localhost:6767';
const KEY = process.env.SUPERMEMORY_API_KEY ?? 'local';

// Single canonical container tag. EVERY writer and reader must use this.
// Sanitized because container tags may not survive slashes or mixed case,
// and any write/read asymmetry silently yields zero evidence.
export function safeTag(prefix: 'user' | 'repo', id: string): string {
  return `${prefix}_${id.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
}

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

export async function addMemory(
  containerTag: string,
  content: string,
  metadata: Record<string, string>,
  customId: string,
): Promise<void> {
  await api('/v3/documents', { content, containerTag, customId, metadata });
}

export async function getAll(containerTag: string): Promise<Memory[]> {
  // Supermemory Local versions differ in list response shape; accept all
  // known keys and field names so memories are never silently dropped.
  const res = await api<Record<string, unknown>>('/v3/documents/list', {
    containerTags: [containerTag],
    limit: 500,
  });
  const rows = (res.memories ?? res.documents ?? res.results ?? []) as Record<string, unknown>[];
  return rows
    .map((r) => ({
      id: r.id as string | undefined,
      customId: r.customId as string | undefined,
      content: (r.content ?? r.summary ?? r.memory ?? r.title ?? '') as string,
      metadata: (r.metadata ?? {}) as Record<string, string>,
      createdAt: (r.createdAt ?? r.created_at) as string | undefined,
    }))
    .filter((m) => m.content);
}

export async function searchContainer(
  containerTag: string,
  q: string,
  limit: number,
): Promise<Memory[]> {
  const res = await api<{ results?: { memory?: string; content?: string; chunks?: { content?: string }[]; metadata?: Record<string, string> }[] }>(
    '/v3/search',
    { q, containerTags: [containerTag], limit },
  );
  return (res.results ?? []).map((r) => ({
    content: r.content ?? r.memory ?? r.chunks?.[0]?.content ?? '',
    metadata: r.metadata,
  }));
}
