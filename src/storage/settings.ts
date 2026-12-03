import { DEFAULT_SETTINGS, STORAGE_KEYS } from '../shared/constants';
import type {
  GitHubAuthCredentials,
  LeetCodeSubmission,
  SessionDraft,
  StudySyncSettings
} from '../shared/types';

function deepMergeSettings(partial?: Partial<StudySyncSettings>): StudySyncSettings {
  return {
    onboardingCompleted: partial?.onboardingCompleted ?? DEFAULT_SETTINGS.onboardingCompleted,
    repos: {
      leetcode: { ...DEFAULT_SETTINGS.repos.leetcode, ...partial?.repos?.leetcode },
      chatgpt: { ...DEFAULT_SETTINGS.repos.chatgpt, ...partial?.repos?.chatgpt },
      gemini: { ...DEFAULT_SETTINGS.repos.gemini, ...partial?.repos?.gemini }
    },
    platforms: {
      leetcode: { ...DEFAULT_SETTINGS.platforms.leetcode, ...partial?.platforms?.leetcode },
      chatgpt: { ...DEFAULT_SETTINGS.platforms.chatgpt, ...partial?.platforms?.chatgpt },
      gemini: { ...DEFAULT_SETTINGS.platforms.gemini, ...partial?.platforms?.gemini }
    },
    sync: { ...DEFAULT_SETTINGS.sync, ...partial?.sync },
    privacy: {
      excludedConversationPatterns:
        partial?.privacy?.excludedConversationPatterns ??
        DEFAULT_SETTINGS.privacy.excludedConversationPatterns
    }
  };
}

export async function getSettings(): Promise<StudySyncSettings> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return deepMergeSettings(result[STORAGE_KEYS.SETTINGS] as Partial<StudySyncSettings> | undefined);
}

export async function saveSettings(settings: StudySyncSettings): Promise<StudySyncSettings> {
  const merged = deepMergeSettings(settings);
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: merged });
  return merged;
}

export async function updateSettings(
  updater: (current: StudySyncSettings) => StudySyncSettings
): Promise<StudySyncSettings> {
  const current = await getSettings();
  const next = updater(current);
  return saveSettings(next);
}

/**
 * Auth credentials are stored separately from activity data and only read
 * inside trusted extension contexts (background service worker, onboarding, dashboard).
 * Content scripts must NEVER read or receive the token.
 */
export async function getAuthCredentials(): Promise<GitHubAuthCredentials> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.AUTH_CREDENTIALS);
  const raw = result[STORAGE_KEYS.AUTH_CREDENTIALS] as GitHubAuthCredentials | undefined;
  if (!raw || !raw.token) {
    return {
      token: '',
      username: '',
      validatedAt: '',
      tokenStatus: 'missing'
    };
  }
  return raw;
}

export async function saveAuthCredentials(creds: GitHubAuthCredentials): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.AUTH_CREDENTIALS]: creds });
}

export async function markAuthTokenInvalid(): Promise<void> {
  const current = await getAuthCredentials();
  if (current.token) {
    await saveAuthCredentials({
      ...current,
      tokenStatus: 'invalid'
    });
  }
}

export async function clearAuthCredentials(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.AUTH_CREDENTIALS);
}

export async function saveSessionDraft(draft: SessionDraft): Promise<void> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.SESSION_DRAFTS);
  const drafts = (result[STORAGE_KEYS.SESSION_DRAFTS] as Record<string, SessionDraft>) || {};
  // Keep at most the 10 most recent unsaved drafts to keep storage clean
  const entries = Object.values(drafts)
    .filter((d) => d.draftId !== draft.draftId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 9);

  const next: Record<string, SessionDraft> = {};
  for (const item of entries) {
    next[item.draftId] = item;
  }
  next[draft.draftId] = draft;
  await chrome.storage.local.set({ [STORAGE_KEYS.SESSION_DRAFTS]: next });
}

export async function getSessionDraft(draftId: string): Promise<SessionDraft | null> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.SESSION_DRAFTS);
  const drafts = (result[STORAGE_KEYS.SESSION_DRAFTS] as Record<string, SessionDraft>) || {};
  return drafts[draftId] || null;
}

export async function deleteSessionDraft(draftId: string): Promise<void> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.SESSION_DRAFTS);
  const drafts = (result[STORAGE_KEYS.SESSION_DRAFTS] as Record<string, SessionDraft>) || {};
  delete drafts[draftId];
  await chrome.storage.local.set({ [STORAGE_KEYS.SESSION_DRAFTS]: drafts });
}

export interface LeetCodeRecoveryPayload {
  id: string;
  reason: string;
  problemTitle: string;
  problemNumber: string;
  problemSlug: string;
  problemUrl: string;
  difficulty: LeetCodeSubmission['difficulty'];
  language?: string;
  submissionId?: string;
  createdAt: string;
}

export async function saveLeetCodeRecovery(payload: LeetCodeRecoveryPayload): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.LEETCODE_RECOVERY]: payload });
}

export async function getLeetCodeRecovery(): Promise<LeetCodeRecoveryPayload | null> {
  const result = await chrome.storage.local.get(STORAGE_KEYS.LEETCODE_RECOVERY);
  return (result[STORAGE_KEYS.LEETCODE_RECOVERY] as LeetCodeRecoveryPayload | undefined) || null;
}

export async function clearLeetCodeRecovery(): Promise<void> {
  await chrome.storage.local.remove(STORAGE_KEYS.LEETCODE_RECOVERY);
}
