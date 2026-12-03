import { generateAndPublishDailyDigest } from '../core/daily-digest';
import { processPendingQueue } from '../core/queue-manager';
import { getLocalDateKey } from '../shared/utils';
import type { PopupStateSnapshot } from '../shared/types';
import type { DashboardDataSnapshot } from '../shared/types/messages';
import {
  getAllActivities,
  getAllDigests,
  getAllQueueItems
} from '../storage/indexeddb';
import { getAuthCredentials, getSettings } from '../storage/settings';

export async function buildPopupSnapshot(): Promise<PopupStateSnapshot> {
  const [auth, settings, activities, queue] = await Promise.all([
    getAuthCredentials(),
    getSettings(),
    getAllActivities(),
    getAllQueueItems()
  ]);

  const todayKey = getLocalDateKey();
  const todayCount = activities.filter(
    (a) => getLocalDateKey(new Date(a.createdAt)) === todayKey
  ).length;

  const pendingCount = queue.filter((q) => q.status === 'pending' || q.status === 'processing').length;
  const failedCount = queue.filter((q) => q.status === 'failed').length;
  const recentLeetCode = activities
    .filter((a) => a.platform === 'leetcode')
    .slice(0, 4);

  return {
    auth: {
      connected: Boolean(auth.token && auth.tokenStatus === 'valid'),
      username: auth.username || undefined,
      tokenStatus: auth.tokenStatus
    },
    settings,
    todayCount,
    pendingCount,
    failedCount,
    lastSyncAt: settings.sync.lastSyncAt,
    recentLeetCode
  };
}

export async function buildDashboardSnapshot(): Promise<DashboardDataSnapshot> {
  const [auth, settings, activities, queue, digests] = await Promise.all([
    getAuthCredentials(),
    getSettings(),
    getAllActivities(),
    getAllQueueItems(),
    getAllDigests()
  ]);

  return {
    auth: {
      hasToken: Boolean(auth.token),
      username: auth.username,
      avatarUrl: auth.avatarUrl,
      name: auth.name,
      validatedAt: auth.validatedAt,
      tokenStatus: auth.tokenStatus
    },
    settings,
    activities,
    queue,
    digests
  };
}

export async function runManualSyncNow(): Promise<{
  queueResult: { attempted: number; succeeded: number; failed: number };
  digestResult: { generated: boolean; skippedReason?: string; error?: string };
}> {
  const queueResult = await processPendingQueue({ forceAll: true });
  const settings = await getSettings();
  let digestResult: { generated: boolean; skippedReason?: string; error?: string } = {
    generated: false,
    skippedReason: 'Daily digest is disabled.'
  };

  if (settings.sync.dailyDigestEnabled && !settings.sync.paused) {
    digestResult = await generateAndPublishDailyDigest(getLocalDateKey());
  }

  return { queueResult, digestResult };
}
