import { GitHubApiError } from '../github/client';
import { uploadFilesToGitHub } from '../github/uploader';
import {
  deleteQueueItem,
  getActivity,
  getAllQueueItems,
  getQueueItem,
  putActivity,
  putQueueItem
} from '../storage/indexeddb';
import {
  getAuthCredentials,
  markAuthTokenInvalid,
  updateSettings
} from '../storage/settings';
import type { QueueItem } from '../shared/types';

function computeNextRetryIso(retryCount: number): string {
  // Exponential backoff: 1m, 2m, 5m, 15m, 30m, capped at 60m
  const minutes = Math.min(60, Math.max(1, Math.pow(2, retryCount)));
  return new Date(Date.now() + minutes * 60 * 1000).toISOString();
}

export async function enqueueUpload(item: QueueItem): Promise<void> {
  await putQueueItem(item);
}

export async function processQueueItem(item: QueueItem): Promise<{
  ok: boolean;
  htmlUrl?: string;
  commitSha?: string;
  error?: string;
}> {
  const auth = await getAuthCredentials();
  if (!auth.token || auth.tokenStatus === 'missing') {
    const error = 'GitHub token is not configured.';
    await markItemFailed(item, error);
    return { ok: false, error };
  }

  await putQueueItem({ ...item, status: 'processing' });

  try {
    const result = await uploadFilesToGitHub({
      token: auth.token,
      owner: item.repoOwner,
      repo: item.repoName,
      branch: item.branch,
      files: item.files,
      commitMessage: item.commitMessage
    });

    await deleteQueueItem(item.id);

    const existingActivity = await getActivity(item.activityId);
    if (existingActivity) {
      await putActivity({
        ...existingActivity,
        status: 'synced',
        commitSha: result.commitSha,
        htmlUrl: result.primaryFileUrl,
        syncedAt: result.uploadedAt,
        updatedAt: result.uploadedAt,
        lastError: undefined
      });
    }

    await updateSettings((s) => ({
      ...s,
      sync: {
        ...s.sync,
        lastSyncAt: result.uploadedAt
      }
    }));

    return {
      ok: true,
      htmlUrl: result.primaryFileUrl,
      commitSha: result.commitSha
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'GitHub upload failed';

    if (err instanceof GitHubApiError && err.code === 'UNAUTHORIZED') {
      await markAuthTokenInvalid();
    }

    await markItemFailed(item, errorMessage, err instanceof GitHubApiError ? err.resetAt : undefined);
    return { ok: false, error: errorMessage };
  }
}

async function markItemFailed(
  item: QueueItem,
  errorMessage: string,
  rateLimitResetAt?: string
): Promise<void> {
  const nextRetryCount = item.retryCount + 1;
  const nextRetryAt = rateLimitResetAt || computeNextRetryIso(nextRetryCount);

  await putQueueItem({
    ...item,
    status: 'failed',
    retryCount: nextRetryCount,
    nextRetryAt,
    lastError: errorMessage
  });

  const existingActivity = await getActivity(item.activityId);
  if (existingActivity) {
    await putActivity({
      ...existingActivity,
      status: 'failed',
      retryCount: nextRetryCount,
      lastError: errorMessage,
      updatedAt: new Date().toISOString()
    });
  }
}

export async function processPendingQueue(options?: { forceAll?: boolean }): Promise<{
  attempted: number;
  succeeded: number;
  failed: number;
}> {
  const items = await getAllQueueItems();
  const now = Date.now();
  let attempted = 0;
  let succeeded = 0;
  let failed = 0;

  for (const item of items) {
    if (!options?.forceAll && item.status === 'failed') {
      const retryTime = Date.parse(item.nextRetryAt);
      if (!Number.isNaN(retryTime) && retryTime > now) {
        continue;
      }
    }

    attempted++;
    const res = await processQueueItem(item);
    if (res.ok) {
      succeeded++;
    } else {
      failed++;
    }
  }

  return { attempted, succeeded, failed };
}

export async function retryActivityById(activityId: string): Promise<{
  ok: boolean;
  error?: string;
}> {
  const items = await getAllQueueItems();
  const target = items.find((q) => q.activityId === activityId);
  if (!target) {
    const fallback = await getQueueItem(activityId);
    if (!fallback) {
      return { ok: false, error: 'No pending upload job found for this activity.' };
    }
    const res = await processQueueItem(fallback);
    return { ok: res.ok, error: res.error };
  }
  const res = await processQueueItem(target);
  return { ok: res.ok, error: res.error };
}
