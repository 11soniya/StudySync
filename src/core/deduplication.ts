import { computeContentHash } from '../shared/utils';
import type { LeetCodeSubmission } from '../shared/types';
import {
  getAllActivities,
  getProcessedSubmission,
  putProcessedSubmission
} from '../storage/indexeddb';

export function buildSubmissionKey(submission: Pick<LeetCodeSubmission, 'submissionId' | 'problemSlug' | 'code' | 'language'>): string {
  if (submission.submissionId && submission.submissionId.trim()) {
    return `lc_sub_${submission.submissionId.trim()}`;
  }
  const codeHash = computeContentHash(`${submission.problemSlug}:${submission.language}:${submission.code.trim()}`);
  return `lc_hash_${submission.problemSlug}_${codeHash}`;
}

export async function isSubmissionAlreadyProcessed(submission: LeetCodeSubmission): Promise<boolean> {
  const primaryKey = buildSubmissionKey(submission);
  const byPrimary = await getProcessedSubmission(primaryKey);
  if (byPrimary) return true;

  // Also guard by slug + normalized code hash in case submissionId was missing on one capture
  const codeHash = computeContentHash(`${submission.problemSlug}:${submission.language}:${submission.code.trim()}`);
  const fallbackKey = `lc_hash_${submission.problemSlug}_${codeHash}`;
  const byHash = await getProcessedSubmission(fallbackKey);
  return Boolean(byHash);
}

export async function markSubmissionProcessed(
  submission: LeetCodeSubmission,
  activityId: string
): Promise<void> {
  const codeHash = computeContentHash(`${submission.problemSlug}:${submission.language}:${submission.code.trim()}`);
  const now = new Date().toISOString();

  if (submission.submissionId && submission.submissionId.trim()) {
    await putProcessedSubmission({
      submissionKey: `lc_sub_${submission.submissionId.trim()}`,
      submissionId: submission.submissionId.trim(),
      problemSlug: submission.problemSlug,
      contentHash: codeHash,
      activityId,
      processedAt: now
    });
  }

  await putProcessedSubmission({
    submissionKey: `lc_hash_${submission.problemSlug}_${codeHash}`,
    submissionId: submission.submissionId,
    problemSlug: submission.problemSlug,
    contentHash: codeHash,
    activityId,
    processedAt: now
  });
}

export async function isDuplicateContentForPath(
  repoOwner: string,
  repoName: string,
  filePath: string,
  contentHash: string
): Promise<boolean> {
  const all = await getAllActivities();
  return all.some(
    (act) =>
      act.status === 'synced' &&
      act.repoOwner === repoOwner &&
      act.repoName === repoName &&
      act.filePath === filePath &&
      act.contentHash === contentHash
  );
}
