import { buildCommitMessage } from '../github/commits';
import {
  computeContentHash,
  generateId,
  isUrlOrTitleExcluded
} from '../shared/utils';
import type {
  ActivityRecord,
  FileUploadSpec,
  LeetCodeSubmission,
  QueueItem,
  SessionDraft
} from '../shared/types';
import type { PublishSessionResponse } from '../shared/types/messages';
import { putActivity } from '../storage/indexeddb';
import { deleteSessionDraft, getSettings } from '../storage/settings';
import {
  isDuplicateContentForPath,
  isSubmissionAlreadyProcessed,
  markSubmissionProcessed
} from './deduplication';
import { generateLeetCodeReadme } from './markdown-generator';
import { enqueueUpload, processQueueItem } from './queue-manager';

export interface LeetCodeProcessResult {
  status: 'published' | 'queued' | 'duplicate' | 'skipped' | 'failed';
  activity?: ActivityRecord;
  error?: string;
}

export async function handleAcceptedLeetCodeSubmission(
  submission: LeetCodeSubmission
): Promise<LeetCodeProcessResult> {
  const settings = await getSettings();

  if (settings.sync.paused) {
    return { status: 'skipped', error: 'StudySync tracking is paused.' };
  }
  if (!settings.platforms.leetcode.enabled) {
    return { status: 'skipped', error: 'LeetCode integration is disabled.' };
  }
  if (submission.status !== 'Accepted') {
    return { status: 'skipped', error: 'Only Accepted submissions are saved.' };
  }
  if (!submission.code || !submission.code.trim()) {
    return { status: 'failed', error: 'Submitted source code was empty.' };
  }

  if (
    isUrlOrTitleExcluded(
      submission.problemUrl,
      submission.problemTitle,
      settings.privacy.excludedConversationPatterns
    )
  ) {
    return { status: 'skipped', error: 'Problem matches privacy exclusion filter.' };
  }

  const alreadyDone = await isSubmissionAlreadyProcessed(submission);
  if (alreadyDone) {
    return { status: 'duplicate' };
  }

  const repo = settings.repos.leetcode;
  if (!repo.owner || !repo.name) {
    return {
      status: 'failed',
      error: 'LeetCode destination repository is not configured.'
    };
  }

  const { markdown, category, codeFilePath, readmeFilePath } = generateLeetCodeReadme(submission);
  const contentHash = computeContentHash(`${submission.code}\n---\n${markdown}`);

  const activityId = generateId('lc');
  const now = new Date().toISOString();
  const commitMessage = buildCommitMessage('leetcode', submission.problemTitle);

  const activity: ActivityRecord = {
    id: activityId,
    platform: 'leetcode',
    title: submission.problemNumber
      ? `${submission.problemNumber}. ${submission.problemTitle}`
      : submission.problemTitle,
    category,
    repoOwner: repo.owner,
    repoName: repo.name,
    branch: repo.branch || 'main',
    filePath: readmeFilePath,
    codeFilePath,
    commitMessage,
    status: 'pending',
    createdAt: submission.submissionTimestamp || now,
    updatedAt: now,
    submissionId: submission.submissionId,
    contentHash,
    sourceUrl: submission.problemUrl,
    retryCount: 0,
    metadata: {
      difficulty: submission.difficulty,
      language: submission.language,
      runtime: submission.runtime,
      memory: submission.memory,
      problemNumber: submission.problemNumber,
      tags: submission.topicTags
    }
  };

  await putActivity(activity);
  await markSubmissionProcessed(submission, activityId);

  const files: FileUploadSpec[] = [
    { path: readmeFilePath, content: markdown },
    { path: codeFilePath, content: submission.code }
  ];

  const queueItem: QueueItem = {
    id: generateId('q'),
    activityId,
    platform: 'leetcode',
    repoOwner: repo.owner,
    repoName: repo.name,
    branch: repo.branch || 'main',
    files,
    commitMessage,
    status: 'pending',
    retryCount: 0,
    nextRetryAt: now,
    createdAt: now
  };

  await enqueueUpload(queueItem);

  if (!settings.platforms.leetcode.autoPublish) {
    return { status: 'queued', activity };
  }

  const uploadRes = await processQueueItem(queueItem);
  if (uploadRes.ok) {
    const updated: ActivityRecord = {
      ...activity,
      status: 'synced',
      commitSha: uploadRes.commitSha,
      htmlUrl: uploadRes.htmlUrl,
      syncedAt: new Date().toISOString()
    };
    return { status: 'published', activity: updated };
  }

  return {
    status: 'queued',
    activity: { ...activity, status: 'failed', lastError: uploadRes.error },
    error: uploadRes.error
  };
}

export async function publishConfirmedSessionDraft(
  draft: SessionDraft
): Promise<PublishSessionResponse> {
  const settings = await getSettings();
  const repo = settings.repos[draft.platform];

  if (!repo?.owner || !repo?.name) {
    return {
      ok: false,
      error: `Destination repository for ${draft.platform} is not configured.`
    };
  }

  const contentHash = computeContentHash(draft.markdown);
  const duplicate = await isDuplicateContentForPath(
    repo.owner,
    repo.name,
    draft.filePath,
    contentHash
  );

  if (duplicate) {
    return {
      ok: false,
      error: 'Identical content for this file path has already been published to GitHub.'
    };
  }

  const activityId = generateId(draft.platform === 'chatgpt' ? 'cg' : 'gm');
  const now = new Date().toISOString();
  const commitMessage = buildCommitMessage(draft.platform, draft.title);

  const activity: ActivityRecord = {
    id: activityId,
    platform: draft.platform,
    title: draft.title,
    category: draft.category,
    repoOwner: repo.owner,
    repoName: repo.name,
    branch: repo.branch || 'main',
    filePath: draft.filePath,
    commitMessage,
    status: 'pending',
    createdAt: now,
    updatedAt: now,
    contentHash,
    sourceUrl: draft.extracted.sourceUrl,
    retryCount: 0,
    metadata: {
      tags: draft.tags
    }
  };

  await putActivity(activity);

  const queueItem: QueueItem = {
    id: generateId('q'),
    activityId,
    platform: draft.platform,
    repoOwner: repo.owner,
    repoName: repo.name,
    branch: repo.branch || 'main',
    files: [{ path: draft.filePath, content: draft.markdown }],
    commitMessage,
    status: 'pending',
    retryCount: 0,
    nextRetryAt: now,
    createdAt: now
  };

  await enqueueUpload(queueItem);

  const uploadRes = await processQueueItem(queueItem);
  if (uploadRes.ok) {
    await deleteSessionDraft(draft.draftId);
    const syncedAt = new Date().toISOString();
    const syncedActivity: ActivityRecord = {
      ...activity,
      status: 'synced',
      commitSha: uploadRes.commitSha || '',
      htmlUrl: uploadRes.htmlUrl || '',
      syncedAt
    };

    return {
      ok: true,
      activity: syncedActivity,
      repoFullName: `${repo.owner}/${repo.name}`,
      filePath: draft.filePath,
      commitSha: uploadRes.commitSha || '',
      htmlUrl: uploadRes.htmlUrl || '',
      uploadedAt: syncedAt
    };
  }

  return {
    ok: false,
    error: uploadRes.error || 'Upload failed and was retained in the local retry queue.',
    queued: true
  };
}
