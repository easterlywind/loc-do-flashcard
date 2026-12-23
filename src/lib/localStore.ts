import { SortItem } from '../types';
import { defaultItems } from '../data/defaultItems';

const DB_NAME = 'locdo_db_v1';
const STORE_NAME = 'boards';
const FALLBACK_KEY_PREFIX = 'locdo_items_v1_';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadLocalItems(boardId: string): Promise<SortItem[]> {
  try {
    const db = await openDb();
    const items = await new Promise<SortItem[] | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(boardId);
      req.onsuccess = () => resolve(req.result as SortItem[] | undefined);
      req.onerror = () => reject(req.error);
    });
    if (Array.isArray(items)) return items;
  } catch {
    // Fallback to localStorage below
  }

  try {
    const saved = localStorage.getItem(FALLBACK_KEY_PREFIX + boardId);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage errors
  }

  return defaultItems.map((item) => ({
    ...item,
    comments: item.comments ? [...item.comments] : [],
  }));
}

export async function saveLocalItems(boardId: string, items: SortItem[]): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(items, boardId);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
    return;
  } catch {
    // Fallback to localStorage
  }

  try {
    localStorage.setItem(FALLBACK_KEY_PREFIX + boardId, JSON.stringify(items));
  } catch {
    // Ignore quota errors
  }
}
