import { describe, expect, it, vi } from 'vitest';
import {
  connectWithGitHubToken,
  fetchUserRepositories,
  verifyRepositoryConnection
} from '../src/background/github-worker';
import {
  isAllowedPlatformSender,
  isTrustedExtensionSender
} from '../src/background/security';
import { getAuthCredentials } from '../src/storage/settings';

const EXT_ID = 'test-ext-id';
const EXT_BASE = `chrome-extension://${EXT_ID}/`;
const EXT_ORIGIN = `chrome-extension://${EXT_ID}`;

describe('Trusted Extension Sender Validation (Brave MV3)', () => {
  it('allows extension popup without sender.tab', () => {
    const sender = {
      id: EXT_ID,
      url: `${EXT_BASE}popup/index.html`,
      origin: EXT_ORIGIN
    } as chrome.runtime.MessageSender;

    expect(isTrustedExtensionSender(sender, EXT_ID, EXT_BASE)).toBe(true);
  });

  it('allows onboarding, dashboard, and preview pages opened in Brave tabs (with sender.tab)', () => {
    for (const page of ['onboarding/index.html', 'dashboard/index.html', 'preview/index.html']) {
      const sender = {
        id: EXT_ID,
        url: `${EXT_BASE}${page}`,
        origin: EXT_ORIGIN,
        tab: {
          id: 42,
          index: 0,
          windowId: 1,
          highlighted: true,
          active: true,
          pinned: false,
          incognito: false,
          selected: true,
          discarded: false,
          autoDiscardable: true,
          groupId: -1,
          frozen: false,
          url: `${EXT_BASE}${page}`
        }
      } as chrome.runtime.MessageSender;

      expect(isTrustedExtensionSender(sender, EXT_ID, EXT_BASE)).toBe(true);
    }
  });

  it('rejects website content scripts even though sender.id matches extension id', () => {
    const webOrigins = [
      'https://leetcode.com/problems/two-sum/',
      'https://chatgpt.com/c/abc',
      'https://gemini.google.com/app/xyz'
    ];

    for (const webUrl of webOrigins) {
      const urlObj = new URL(webUrl);
      const sender = {
        id: EXT_ID,
        url: webUrl,
        origin: urlObj.origin,
        tab: {
          id: 7,
          url: webUrl
        }
      } as chrome.runtime.MessageSender;

      expect(isTrustedExtensionSender(sender, EXT_ID, EXT_BASE)).toBe(false);
    }
  });

  it('rejects external extension IDs, null origins, and mismatched enclosing tab URLs', () => {
    expect(
      isTrustedExtensionSender(
        {
          id: 'other-extension-id',
          url: `${EXT_BASE}onboarding/index.html`,
          origin: EXT_ORIGIN
        } as chrome.runtime.MessageSender,
        EXT_ID,
        EXT_BASE
      )
    ).toBe(false);

    expect(
      isTrustedExtensionSender(
        {
          id: EXT_ID,
          url: `${EXT_BASE}onboarding/index.html`,
          origin: 'null'
        } as chrome.runtime.MessageSender,
        EXT_ID,
        EXT_BASE
      )
    ).toBe(false);

    expect(
      isTrustedExtensionSender(
        {
          id: EXT_ID,
          url: `${EXT_BASE}onboarding/index.html`,
          origin: EXT_ORIGIN,
          tab: { id: 9, url: 'https://evil.example/iframe.html' }
        } as chrome.runtime.MessageSender,
        EXT_ID,
        EXT_BASE
      )
    ).toBe(false);
  });
  it('enforces per-platform origin validation for content script messages', () => {
    expect(
      isAllowedPlatformSender(
        { id: EXT_ID, url: 'https://leetcode.com/problems/two-sum/', origin: 'https://leetcode.com' } as chrome.runtime.MessageSender,
        'leetcode',
        EXT_ID,
        EXT_BASE
      )
    ).toBe(true);

    expect(
      isAllowedPlatformSender(
        { id: EXT_ID, url: 'https://chatgpt.com/c/123', origin: 'https://chatgpt.com' } as chrome.runtime.MessageSender,
        'leetcode',
        EXT_ID,
        EXT_BASE
      )
    ).toBe(false);

    expect(
      isAllowedPlatformSender(
        { id: EXT_ID, url: 'https://gemini.google.com/app/1', origin: 'https://gemini.google.com' } as chrome.runtime.MessageSender,
        'gemini',
        EXT_ID,
        EXT_BASE
      )
    ).toBe(true);
  });
});

describe('GitHub Background Token Connection Flow', () => {
  it('validates PAT from background, stores token safely, lists repos, and tests connection', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/user')) {
        return new Response(
          JSON.stringify({
            login: 'brave-student',
            name: 'Brave Student',
            avatar_url: 'https://avatars.githubusercontent.com/u/1?v=4'
          }),
          { status: 200, headers: { 'x-ratelimit-remaining': '4999' } }
        );
      }
      if (url.includes('/user/repos')) {
        return new Response(
          JSON.stringify([
            {
              id: 101,
              name: 'leetcode-practice',
              full_name: 'brave-student/leetcode-practice',
              owner: { login: 'brave-student' },
              default_branch: 'main',
              private: true,
              permissions: { push: true, pull: true },
              html_url: 'https://github.com/brave-student/leetcode-practice'
            }
          ]),
          { status: 200 }
        );
      }
      if (url.endsWith('/repos/brave-student/leetcode-practice')) {
        return new Response(
          JSON.stringify({
            id: 101,
            name: 'leetcode-practice',
            full_name: 'brave-student/leetcode-practice',
            owner: { login: 'brave-student' },
            default_branch: 'main',
            private: true,
            permissions: { push: true, pull: true },
            html_url: 'https://github.com/brave-student/leetcode-practice'
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/repos/brave-student/leetcode-practice/branches/main')) {
        return new Response(JSON.stringify({ name: 'main' }), { status: 200 });
      }
      return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    });

    vi.stubGlobal('fetch', fetchMock);

    const conn = await connectWithGitHubToken('test_pat_fixture');
    expect(conn.ok).toBe(true);
    expect(conn.username).toBe('brave-student');

    const stored = await getAuthCredentials();
    expect(stored.token).toBe('test_pat_fixture');
    expect(stored.tokenStatus).toBe('valid');

    const reposRes = await fetchUserRepositories();
    expect(reposRes.ok).toBe(true);
    expect(reposRes.repos).toHaveLength(1);
    expect(reposRes.repos?.[0].fullName).toBe('brave-student/leetcode-practice');

    const testRes = await verifyRepositoryConnection({
      owner: 'brave-student',
      name: 'leetcode-practice',
      branch: 'main'
    });
    expect(testRes.ok).toBe(true);
    expect(testRes.canWrite).toBe(true);
  });
});
