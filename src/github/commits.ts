import type { PlatformId } from '../shared/types';

export function buildCommitMessage(
  platform: PlatformId,
  title: string,
  isUpdate = false
): string {
  const cleanTitle = title.replace(/\s+/g, ' ').trim() || 'Untitled';
  switch (platform) {
    case 'leetcode':
      return `${isUpdate ? 'Update' : 'Add'}: ${cleanTitle} accepted solution`;
    case 'chatgpt':
      return `Study: ${cleanTitle}`;
    case 'gemini':
      return `Research: ${cleanTitle}`;
  }
}

export function buildDigestCommitMessage(dateKey: string): string {
  return `Digest: Daily learning digest for ${dateKey}`;
}
