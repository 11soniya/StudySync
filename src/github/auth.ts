import { githubRequest } from './client';
import type { GitHubAuthCredentials } from '../shared/types';

interface GitHubUserResponse {
  login: string;
  name?: string | null;
  avatar_url?: string;
}

export interface TokenValidationResult {
  credentials: GitHubAuthCredentials;
  rateLimitRemaining?: number;
}

export async function validateGitHubToken(token: string): Promise<TokenValidationResult> {
  const cleanToken = token.trim();
  const res = await githubRequest<GitHubUserResponse>('/user', cleanToken);
  const remainingHeader = res.headers.get('x-ratelimit-remaining');

  return {
    credentials: {
      token: cleanToken,
      username: res.data.login,
      name: res.data.name || undefined,
      avatarUrl: res.data.avatar_url,
      validatedAt: new Date().toISOString(),
      tokenStatus: 'valid'
    },
    rateLimitRemaining: remainingHeader ? Number(remainingHeader) : undefined
  };
}
