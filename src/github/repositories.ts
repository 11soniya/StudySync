import { GitHubApiError, githubRequest } from './client';
import type { GitHubRepoSummary, RepoConfig, RepoConnectionTestResult } from '../shared/types';

interface RawGitHubRepo {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  default_branch: string;
  private: boolean;
  permissions?: {
    admin?: boolean;
    push?: boolean;
    pull?: boolean;
  };
  html_url: string;
}

export async function listAccessibleRepositories(token: string): Promise<GitHubRepoSummary[]> {
  const res = await githubRequest<RawGitHubRepo[]>(
    '/user/repos?per_page=100&sort=updated',
    token
  );

  return res.data.map((repo) => ({
    id: repo.id,
    name: repo.name,
    fullName: repo.full_name,
    owner: repo.owner.login,
    defaultBranch: repo.default_branch || 'main',
    private: repo.private,
    permissions: repo.permissions,
    htmlUrl: repo.html_url
  }));
}

export async function testRepositoryConnection(
  token: string,
  config: RepoConfig
): Promise<RepoConnectionTestResult> {
  const owner = config.owner.trim();
  const repo = config.name.trim();
  const branch = config.branch.trim() || 'main';

  if (!owner || !repo) {
    return {
      ok: false,
      owner,
      repo,
      branch,
      canWrite: false,
      error: 'Repository owner and name are required.'
    };
  }

  try {
    const repoRes = await githubRequest<RawGitHubRepo>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      token
    );

    const canWrite = Boolean(repoRes.data.permissions?.push || repoRes.data.permissions?.admin);
    if (repoRes.data.permissions && !canWrite) {
      return {
        ok: false,
        owner,
        repo,
        branch,
        canWrite: false,
        error:
          'Token can read this repository, but lacks write access. Grant Contents: Read and write.'
      };
    }

    // Verify branch exists (or detect empty repository)
    try {
      await githubRequest(
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches/${encodeURIComponent(branch)}`,
        token
      );
      return {
        ok: true,
        owner,
        repo,
        branch,
        canWrite: true,
        isEmptyRepo: false
      };
    } catch (branchErr) {
      if (branchErr instanceof GitHubApiError && branchErr.status === 404) {
        // Check if repository is completely empty (0 commits)
        try {
          await githubRequest(
            `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/`,
            token
          );
          return {
            ok: false,
            owner,
            repo,
            branch,
            canWrite,
            error: `Branch "${branch}" was not found. Default branch is "${repoRes.data.default_branch}".`
          };
        } catch (contentsErr) {
          if (contentsErr instanceof GitHubApiError && contentsErr.status === 404) {
            return {
              ok: true,
              owner,
              repo,
              branch,
              canWrite: true,
              isEmptyRepo: true
            };
          }
          throw contentsErr;
        }
      }
      throw branchErr;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to verify repository.';
    return {
      ok: false,
      owner,
      repo,
      branch,
      canWrite: false,
      error: message
    };
  }
}
