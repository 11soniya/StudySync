import { beforeEach, vi } from 'vitest';
import { resetMemoryFallbackForTests } from '../src/storage/indexeddb';

const storageStore: Record<string, unknown> = {};

const chromeMock = {
  storage: {
    local: {
      get: vi.fn(async (keys?: string | string[] | Record<string, unknown>) => {
        if (!keys) return { ...storageStore };
        if (typeof keys === 'string') {
          return keys in storageStore ? { [keys]: storageStore[keys] } : {};
        }
        if (Array.isArray(keys)) {
          const out: Record<string, unknown> = {};
          for (const k of keys) {
            if (k in storageStore) out[k] = storageStore[k];
          }
          return out;
        }
        return { ...storageStore };
      }),
      set: vi.fn(async (items: Record<string, unknown>) => {
        Object.assign(storageStore, items);
      }),
      remove: vi.fn(async (keys: string | string[]) => {
        const arr = Array.isArray(keys) ? keys : [keys];
        for (const k of arr) delete storageStore[k];
      })
    }
  },
  runtime: {
    id: 'test-ext-id',
    getURL: vi.fn((path: string) => `chrome-extension://test-ext-id/${path}`),
    sendMessage: vi.fn()
  },
  notifications: {
    create: vi.fn(async () => 'notif-1')
  },
  alarms: {
    create: vi.fn(async () => undefined),
    clear: vi.fn(async () => true)
  }
};

// @ts-expect-error test mock
globalThis.chrome = chromeMock;

export function resetChromeStorageForTests(): void {
  for (const key of Object.keys(storageStore)) {
    delete storageStore[key];
  }
}

beforeEach(() => {
  resetChromeStorageForTests();
  resetMemoryFallbackForTests();
  vi.restoreAllMocks();
});
