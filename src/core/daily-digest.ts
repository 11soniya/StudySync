import { buildDigestCommitMessage } from '../github/commits';
import { uploadFilesToGitHub } from '../github/uploader';
import { computeContentHash, getLocalDateKey } from '../shared/utils';
import type { DailyDigestRecord } from '../shared/types';
import { getAllActivities, getDigest, putDigest } from '../storage/indexeddb';
import { getAuthCredentials, getSettings, updateSettings } from '../storage/settings';
import { generateDailyDigestMarkdown } from './markdown-generator';

export interface DigestRunResult {
  generated: boolean;
  skippedReason?: string;
  digest?: DailyDigestRecord;
  error?: string;
}

export async function generateAndPublishDailyDigest(
  targetDateKey: string = getLocalDateKey()
): Promise<DigestRunResult> {
  const settings = await getSettings();
  if (settings.sync.paused) {
    return { generated: false, skippedReason: 'Tracking and sync are paused.' };
  }

  const allActivities = await getAllActivities();
  const dayActivities = allActivities.filter((act) => {
    const localKey = getLocalDateKey(new Date(act.createdAt));
    return localKey === targetDateKey;
  });

  if (dayActivities.length === 0) {
    return {
      generated: false,
      skippedReason: `No captured activities found for ${targetDateKey}.`
    };
  }

  const markdown = generateDailyDigestMarkdown(targetDateKey, dayActivities);
  const contentHash = computeContentHash(markdown);

  const existingDigest = await getDigest(targetDateKey);
  if (existingDigest && existingDigest.contentHash === contentHash) {
    return {
      generated: false,
      skippedReason: `Digest for ${targetDateKey} is already up to date.`
    };
  }

  const repoKey = settings.sync.dailyDigestRepo || 'leetcode';
  const targetRepo = settings.repos[repoKey];
  if (!targetRepo?.owner || !targetRepo?.name) {
    return {
      generated: false,
      error: `Target repository for daily digests (${repoKey}) is not configured.`
    };
  }

  const auth = await getAuthCredentials();
  if (!auth.token || auth.tokenStatus !== 'valid') {
    return {
      generated: false,
      error: 'GitHub token is missing or invalid; cannot publish daily digest.'
    };
  }

  const filePath = `Daily-Digests/${targetDateKey}.md`;
  try {
    const upload = await uploadFilesToGitHub({
      token: auth.token,
      owner: targetRepo.owner,
      repo: targetRepo.name,
      branch: targetRepo.branch || 'main',
      files: [{ path: filePath, content: markdown }],
      commitMessage: buildDigestCommitMessage(targetDateKey)
    });

    const record: DailyDigestRecord = {
      dateKey: targetDateKey,
      repoOwner: targetRepo.owner,
      repoName: targetRepo.name,
      branch: targetRepo.branch || 'main',
      filePath,
      htmlUrl: upload.primaryFileUrl,
      commitSha: upload.commitSha,
      activityIds: dayActivities.map((a) => a.id),
      contentHash,
      generatedAt: upload.uploadedAt
    };

    await putDigest(record);
    await updateSettings((s) => ({
      ...s,
      sync: {
        ...s.sync,
        lastDigestDate: targetDateKey,
        lastSyncAt: upload.uploadedAt
      }
    }));

    return { generated: true, digest: record };
  } catch (err) {
    return {
      generated: false,
      error: err instanceof Error ? err.message : 'Failed to upload daily digest.'
    };
  }
}
