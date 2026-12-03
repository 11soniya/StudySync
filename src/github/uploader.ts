import { base64ToUtf8, utf8ToBase64 } from '../shared/utils';
import type { FileUploadSpec } from '../shared/types';
import { GitHubApiError, githubRequest } from './client';

export interface ExistingFileState {
  exists: boolean;
  sha?: string;
  content?: string;
}

export interface UploadResult {
  commitSha: string;
  primaryFileUrl: string;
  unchanged: boolean;
  uploadedAt: string;
}

interface ContentsGetResponse {
  sha: string;
  content?: string;
  encoding?: string;
  html_url?: string;
}

interface ContentsPutResponse {
  content: {
    path: string;
    sha: string;
    html_url: string;
  };
  commit: {
    sha: string;
    html_url: string;
  };
}

function encodeRepoPath(path: string): string {
  return path
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

export function normalizeForComparison(text: string): string {
  return text.replace(/\r\n/g, '\n').trimEnd();
}

export async function getExistingFile(
  token: string,
  owner: string,
  repo: string,
  path: string,
  branch: string
): Promise<ExistingFileState> {
  const encodedPath = encodeRepoPath(path);
  try {
    const res = await githubRequest<ContentsGetResponse>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`,
      token
    );

    let decodedContent: string | undefined;
    if (res.data.content && res.data.encoding === 'base64') {
      try {
        decodedContent = base64ToUtf8(res.data.content);
      } catch {
        decodedContent = undefined;
      }
    }

    return {
      exists: true,
      sha: res.data.sha,
      content: decodedContent
    };
  } catch (err) {
    if (err instanceof GitHubApiError && (err.status === 404 || err.code === 'EMPTY_REPO')) {
      return { exists: false };
    }
    throw err;
  }
}

async function putSingleFileViaContentsApi(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  file: FileUploadSpec,
  commitMessage: string
): Promise<{ commitSha: string; htmlUrl: string; unchanged: boolean }> {
  const encodedPath = encodeRepoPath(file.path);
  const existing = await getExistingFile(token, owner, repo, file.path, branch);

  if (
    existing.exists &&
    existing.content !== undefined &&
    normalizeForComparison(existing.content) === normalizeForComparison(file.content)
  ) {
    return {
      commitSha: existing.sha || '',
      htmlUrl: `https://github.com/${owner}/${repo}/blob/${branch}/${file.path}`,
      unchanged: true
    };
  }

  const doPut = async (sha?: string) =>
    githubRequest<ContentsPutResponse>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
      token,
      {
        method: 'PUT',
        body: JSON.stringify({
          message: commitMessage,
          content: utf8ToBase64(file.content),
          branch,
          ...(sha ? { sha } : {})
        })
      }
    );

  try {
    const res = await doPut(existing.sha);
    return {
      commitSha: res.data.commit.sha,
      htmlUrl: res.data.content.html_url,
      unchanged: false
    };
  } catch (err) {
    // Handle race/conflict on SHA by re-fetching once
    if (err instanceof GitHubApiError && err.code === 'CONFLICT') {
      const latest = await getExistingFile(token, owner, repo, file.path, branch);
      const retryRes = await doPut(latest.sha);
      return {
        commitSha: retryRes.data.commit.sha,
        htmlUrl: retryRes.data.content.html_url,
        unchanged: false
      };
    }
    throw err;
  }
}

async function commitMultipleFilesAtomically(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  files: FileUploadSpec[],
  commitMessage: string
): Promise<UploadResult> {
  // Check if all files are identical to remote before creating any commit
  const existingStates = await Promise.all(
    files.map((file) => getExistingFile(token, owner, repo, file.path, branch))
  );

  const allUnchanged = files.every((file, idx) => {
    const existing = existingStates[idx];
    return (
      existing.exists &&
      existing.content !== undefined &&
      normalizeForComparison(existing.content) === normalizeForComparison(file.content)
    );
  });

  if (allUnchanged) {
    return {
      commitSha: existingStates[0]?.sha || '',
      primaryFileUrl: `https://github.com/${owner}/${repo}/blob/${branch}/${files[0].path}`,
      unchanged: true,
      uploadedAt: new Date().toISOString()
    };
  }

  // Try Git Data API for single atomic commit across multiple files
  try {
    const refRes = await githubRequest<{ object: { sha: string } }>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/ref/heads/${encodeURIComponent(branch)}`,
      token
    );
    const baseCommitSha = refRes.data.object.sha;

    const baseCommitRes = await githubRequest<{ tree: { sha: string } }>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/commits/${baseCommitSha}`,
      token
    );

    const treeItems = await Promise.all(
      files.map(async (file) => {
        const blobRes = await githubRequest<{ sha: string }>(
          `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/blobs`,
          token,
          {
            method: 'POST',
            body: JSON.stringify({
              content: utf8ToBase64(file.content),
              encoding: 'base64'
            })
          }
        );
        return {
          path: file.path,
          mode: '100644',
          type: 'blob',
          sha: blobRes.data.sha
        };
      })
    );

    const treeRes = await githubRequest<{ sha: string }>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          base_tree: baseCommitRes.data.tree.sha,
          tree: treeItems
        })
      }
    );

    const commitRes = await githubRequest<{ sha: string }>(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/commits`,
      token,
      {
        method: 'POST',
        body: JSON.stringify({
          message: commitMessage,
          tree: treeRes.data.sha,
          parents: [baseCommitSha]
        })
      }
    );

    await githubRequest(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/refs/heads/${encodeURIComponent(branch)}`,
      token,
      {
        method: 'PATCH',
        body: JSON.stringify({
          sha: commitRes.data.sha,
          force: false
        })
      }
    );

    return {
      commitSha: commitRes.data.sha,
      primaryFileUrl: `https://github.com/${owner}/${repo}/blob/${branch}/${files[0].path}`,
      unchanged: false,
      uploadedAt: new Date().toISOString()
    };
  } catch (err) {
    // Empty repos cannot use Git Data API until the first commit exists via Contents API
    if (
      err instanceof GitHubApiError &&
      (err.status === 404 || err.status === 409 || err.code === 'EMPTY_REPO')
    ) {
      let lastSha = '';
      let primaryUrl = '';
      let allSkipped = true;
      for (let i = 0; i < files.length; i++) {
        const res = await putSingleFileViaContentsApi(
          token,
          owner,
          repo,
          branch,
          files[i],
          commitMessage
        );
        if (!res.unchanged) allSkipped = false;
        if (i === 0) primaryUrl = res.htmlUrl;
        lastSha = res.commitSha;
      }
      return {
        commitSha: lastSha,
        primaryFileUrl: primaryUrl,
        unchanged: allSkipped,
        uploadedAt: new Date().toISOString()
      };
    }
    throw err;
  }
}

export async function uploadFilesToGitHub(params: {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  files: FileUploadSpec[];
  commitMessage: string;
}): Promise<UploadResult> {
  const { token, owner, repo, branch, files, commitMessage } = params;
  if (files.length === 0) {
    throw new Error('No files provided for upload.');
  }

  if (files.length === 1) {
    const res = await putSingleFileViaContentsApi(
      token,
      owner,
      repo,
      branch,
      files[0],
      commitMessage
    );
    return {
      commitSha: res.commitSha,
      primaryFileUrl: res.htmlUrl,
      unchanged: res.unchanged,
      uploadedAt: new Date().toISOString()
    };
  }

  return commitMultipleFilesAtomically(token, owner, repo, branch, files, commitMessage);
}
