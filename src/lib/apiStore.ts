import { SortItem } from '../types';

export async function detectServerApi(): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1800);
    const res = await fetch('/api/health', {
      signal: controller.signal,
      cache: 'no-store',
    });
    window.clearTimeout(timer);
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return false;
    const data = (await res.json()) as { ok?: boolean };
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

export async function fetchBoardItems(boardId: string): Promise<SortItem[]> {
  const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}/items`, {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Không tải được danh sách đồ');
  const data = (await res.json()) as { items: SortItem[] };
  return data.items;
}

export function subscribeBoardEvents(
  boardId: string,
  onItems: (items: SortItem[]) => void
): () => void {
  const es = new EventSource(`/api/boards/${encodeURIComponent(boardId)}/events`);
  es.onmessage = (ev) => {
    try {
      const payload = JSON.parse(ev.data) as { type?: string; items?: SortItem[] };
      if (payload.type === 'items' && Array.isArray(payload.items)) {
        onItems(payload.items);
      }
    } catch {
      // Ignore malformed events
    }
  };
  return () => es.close();
}

export async function apiAddItems(boardId: string, items: SortItem[]): Promise<SortItem[]> {
  const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) throw new Error('Không tải ảnh lên được');
  const data = (await res.json()) as { items: SortItem[] };
  return data.items;
}

export async function apiPatchItem(
  boardId: string,
  itemId: string,
  patch: Partial<SortItem>
): Promise<SortItem[]> {
  const res = await fetch(
    `/api/boards/${encodeURIComponent(boardId)}/items/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }
  );
  if (!res.ok) throw new Error('Không cập nhật được món đồ');
  const data = (await res.json()) as { items: SortItem[] };
  return data.items;
}

export async function apiDeleteItem(boardId: string, itemId: string): Promise<SortItem[]> {
  const res = await fetch(
    `/api/boards/${encodeURIComponent(boardId)}/items/${encodeURIComponent(itemId)}`,
    { method: 'DELETE' }
  );
  if (!res.ok) throw new Error('Không xóa được món đồ');
  const data = (await res.json()) as { items: SortItem[] };
  return data.items;
}

export async function apiResetBoard(boardId: string): Promise<SortItem[]> {
  const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}/reset`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Không đặt lại được bảng');
  const data = (await res.json()) as { items: SortItem[] };
  return data.items;
}

export async function apiImportBoard(boardId: string, items: SortItem[]): Promise<SortItem[]> {
  const res = await fetch(`/api/boards/${encodeURIComponent(boardId)}/import`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  if (!res.ok) throw new Error('Không nhập được tệp JSON');
  const data = (await res.json()) as { items: SortItem[] };
  return data.items;
}
