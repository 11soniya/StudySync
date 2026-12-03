import { describe, expect, it, vi } from 'vitest';
import {
  handleAcceptedLeetCodeSubmission,
  publishConfirmedSessionDraft
} from '../src/core/activity-engine';
import { generateAndPublishDailyDigest } from '../src/core/daily-digest';
import { processPendingQueue } from '../src/core/queue-manager';
import { uploadFilesToGitHub } from '../src/github/uploader';
import { DEFAULT_SETTINGS } from '../src/shared/constants';
import { base64ToUtf8, getLocalDateKey, utf8ToBase64 } from '../src/shared/utils';
import type { LeetCodeSubmission, SessionDraft } from '../src/shared/types';
import { getAllActivities, getAllQueueItems } from '../src/storage/indexeddb';
import {
  getAuthCredentials,
  saveAuthCredentials,
  saveSettings
} from '../src/storage/settings';

function setupMockGitHubFetch(options?: { failFirstPut?: boolean; failAuth?: boolean }) {
  const repoFiles = new Map<string, { sha: string; content: string }>();
  let putCalls = 0;

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();

    if (options?.failAuth) {
      return new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 });
    }

    // Contents GET
    const contentsMatch = url.match(/\/repos\/([^/]+)\/([^/]+)\/contents\/([^?]+)/);
    if (contentsMatch && method === 'GET') {
      const key = `${contentsMatch[1]}/${contentsMatch[2]}/${decodeURIComponent(contentsMatch[3])}`;
      const existing = repoFiles.get(key);
      if (!existing) {
        return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
      }
      return new Response(
        JSON.stringify({
          sha: existing.sha,
          encoding: 'base64',
          content: utf8ToBase64(existing.content)
        }),
        { status: 200 }
      );
    }

    // Contents PUT
    if (contentsMatch && method === 'PUT') {
      putCalls++;
      if (options?.failFirstPut && putCalls === 1) {
        return new Response(JSON.stringify({ message: 'Network hiccup' }), { status: 500 });
      }
      const key = `${contentsMatch[1]}/${contentsMatch[2]}/${decodeURIComponent(contentsMatch[3])}`;
      const body = JSON.parse(String(init?.body || '{}')) as { content: string };
      const newSha = `sha_${putCalls}_${Date.now()}`;
      repoFiles.set(key, { sha: newSha, content: base64ToUtf8(body.content) });
      return new Response(
        JSON.stringify({
          content: {
            path: decodeURIComponent(contentsMatch[3]),
            sha: newSha,
            html_url: `https://github.com/${contentsMatch[1]}/${contentsMatch[2]}/blob/main/${decodeURIComponent(contentsMatch[3])}`
          },
          commit: { sha: `commit_${putCalls}`, html_url: 'https://github.com/commit' }
        }),
        { status: 200 }
      );
    }

    // Git Data API (multi-file atomic commit) -> simulate empty repo fallback so Contents PUT handles everything deterministically or simulate full Git Data API
    if (url.includes('/git/ref/heads/')) {
      if (method === 'GET') {
        return new Response(JSON.stringify({ object: { sha: 'base_commit_sha' } }), { status: 200 });
      }
      if (method === 'PATCH') {
        return new Response(JSON.stringify({ ref: 'refs/heads/main' }), { status: 200 });
      }
    }
    if (url.includes('/git/commits/base_commit_sha')) {
      return new Response(JSON.stringify({ tree: { sha: 'base_tree_sha' } }), { status: 200 });
    }
    if (url.includes('/git/blobs') && method === 'POST') {
      return new Response(JSON.stringify({ sha: 'blob_sha' }), { status: 200 });
    }
    if (url.includes('/git/trees') && method === 'POST') {
      return new Response(JSON.stringify({ sha: 'tree_sha' }), { status: 200 });
    }
    if (url.includes('/git/commits') && method === 'POST') {
      const body = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({ sha: 'atomic_commit_sha', message: body.message }),
        { status: 200 }
      );
    }

    return new Response(JSON.stringify({ message: 'Unhandled mock route' }), { status: 404 });
  });

  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, repoFiles };
}

