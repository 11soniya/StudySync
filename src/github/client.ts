import { GITHUB_API_BASE, GITHUB_API_VERSION } from '../shared/constants';

export class GitHubApiError extends Error {
  status: number;
  code:
    | 'UNAUTHORIZED'
    | 'RATE_LIMITED'
    | 'FORBIDDEN'
    | 'NOT_FOUND'
    | 'CONFLICT'
    | 'EMPTY_REPO'
    | 'NETWORK_ERROR'
    | 'API_ERROR';
  resetAt?: string;

  constructor(
    message: string,
    status: number,
    code: GitHubApiError['code'],
    resetAt?: string
  ) {
    super(message);
    this.name = 'GitHubApiError';
    this.status = status;
    this.code = code;
    this.resetAt = resetAt;
  }
}

export interface GitHubResponse<T> {
  data: T;
  headers: Headers;
  status: number;
}

export async function githubRequest<T>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<GitHubResponse<T>> {
  if (!token || !token.trim()) {
    throw new GitHubApiError('GitHub token is missing.', 401, 'UNAUTHORIZED');
  }

  const url = path.startsWith('http') ? path : `${GITHUB_API_BASE}${path}`;
  let response: Response;

  try {
    response = await fetch(url, {
      ...options,
      headers: {
        Authorization: `Bearer ${token.trim()}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': GITHUB_API_VERSION,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error contacting GitHub';
    throw new GitHubApiError(msg, 0, 'NETWORK_ERROR');
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!response.ok) {
    const apiMessage =
      typeof parsed === 'object' && parsed && 'message' in parsed
        ? String((parsed as { message: unknown }).message)
        : `GitHub API returned status ${response.status}`;

    const remaining = response.headers.get('x-ratelimit-remaining');
    const resetHeader = response.headers.get('x-ratelimit-reset');
    const resetAt = resetHeader
      ? new Date(Number(resetHeader) * 1000).toISOString()
      : undefined;

    if (response.status === 401) {
      throw new GitHubApiError(
        'GitHub authorization expired or token was revoked (401). Please reconnect in Settings.',
        401,
        'UNAUTHORIZED'
      );
    }

    if (
      response.status === 429 ||
      (response.status === 403 && remaining === '0')
    ) {
      throw new GitHubApiError(
        `GitHub API rate limit exceeded.${resetAt ? ` Resets at ${resetAt}.` : ''}`,
        response.status,
        'RATE_LIMITED',
        resetAt
      );
    }

    if (response.status === 403) {
      throw new GitHubApiError(
        `GitHub permission denied (403): ${apiMessage}. Ensure your Fine-grained PAT has Contents: Read and write.`,
        403,
        'FORBIDDEN'
      );
    }

    if (response.status === 404) {
      throw new GitHubApiError(apiMessage, 404, 'NOT_FOUND');
    }

    if (response.status === 409) {
      if (apiMessage.toLowerCase().includes('empty')) {
        throw new GitHubApiError(apiMessage, 409, 'EMPTY_REPO');
      }
      throw new GitHubApiError(apiMessage, 409, 'CONFLICT');
    }

    throw new GitHubApiError(apiMessage, response.status, 'API_ERROR');
  }

  return {
    data: parsed as T,
    headers: response.headers,
    status: response.status
  };
}
