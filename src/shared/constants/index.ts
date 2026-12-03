import type { StudySyncSettings } from '../types';

export const STORAGE_KEYS = {
  SETTINGS: 'studysync_settings',
  AUTH_CREDENTIALS: 'studysync_github_auth',
  SESSION_DRAFTS: 'studysync_session_drafts',
  LEETCODE_RECOVERY: 'studysync_leetcode_recovery'
} as const;

export const ALARM_NAMES = {
  RETRY_QUEUE: 'studysync-retry-queue',
  DAILY_DIGEST: 'studysync-daily-digest'
} as const;

export const GITHUB_API_BASE = 'https://api.github.com';
export const GITHUB_API_VERSION = '2022-11-28';

export const SUGGESTED_REPOS = {
  leetcode: 'leetcode-practice',
  chatgpt: 'chatgpt-study',
  gemini: 'gemini-study'
} as const;

export const DEFAULT_SETTINGS: StudySyncSettings = {
  onboardingCompleted: false,
  repos: {
    leetcode: {
      owner: '',
      name: SUGGESTED_REPOS.leetcode,
      branch: 'main'
    },
    chatgpt: {
      owner: '',
      name: SUGGESTED_REPOS.chatgpt,
      branch: 'main'
    },
    gemini: {
      owner: '',
      name: SUGGESTED_REPOS.gemini,
      branch: 'main'
    }
  },
  platforms: {
    leetcode: {
      enabled: true,
      autoPublish: true
    },
    chatgpt: {
      enabled: true,
      defaultCategory: 'Computer-Science',
      includeTimestamps: false
    },
    gemini: {
      enabled: true,
      defaultCategory: 'Research',
      includeTimestamps: false
    }
  },
  sync: {
    paused: false,
    dailyDigestEnabled: true,
    dailyDigestTime: '21:00',
    dailyDigestRepo: 'leetcode',
    autoRetry: true
  },
  privacy: {
    excludedConversationPatterns: []
  }
};

export const LEETCODE_CATEGORIES = [
  'Arrays',
  'Strings',
  'Hash-Tables',
  'Two-Pointers',
  'Sliding-Window',
  'Stack',
  'Binary-Search',
  'Linked-Lists',
  'Trees',
  'Tries',
  'Heaps',
  'Graphs',
  'Backtracking',
  'Dynamic-Programming',
  'Greedy',
  'Bit-Manipulation',
  'Math-Geometry',
  'Intervals',
  'Design',
  'General'
] as const;

export const STUDY_CATEGORIES = [
  'DSA/Arrays',
  'DSA/Linked-Lists',
  'DSA/Trees',
  'DSA/Graphs',
  'DSA/Dynamic-Programming',
  'DSA/General',
  'AI-ML',
  'Computer-Science/Operating-Systems',
  'Computer-Science/DBMS',
  'Computer-Science/Computer-Networks',
  'Computer-Science/OOPS',
  'Computer-Science/System-Design',
  'Web-Development/JavaScript',
  'Web-Development/TypeScript',
  'Web-Development/React',
  'Web-Development/NextJS',
  'Web-Development/NodeJS',
  'Academic-Subjects',
  'Research',
  'Daily-Digests'
] as const;

export const LANGUAGE_EXTENSION_MAP: Record<string, string> = {
  cpp: 'cpp',
  'c++': 'cpp',
  c: 'c',
  java: 'java',
  python: 'py',
  python3: 'py',
  py: 'py',
  javascript: 'js',
  js: 'js',
  typescript: 'ts',
  ts: 'ts',
  csharp: 'cs',
  'c#': 'cs',
  go: 'go',
  golang: 'go',
  rust: 'rs',
  kotlin: 'kt',
  swift: 'swift',
  ruby: 'rb',
  php: 'php',
  scala: 'scala',
  dart: 'dart',
  sql: 'sql',
  mysql: 'sql',
  postgresql: 'sql',
  oraclesql: 'sql',
  mssql: 'sql',
  bash: 'sh',
  shell: 'sh',
  racket: 'rkt',
  erlang: 'erl',
  elixir: 'ex'
};

export const SECURITY_LIMITATION_NOTICE =
  'Your GitHub Fine-grained Personal Access Token is stored locally in Brave extension storage (chrome.storage.local), isolated from websites and content scripts. However, browser extension local storage is not hardware-encrypted and sits inside your local Brave profile directory on disk. Use a fine-grained token scoped strictly to your three study repositories with only Contents (Read & write) and Metadata (Read-only) permissions, and revoke it immediately if your device is compromised.';
