import type {
  GroupedProduct,
  MainCategoryNode,
  Product,
} from '../types/store';

export const ALL_SHARD_IDS: readonly string[] = Array.from(
  { length: 20 },
  (_, i) => String(i).padStart(2, '0')
);

export interface CatalogMetaResponse {
  ok: true;
  version: number;
  shardVersions: Record<string, number>;
  publicShardVersions: Record<string, number>;
  publicShardCounts: Record<string, number>;
  activeArticles: number;
  activeSkus: number;
  totalArticles: number;
  totalSkus: number;
  flaggedCount: number;
  imageReviewCount: number;
  missingImagesCount: number;
  uncertainImagesCount: number;
  universalImagesCount: number;
  verifiedImagesCount: number;
  nextId?: number;
  categories: MainCategoryNode[];
}

interface CachedShardEntry<T> {
  shardId: string;
  version: number;
  payload: T;
}

const IDB_NAME = 'vivaprom_r2_shards_v1';
const IDB_VERSION = 1;
const STORE_PUBLIC = 'public_shards';
const STORE_ADMIN = 'admin_shards';

const memPublicCache = new Map<string, CachedShardEntry<GroupedProduct[]>>();
const memAdminCache = new Map<string, CachedShardEntry<Product[]>>();

let idbOpenPromise: Promise<IDBDatabase | null> | null = null;

function openShardDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (idbOpenPromise) return idbOpenPromise;

  idbOpenPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PUBLIC)) {
          db.createObjectStore(STORE_PUBLIC, { keyPath: 'shardId' });
        }
        if (!db.objectStoreNames.contains(STORE_ADMIN)) {
          db.createObjectStore(STORE_ADMIN, { keyPath: 'shardId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return idbOpenPromise;
}

async function idbGet<T>(
  storeName: string,
  shardId: string
): Promise<CachedShardEntry<T> | null> {
  const db = await openShardDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(shardId);
      req.onsuccess = () =>
        resolve((req.result as CachedShardEntry<T> | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut<T>(
  storeName: string,
  entry: CachedShardEntry<T>
): Promise<void> {
  const db = await openShardDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function fetchPublicCatalogMeta(): Promise<CatalogMetaResponse> {
  const res = await fetch('/api/catalog/meta', { cache: 'no-store' });
  const data = (await res.json().catch(() => null)) as
    | (CatalogMetaResponse & { error?: string })
    | null;
  if (!res.ok || !data?.ok) {
    throw new Error(
      data?.error || `Грешка при вчитување на каталогот (${res.status}).`
    );
  }
  return data;
}

export async function loadPublicCatalogShards(): Promise<{
  meta: CatalogMetaResponse;
  groups: GroupedProduct[];
}> {
  const meta = await fetchPublicCatalogMeta();

  const perShard = await Promise.all(
    ALL_SHARD_IDS.map(async (shardId): Promise<GroupedProduct[]> => {
      const expectedVersion = Number(meta.publicShardVersions?.[shardId] ?? 0);
      const activeCount = Number(meta.publicShardCounts?.[shardId] ?? -1);

      // Skip downloading shards with 0 active storefront items
      if (activeCount === 0) {
        const emptyEntry: CachedShardEntry<GroupedProduct[]> = {
          shardId,
          version: expectedVersion,
          payload: [],
        };
        memPublicCache.set(shardId, emptyEntry);
        return [];
      }

      // 1. Check in-memory cache
      const memHit = memPublicCache.get(shardId);
      if (memHit && memHit.version === expectedVersion) {
        return memHit.payload;
      }

      // 2. Check browser IndexedDB cache
      const idbHit = await idbGet<GroupedProduct[]>(STORE_PUBLIC, shardId);
      if (idbHit && idbHit.version === expectedVersion) {
        memPublicCache.set(shardId, idbHit);
        return idbHit.payload;
      }

      // 3. Download ONLY this missing/updated shard with immutable ?v= cache-buster
      const qs = expectedVersion > 0 ? `?v=${expectedVersion}` : '';
      const res = await fetch(`/api/catalog/shard/${shardId}${qs}`, {
        cache: expectedVersion > 0 ? 'force-cache' : 'no-store',
      });
      if (!res.ok) {
        throw new Error(`Грешка при вчитување на шард ${shardId} (${res.status}).`);
      }
      const groups = (await res.json()) as GroupedProduct[];
      const entry: CachedShardEntry<GroupedProduct[]> = {
        shardId,
        version: expectedVersion,
        payload: Array.isArray(groups) ? groups : [],
      };
      memPublicCache.set(shardId, entry);
      void idbPut(STORE_PUBLIC, entry);
      return entry.payload;
    })
  );

  const groups: GroupedProduct[] = [];
  for (const list of perShard) {
    for (let i = 0; i < list.length; i++) {
      groups.push(list[i]);
    }
  }
  return { meta, groups };
}

export async function loadAdminCatalogShards(
  token: string,
  onUnauthorized?: (msg: string) => never
): Promise<{
  meta: CatalogMetaResponse;
  rows: Product[];
}> {
  const metaRes = await fetch('/api/admin/catalog/meta', {
    cache: 'no-store',
    headers: { Authorization: `Bearer ${token}` },
  });
  const metaData = (await metaRes.json().catch(() => null)) as
    | (CatalogMetaResponse & { error?: string })
    | null;

  if (metaRes.status === 401 && onUnauthorized) {
    onUnauthorized(metaData?.error || 'Вашата сесија истече.');
  }
  if (!metaRes.ok || !metaData?.ok) {
    throw new Error(
      metaData?.error || `Грешка при вчитување на админ каталогот (${metaRes.status}).`
    );
  }

  const perShard = await Promise.all(
    ALL_SHARD_IDS.map(async (shardId): Promise<Product[]> => {
      const expectedVersion = Number(metaData.shardVersions?.[shardId] ?? 0);

      const memHit = memAdminCache.get(shardId);
      if (memHit && memHit.version === expectedVersion) {
        return memHit.payload;
      }

      const idbHit = await idbGet<Product[]>(STORE_ADMIN, shardId);
      if (idbHit && idbHit.version === expectedVersion) {
        memAdminCache.set(shardId, idbHit);
        return idbHit.payload;
      }

      const qs = expectedVersion > 0 ? `?v=${expectedVersion}` : '';
      const res = await fetch(`/api/admin/catalog/shard/${shardId}${qs}`, {
        cache: expectedVersion > 0 ? 'force-cache' : 'no-store',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401 && onUnauthorized) {
        onUnauthorized('Вашата сесија истече.');
      }
      if (!res.ok) {
        throw new Error(
          `Грешка при вчитување на админ шард ${shardId} (${res.status}).`
        );
      }

      const rawRows = (await res.json()) as Product[];
      const normalized = (Array.isArray(rawRows) ? rawRows : []).map((r) => {
        const iv = Number(r.img_v) || 0;
        return iv > 0 && !r.custom_image_at
          ? { ...r, img_v: iv, custom_image_at: String(iv) }
          : r;
      });

      const entry: CachedShardEntry<Product[]> = {
        shardId,
        version: expectedVersion,
        payload: normalized,
      };
      memAdminCache.set(shardId, entry);
      void idbPut(STORE_ADMIN, entry);
      return normalized;
    })
  );

  const rows: Product[] = [];
  for (const list of perShard) {
    for (let i = 0; i < list.length; i++) {
      rows.push(list[i]);
    }
  }
  return { meta: metaData, rows };
}

export function clearMemoryShardCaches(): void {
  memPublicCache.clear();
  memAdminCache.clear();
}
