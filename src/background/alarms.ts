import { generateAndPublishDailyDigest } from '../core/daily-digest';
import { processPendingQueue } from '../core/queue-manager';
import { ALARM_NAMES } from '../shared/constants';
import { getLocalDateKey } from '../shared/utils';
import { getSettings } from '../storage/settings';

function computeNextDailyDigestWhen(hhmm: string): number {
  const [rawH, rawM] = (hhmm || '21:00').split(':').map(Number);
  const hours = Number.isFinite(rawH) ? Math.min(23, Math.max(0, rawH)) : 21;
  const mins = Number.isFinite(rawM) ? Math.min(59, Math.max(0, rawM)) : 0;

  const now = new Date();
  const target = new Date(now);
  target.setHours(hours, mins, 0, 0);

  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

export async function configureAlarms(): Promise<void> {
  const settings = await getSettings();

  await chrome.alarms.create(ALARM_NAMES.RETRY_QUEUE, {
    periodInMinutes: 15
  });

  if (settings.sync.dailyDigestEnabled && !settings.sync.paused) {
    await chrome.alarms.create(ALARM_NAMES.DAILY_DIGEST, {
      when: computeNextDailyDigestWhen(settings.sync.dailyDigestTime),
      periodInMinutes: 24 * 60
    });
  } else {
    await chrome.alarms.clear(ALARM_NAMES.DAILY_DIGEST);
  }
}

export async function handleAlarmFired(alarm: chrome.alarms.Alarm): Promise<void> {
  const settings = await getSettings();
  if (settings.sync.paused) return;

  if (alarm.name === ALARM_NAMES.RETRY_QUEUE) {
    if (settings.sync.autoRetry) {
      await processPendingQueue({ forceAll: false });
    }
    return;
  }

  if (alarm.name === ALARM_NAMES.DAILY_DIGEST) {
    if (settings.sync.dailyDigestEnabled) {
      await generateAndPublishDailyDigest(getLocalDateKey());
      if (settings.sync.autoRetry) {
        await processPendingQueue({ forceAll: true });
      }
    }
  }
}