describe('GitHub Sync Engine, Deduplication, Routing, Retry, and Digest', () => {
  it('creates new files, updates existing files with SHA, and skips identical commits', async () => {
    const { fetchMock } = setupMockGitHubFetch();

    const createRes = await uploadFilesToGitHub({
      token: 'pat_test',
      owner: 'alice',
      repo: 'chatgpt-study',
      branch: 'main',
      files: [{ path: 'DSA/Trees/Notes.md', content: '# Notes v1' }],
      commitMessage: 'Study: Notes'
    });
    expect(createRes.unchanged).toBe(false);

    // Identical upload -> skipped cleanly
    const dupRes = await uploadFilesToGitHub({
      token: 'pat_test',
      owner: 'alice',
      repo: 'chatgpt-study',
      branch: 'main',
      files: [{ path: 'DSA/Trees/Notes.md', content: '# Notes v1' }],
      commitMessage: 'Study: Notes'
    });
    expect(dupRes.unchanged).toBe(true);

    // Changed content -> updates with SHA
    const updateRes = await uploadFilesToGitHub({
      token: 'pat_test',
      owner: 'alice',
      repo: 'chatgpt-study',
      branch: 'main',
      files: [{ path: 'DSA/Trees/Notes.md', content: '# Notes v2' }],
      commitMessage: 'Study: Notes updated'
    });
    expect(updateRes.unchanged).toBe(false);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('routes LeetCode, ChatGPT, and Gemini to separate repositories and prevents LeetCode duplicates', async () => {
    setupMockGitHubFetch();

    await saveAuthCredentials({
      token: 'pat_test',
      username: 'alice',
      validatedAt: new Date().toISOString(),
      tokenStatus: 'valid'
    });

    await saveSettings({
      ...DEFAULT_SETTINGS,
      onboardingCompleted: true,
      repos: {
        leetcode: { owner: 'alice', name: 'leetcode-practice', branch: 'main' },
        chatgpt: { owner: 'alice', name: 'chatgpt-study', branch: 'main' },
        gemini: { owner: 'alice', name: 'gemini-study', branch: 'main' }
      }
    });

    const sub: LeetCodeSubmission = {
      platform: 'leetcode',
      problemTitle: 'Two Sum',
      problemNumber: '1',
      problemSlug: 'two-sum',
      problemUrl: 'https://leetcode.com/problems/two-sum/',
      difficulty: 'Easy',
      topicTags: ['Array'],
      language: 'Python 3',
      fileExtension: 'py',
      code: 'def twoSum(nums, target):\n    return [0, 1]',
      submissionId: 'sub_999',
      submissionTimestamp: new Date().toISOString(),
      status: 'Accepted'
    };

    const lc1 = await handleAcceptedLeetCodeSubmission(sub);
    expect(lc1.status).toBe('published');
    expect(lc1.activity?.repoName).toBe('leetcode-practice');

    // Same submissionId -> duplicate prevented
    const lc2 = await handleAcceptedLeetCodeSubmission(sub);
    expect(lc2.status).toBe('duplicate');

    const cgDraft: SessionDraft = {
      draftId: 'd1',
      platform: 'chatgpt',
      title: 'Binary Search',
      category: 'DSA/Arrays',
      tags: ['binary-search'],
      filePath: 'DSA/Arrays/Binary-Search.md',
      markdown: '# Binary Search\n\nNotes',
      createdAt: new Date().toISOString(),
      extracted: {
        platform: 'chatgpt',
        title: 'Binary Search',
        sourceUrl: 'https://chatgpt.com/c/1',
        capturedAt: new Date().toISOString(),
        messages: [],
        isPotentiallyIncomplete: false
      }
    };
    const cgRes = await publishConfirmedSessionDraft(cgDraft);
    expect(cgRes.ok).toBe(true);
    if (cgRes.ok) {
      expect(cgRes.repoFullName).toBe('alice/chatgpt-study');
    }

    const gmDraft: SessionDraft = {
      ...cgDraft,
      draftId: 'd2',
      platform: 'gemini',
      title: 'AI Agents',
      category: 'AI-ML',
      filePath: 'AI-ML/AI-Agents.md',
      extracted: {
        ...cgDraft.extracted,
        platform: 'gemini',
        sourceUrl: 'https://gemini.google.com/app/1'
      }
    };
    const gmRes = await publishConfirmedSessionDraft(gmDraft);
    expect(gmRes.ok).toBe(true);
    if (gmRes.ok) {
      expect(gmRes.repoFullName).toBe('alice/gemini-study');
    }

    // Daily digest generation for today
    const digestRes = await generateAndPublishDailyDigest(getLocalDateKey());
    expect(digestRes.generated).toBe(true);
    expect(digestRes.digest?.activityIds).toHaveLength(3);
  });

  it('queues failed uploads and retries them successfully later', async () => {
    setupMockGitHubFetch({ failFirstPut: true });

    await saveAuthCredentials({
      token: 'pat_test',
      username: 'alice',
      validatedAt: new Date().toISOString(),
      tokenStatus: 'valid'
    });
    await saveSettings({
      ...DEFAULT_SETTINGS,
      onboardingCompleted: true,
      repos: {
        leetcode: { owner: 'alice', name: 'leetcode-practice', branch: 'main' },
        chatgpt: { owner: 'alice', name: 'chatgpt-study', branch: 'main' },
        gemini: { owner: 'alice', name: 'gemini-study', branch: 'main' }
      }
    });

    const draft: SessionDraft = {
      draftId: 'retry_1',
      platform: 'chatgpt',
      title: 'Retry Test',
      category: 'Research',
      tags: [],
      filePath: 'Research/Retry-Test.md',
      markdown: '# Retry Test\n\nContent',
      createdAt: new Date().toISOString(),
      extracted: {
        platform: 'chatgpt',
        title: 'Retry Test',
        sourceUrl: 'https://chatgpt.com/c/retry',
        capturedAt: new Date().toISOString(),
        messages: [],
        isPotentiallyIncomplete: false
      }
    };

    const firstAttempt = await publishConfirmedSessionDraft(draft);
    expect(firstAttempt.ok).toBe(false);
    expect(await getAllQueueItems()).toHaveLength(1);

    const retryRes = await processPendingQueue({ forceAll: true });
    expect(retryRes.succeeded).toBe(1);
    expect(await getAllQueueItems()).toHaveLength(0);

    const activities = await getAllActivities();
    expect(activities[0].status).toBe('synced');
  });

  it('marks token invalid on 401 unauthorized response', async () => {
    setupMockGitHubFetch({ failAuth: true });
    await saveAuthCredentials({
      token: 'expired_pat',
      username: 'alice',
      validatedAt: new Date().toISOString(),
      tokenStatus: 'valid'
    });
    await saveSettings({
      ...DEFAULT_SETTINGS,
      onboardingCompleted: true,
      repos: {
        leetcode: { owner: 'alice', name: 'leetcode-practice', branch: 'main' },
        chatgpt: { owner: 'alice', name: 'chatgpt-study', branch: 'main' },
        gemini: { owner: 'alice', name: 'gemini-study', branch: 'main' }
      }
    });

    const draft: SessionDraft = {
      draftId: 'auth_fail',
      platform: 'gemini',
      title: 'Auth Fail',
      category: 'Research',
      tags: [],
      filePath: 'Research/Auth-Fail.md',
      markdown: '# Auth Fail',
      createdAt: new Date().toISOString(),
      extracted: {
        platform: 'gemini',
        title: 'Auth Fail',
        sourceUrl: 'https://gemini.google.com/app/auth',
        capturedAt: new Date().toISOString(),
        messages: [],
        isPotentiallyIncomplete: false
      }
    };

    const res = await publishConfirmedSessionDraft(draft);
    expect(res.ok).toBe(false);
    const auth = await getAuthCredentials();
    expect(auth.tokenStatus).toBe('invalid');
  });
});
