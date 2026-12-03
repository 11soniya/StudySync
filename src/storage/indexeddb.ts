import type { ActivityRecord, DailyDigestRecord, QueueItem } from '../shared/types';

const DB_NAME = 'studysync_db';
const DB_VERSION = 1;

export const STORES = {
  ACTIVITIES: 'activities',
  PROCESSED_SUBMISSIONS: 'processed_submissions',
  PENDING_QUEUE: 'pending_queue',
  DIGESTS: 'digests'
} as const;

export interface ProcessedSubmissionRecord {
  submissionKey: string;
  submissionId?: string;
  problemSlug: string;
  contentHash: string;
  activityId: string;
  processedAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

// In-memory fallback used only in environments without IndexedDB (e.g. non-IDB unit test runners)
const memoryFallback = {
  activities: new Map<string, ActivityRecord>(),
  processed_submissions: new Map<string, ProcessedSubmissionRecord>(),
  pending_queue: new Map<string, QueueItem>(),
  digests: new Map<string, DailyDigestRecord>()
};

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

export function resetMemoryFallbackForTests(): void {
  memoryFallback.activities.clear();
  memoryFallback.processed_submissions.clear();
  memoryFallback.pending_queue.clear();
  memoryFallback.digests.clear();
  dbPromise = null;
}

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORES.ACTIVITIES)) {
        const store = db.createObjectStore(STORES.ACTIVITIES, { keyPath: 'id' });
        store.createIndex('platform', 'platform', { unique: false });
        store.createIndex('status', 'status', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('submissionId', 'submissionId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.PROCESSED_SUBMISSIONS)) {
        db.createObjectStore(STORES.PROCESSED_SUBMISSIONS, { keyPath: 'submissionKey' });
      }

      if (!db.objectStoreNames.contains(STORES.PENDING_QUEUE)) {
        const queueStore = db.createObjectStore(STORES.PENDING_QUEUE, { keyPath: 'id' });
        queueStore.createIndex('status', 'status', { unique: false });
        queueStore.createIndex('nextRetryAt', 'nextRetryAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORES.DIGESTS)) {
        db.createObjectStore(STORES.DIGESTS, { keyPath: 'dateKey' });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error('Failed to open StudySync IndexedDB'));
    };
  });

  return dbPromise;
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = fn(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// --- Activities ---

export async function putActivity(activity: ActivityRecord): Promise<void> {
  if (!hasIndexedDB()) {
    memoryFallback.activities.set(activity.id, activity);
    return;
  }
  await withStore(STORES.ACTIVITIES, 'readwrite', (store) => store.put(activity));
}

export async function getActivity(id: string): Promise<ActivityRecord | undefined> {
  if (!hasIndexedDB()) {
    return memoryFallback.activities.get(id);
  }
  return withStore(STORES.ACTIVITIES, 'readonly', (store) => store.get(id));
}

export async function getAllActivities(): Promise<ActivityRecord[]> {
  const items = !hasIndexedDB()
    ? Array.from(memoryFallback.activities.values())
    : await withStore<ActivityRecord[]>(STORES.ACTIVITIES, 'readonly', (store) => store.getAll());

  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function clearAllActivities(): Promise<void> {
  if (!hasIndexedDB()) {
    memoryFallback.activities.clear();
    memoryFallback.processed_submissions.clear();
    memoryFallback.pending_queue.clear();
    memoryFallback.digests.clear();
    return;
  }
  const db = await openDatabase();
  const names = [
    STORES.ACTIVITIES,
    STORES.PROCESSED_SUBMISSIONS,
    STORES.PENDING_QUEUE,
    STORES.DIGESTS
  ];
  await Promise.all(
    names.map(
      (name) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(name, 'readwrite');
          const req = tx.objectStore(name).clear();
          req.onsuccess = () => resolve();
          req.onerror = () => reject(req.error);
        })
    )
  );
}

// --- Processed Submissions (Deduplication) ---

export async function getProcessedSubmission(
  submissionKey: string
): Promise<ProcessedSubmissionRecord | undefined> {
  if (!hasIndexedDB()) {
    return memoryFallback.processed_submissions.get(submissionKey);
  }
  return withStore(STORES.PROCESSED_SUBMISSIONS, 'readonly', (store) => store.get(submissionKey));
}

export async function putProcessedSubmission(record: ProcessedSubmissionRecord): Promise<void> {
  if (!hasIndexedDB()) {
    memoryFallback.processed_submissions.set(record.submissionKey, record);
    return;
  }
  await withStore(STORES.PROCESSED_SUBMISSIONS, 'readwrite', (store) => store.put(record));
}

export async function getAllProcessedSubmissions(): Promise<ProcessedSubmissionRecord[]> {
  if (!hasIndexedDB()) {
    return Array.from(memoryFallback.processed_submissions.values());
  }
  return withStore(STORES.PROCESSED_SUBMISSIONS, 'readonly', (store) => store.getAll());
}

// --- Pending Upload Queue ---

export async function putQueueItem(item: QueueItem): Promise<void> {
  if (!hasIndexedDB()) {
    memoryFallback.pending_queue.set(item.id, item);
    return;
  }
  await withStore(STORES.PENDING_QUEUE, 'readwrite', (store) => store.put(item));
}

export async function getQueueItem(id: string): Promise<QueueItem | undefined> {
  if (!hasIndexedDB()) {
    return memoryFallback.pending_queue.get(id);
  }
  return withStore(STORES.PENDING_QUEUE, 'readonly', (store) => store.get(id));
}

export async function deleteQueueItem(id: string): Promise<void> {
  if (!hasIndexedDB()) {
    memoryFallback.pending_queue.delete(id);
    return;
  }
  await withStore(STORES.PENDING_QUEUE, 'readwrite', (store) => store.delete(id));
}

export async function getAllQueueItems(): Promise<QueueItem[]> {
  const items = !hasIndexedDB()
    ? Array.from(memoryFallback.pending_queue.values())
    : await withStore<QueueItem[]>(STORES.PENDING_QUEUE, 'readonly', (store) => store.getAll());

  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function clearQueueItems(): Promise<void> {
  if (!hasIndexedDB()) {
    memoryFallback.pending_queue.clear();
    return;
  }
  await withStore(STORES.PENDING_QUEUE, 'readwrite', (store) => store.clear());
}

// --- Daily Digests ---

export async function getDigest(dateKey: string): Promise<DailyDigestRecord | undefined> {
  if (!hasIndexedDB()) {
    return memoryFallback.digests.get(dateKey);
  }
  return withStore(STORES.DIGESTS, 'readonly', (store) => store.get(dateKey));
}

export async function putDigest(digest: DailyDigestRecord): Promise<void> {
  if (!hasIndexedDB()) {
    memoryFallback.digests.set(digest.dateKey, digest);
    return;
  }
  await withStore(STORES.DIGESTS, 'readwrite', (store) => store.put(digest));
}

export async function getAllDigests(): Promise<DailyDigestRecord[]> {
  const items = !hasIndexedDB()
    ? Array.from(memoryFallback.digests.values())
    : await withStore<DailyDigestRecord[]>(STORES.DIGESTS, 'readonly', (store) => store.getAll());

  return items.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
}
