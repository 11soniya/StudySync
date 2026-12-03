import { validateGitHubToken } from '../github/auth';
import {
  listAccessibleRepositories,
  testRepositoryConnection
} from '../github/repositories';
import type {
  GitHubRepoSummary,
  RepoConfig,
  RepoConnectionTestResult
} from '../shared/types';
import {
  clearAuthCredentials,
  getAuthCredentials,
  saveAuthCredentials
} from '../storage/settings';

export async function showNotification(title: string, message: string): Promise<void> {
  try {
    await chrome.notifications.create(`studysync_${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message,
      priority: 1
    });
  } catch {
    // Notifications may be muted by OS/browser policy; never crash background worker
  }
}

export async function connectWithGitHubToken(token: string): Promise<{
  ok: boolean;
  username?: string;
  avatarUrl?: string;
  error?: string;
}> {
  try {
    const res = await validateGitHubToken(token);
    await saveAuthCredentials(res.credentials);
    return {
      ok: true,
      username: res.credentials.username,
      avatarUrl: res.credentials.avatarUrl
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'GitHub token validation failed.'
    };
  }
}

export async function disconnectGitHubAccount(): Promise<void> {
  await clearAuthCredentials();
}

export async function fetchUserRepositories(): Promise<{
  ok: boolean;
  repos?: GitHubRepoSummary[];
  error?: string;
}> {
  const auth = await getAuthCredentials();
  if (!auth.token) {
    return { ok: false, error: 'GitHub is not connected.' };
  }
  try {
    const repos = await listAccessibleRepositories(auth.token);
    return { ok: true, repos };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to list repositories.'
    };
  }
}

export async function verifyRepositoryConnection(
  repo: RepoConfig
): Promise<RepoConnectionTestResult> {
  const auth = await getAuthCredentials();
  if (!auth.token) {
    return {
      ok: false,
      owner: repo.owner,
      repo: repo.name,
      branch: repo.branch,
      canWrite: false,
      error: 'Connect your GitHub account first.'
    };
  }
  return testRepositoryConnection(auth.token, repo);
}
