import { LANGUAGE_EXTENSION_MAP } from '../constants';

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function sanitizeSlugSegment(input: string, fallback = 'Untitled'): string {
  const cleaned = input
    .trim()
    .replace(/['"`]/g, '')
    .replace(/[^a-zA-Z0-9\s\-_]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return cleaned.slice(0, 80) || fallback;
}

export function sanitizeCategoryPath(category: string, fallback = 'Research'): string {
  const segments = category
    .split('/')
    .map((part) => sanitizeSlugSegment(part, ''))
    .filter(Boolean);

  if (segments.length === 0) return fallback;
  return segments.join('/');
}

export function sanitizeMarkdownText(input: string): string {
  // Neutralize raw script tags / dangerous HTML embeds while preserving valid code fences
  return input
    .replace(/<\s*script\b[^>]*>([\s\S]*?)<\s*\/\s*script\s*>/gi, '')
    .replace(/\r\n/g, '\n')
    .trim();
}

export function resolveFileExtension(language: string): string {
  const normalized = language.trim().toLowerCase();
  if (LANGUAGE_EXTENSION_MAP[normalized]) {
    return LANGUAGE_EXTENSION_MAP[normalized];
  }
  for (const [key, ext] of Object.entries(LANGUAGE_EXTENSION_MAP)) {
    if (normalized.includes(key)) {
      return ext;
    }
  }
  return 'txt';
}

export function normalizeLanguageDisplay(language: string): string {
  const normalized = language.trim().toLowerCase();
  const map: Record<string, string> = {
    cpp: 'C++',
    'c++': 'C++',
    c: 'C',
    java: 'Java',
    python: 'Python',
    python3: 'Python 3',
    javascript: 'JavaScript',
    typescript: 'TypeScript',
    csharp: 'C#',
    'c#': 'C#',
    go: 'Go',
    golang: 'Go',
    rust: 'Rust',
    kotlin: 'Kotlin',
    swift: 'Swift',
    ruby: 'Ruby',
    php: 'PHP',
    scala: 'Scala',
    dart: 'Dart',
    sql: 'SQL',
    mysql: 'MySQL',
    postgresql: 'PostgreSQL'
  };
  return map[normalized] || language.trim() || 'Unknown';
}

export function computeContentHash(input: string): string {
  // Deterministic FNV-1a 64-bit-like hex hash (synchronous, works in all JS contexts)
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (h1 >>> 0).toString(16).padStart(8, '0')
  );
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUtf8(base64: string): string {
  const clean = base64.replace(/\s/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function formatRelativeTime(isoString?: string): string {
  if (!isoString) return 'Never';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  const diffMs = Date.now() - date.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString();
}

export function isUrlOrTitleExcluded(url: string, title: string, patterns: string[]): boolean {
  if (!patterns || patterns.length === 0) return false;
  const hayUrl = url.toLowerCase();
  const hayTitle = title.toLowerCase();
  return patterns.some((raw) => {
    const pattern = raw.trim().toLowerCase();
    if (!pattern) return false;
    return hayUrl.includes(pattern) || hayTitle.includes(pattern);
  });
}
