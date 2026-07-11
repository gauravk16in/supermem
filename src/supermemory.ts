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
  const res = await api<{ memories?: Memory[]; documents?: Memory[] }>(
    '/v3/documents/list',
    { containerTags: [containerTag], limit: 500 },
  );
  return res.memories ?? res.documents ?? [];
}

export async function searchContainer(
  containerTag: string,
  q: string,
  limit: number,
): Promise<Memory[]> {
  const res = await api<{ results?: { memory?: string; content?: string; metadata?: Record<string, string> }[] }>(
    '/v3/search',
    { q, containerTag, limit },
  );
  return (res.results ?? []).map((r) => ({
    content: r.content ?? r.memory ?? '',
    metadata: r.metadata,
  }));
}
