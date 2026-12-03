import {
  handleAcceptedLeetCodeSubmission,
  publishConfirmedSessionDraft
} from '../core/activity-engine';
import { generateAndPublishDailyDigest } from '../core/daily-digest';
import { generateStudySessionMarkdown } from '../core/markdown-generator';
import { processPendingQueue, retryActivityById } from '../core/queue-manager';
import { generateId, getLocalDateKey, isUrlOrTitleExcluded } from '../shared/utils';
import type { SessionDraft } from '../shared/types';
import type { ExtensionMessage, PlatformStateResponse } from '../shared/types/messages';
import {
  clearAllActivities,
  clearQueueItems,
  getAllActivities
} from '../storage/indexeddb';
import {
  clearLeetCodeRecovery,
  getAuthCredentials,
  getSettings,
  saveLeetCodeRecovery,
  saveSessionDraft,
  saveSettings,
  updateSettings
} from '../storage/settings';
import { configureAlarms, handleAlarmFired } from './alarms';
import {
  connectWithGitHubToken,
  disconnectGitHubAccount,
  fetchUserRepositories,
  showNotification,
  verifyRepositoryConnection
} from './github-worker';
import {
  isAllowedPlatformSender,
  isTrustedExtensionSender
} from './security';
import {
  buildDashboardSnapshot,
  buildPopupSnapshot,
  runManualSyncNow
} from './sync-manager';

chrome.runtime.onInstalled.addListener(async (details) => {
  await configureAlarms();

  if (details.reason === 'install') {
    const settings = await getSettings();
    if (!settings.onboardingCompleted) {
      await chrome.tabs.create({
        url: chrome.runtime.getURL('onboarding/index.html')
      });
    }
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await configureAlarms();
  const settings = await getSettings();
  if (!settings.sync.paused && settings.sync.autoRetry) {
    await processPendingQueue({ forceAll: false });
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  void handleAlarmFired(alarm);
});

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, sender, sendResponse) => {
    void (async () => {
      try {
        if (!sender || sender.id !== chrome.runtime.id) {
          sendResponse({ ok: false, error: 'Unauthorized sender.' });
          return;
        }

        // 1. Safe messages callable by platform content scripts (origin-checked per platform)
        if (message.type === 'GET_PLATFORM_STATE') {
          if (!isAllowedPlatformSender(sender, message.platform)) {
            sendResponse({ ok: false, error: 'Unauthorized platform origin.' });
            return;
          }
          const [settings, auth] = await Promise.all([getSettings(), getAuthCredentials()]);
          const platformCfg = settings.platforms[message.platform];
          const resp: PlatformStateResponse = {
            enabled: platformCfg.enabled,
            autoPublish:
              message.platform === 'leetcode'
                ? settings.platforms.leetcode.autoPublish
                : undefined,
            paused: settings.sync.paused,
            githubConnected: Boolean(auth.token && auth.tokenStatus === 'valid')
          };
          sendResponse(resp);
          return;
        }

        if (message.type === 'LEETCODE_SUBMISSION_ACCEPTED') {
          if (!isAllowedPlatformSender(sender, 'leetcode')) {
            sendResponse({ ok: false, error: 'Unauthorized LeetCode message origin.' });
            return;
          }
          const result = await handleAcceptedLeetCodeSubmission(message.submission);
          if (result.status === 'published') {
            await clearLeetCodeRecovery();
            await showNotification(
              'StudySync — LeetCode',
              `Accepted solution saved to GitHub. (${message.submission.problemTitle})`
            );
          } else if (result.status === 'queued') {
            await clearLeetCodeRecovery();
            await showNotification(
              'StudySync — Queued',
              `Accepted solution captured locally and queued for GitHub upload.${result.error ? ` (${result.error})` : ''}`
            );
          } else if (result.status === 'failed') {
            await showNotification(
              'StudySync — LeetCode Error',
              result.error || 'Could not process Accepted submission.'
            );
          }
          sendResponse(result);
          return;
        }

        if (message.type === 'LEETCODE_EXTRACTION_FAILED') {
          if (!isAllowedPlatformSender(sender, 'leetcode')) {
            sendResponse({ ok: false, error: 'Unauthorized LeetCode message origin.' });
            return;
          }
          await saveLeetCodeRecovery({
            id: generateId('rec'),
            reason: message.reason,
            problemTitle: message.problemTitle,
            problemNumber: message.problemNumber,
            problemSlug: message.problemSlug,
            problemUrl: message.problemUrl,
            difficulty: message.difficulty,
            language: message.language,
            submissionId: message.submissionId,
            createdAt: new Date().toISOString()
          });
          await showNotification(
            'StudySync — Manual Recovery Needed',
            `Accepted submission detected for "${message.problemTitle}", but exact submitted code could not be verified from DOM. Open StudySync popup for manual recovery.`
          );
          sendResponse({ ok: true });
          return;
        }

        if (message.type === 'OPEN_SESSION_PREVIEW') {
          if (!isAllowedPlatformSender(sender, message.extracted.platform)) {
            sendResponse({ ok: false, error: 'Unauthorized session origin.' });
            return;
          }
          const settings = await getSettings();
          if (settings.sync.paused) {
            sendResponse({ ok: false, error: 'StudySync tracking is currently paused.' });
            return;
          }
          const platformSettings = settings.platforms[message.extracted.platform];
          if (!platformSettings.enabled) {
            sendResponse({
              ok: false,
              error: `${message.extracted.platform} integration is disabled in Settings.`
            });
            return;
          }
          if (
            isUrlOrTitleExcluded(
              message.extracted.sourceUrl,
              message.extracted.title,
              settings.privacy.excludedConversationPatterns
            )
          ) {
            sendResponse({
              ok: false,
              error: 'This conversation matches a configured privacy exclusion pattern.'
            });
            return;
          }

          const generated = generateStudySessionMarkdown(message.extracted, {
            categoryOverride: undefined,
            includeTimestamps: platformSettings.includeTimestamps
          });

          const draft: SessionDraft = {
            draftId: generateId('draft'),
            platform: message.extracted.platform,
            title: generated.title,
            category: generated.category || platformSettings.defaultCategory,
            tags: generated.tags,
            filePath: generated.filePath,
            markdown: generated.markdown,
            extracted: message.extracted,
            createdAt: new Date().toISOString()
          };

          await saveSessionDraft(draft);
          await chrome.tabs.create({
            url: chrome.runtime.getURL(`preview/index.html?draftId=${encodeURIComponent(draft.draftId)}`)
          });
          sendResponse({ ok: true, draftId: draft.draftId });
          return;
        }

        // 2. Trusted extension UI pages ONLY (Popup, Dashboard, Onboarding, Preview)
        if (!isTrustedExtensionSender(sender)) {
          sendResponse({ ok: false, error: 'Unauthorized message origin.' });
          return;
        }

        switch (message.type) {
          case 'GET_POPUP_SNAPSHOT': {
            sendResponse(await buildPopupSnapshot());
            return;
          }

          case 'GET_SETTINGS': {
            sendResponse(await getSettings());
            return;
          }

          case 'SAVE_SETTINGS': {
            const saved = await saveSettings(message.settings);
            await configureAlarms();
            sendResponse({ ok: true, settings: saved });
            return;
          }

          case 'GET_AUTH_INFO': {
            const auth = await getAuthCredentials();
            sendResponse({
              connected: Boolean(auth.token && auth.tokenStatus === 'valid'),
              username: auth.username,
              avatarUrl: auth.avatarUrl,
              name: auth.name,
              validatedAt: auth.validatedAt,
              tokenStatus: auth.tokenStatus
            });
            return;
          }

          case 'CONNECT_GITHUB': {
            sendResponse(await connectWithGitHubToken(message.token));
            return;
          }

          case 'DISCONNECT_GITHUB': {
            await disconnectGitHubAccount();
            sendResponse({ ok: true });
            return;
          }

          case 'LIST_GITHUB_REPOS': {
            sendResponse(await fetchUserRepositories());
            return;
          }

          case 'TEST_REPO_CONNECTION': {
            sendResponse(await verifyRepositoryConnection(message.repo));
            return;
          }

          case 'PUBLISH_SESSION_DRAFT': {
            const res = await publishConfirmedSessionDraft(message.draft);
            if (res.ok) {
              await showNotification(
                `StudySync — ${message.draft.platform === 'chatgpt' ? 'ChatGPT' : 'Gemini'}`,
                `Saved "${message.draft.title}" to GitHub.`
              );
            }
            sendResponse(res);
            return;
          }

          case 'LEETCODE_MANUAL_RECOVERY_SUBMIT': {
            const result = await handleAcceptedLeetCodeSubmission(message.submission);
            if (result.status === 'published') {
              await clearLeetCodeRecovery();
              await showNotification(
                'StudySync — LeetCode',
                `Accepted solution saved to GitHub. (${message.submission.problemTitle})`
              );
            } else if (result.status === 'queued') {
              await clearLeetCodeRecovery();
            }
            sendResponse(result);
            return;
          }

          case 'SYNC_NOW': {
            sendResponse(await runManualSyncNow());
            return;
          }

          case 'RETRY_FAILED_UPLOADS': {
            sendResponse(await processPendingQueue({ forceAll: true }));
            return;
          }

          case 'RETRY_SINGLE_ACTIVITY': {
            sendResponse(await retryActivityById(message.activityId));
            return;
          }

          case 'GENERATE_DAILY_DIGEST_NOW': {
            sendResponse(
              await generateAndPublishDailyDigest(message.dateKey || getLocalDateKey())
            );
            return;
          }

          case 'TOGGLE_PAUSE': {
            const updated = await updateSettings((s) => ({
              ...s,
              sync: { ...s.sync, paused: message.paused }
            }));
            await configureAlarms();
            sendResponse({ ok: true, settings: updated });
            return;
          }

          case 'GET_DASHBOARD_DATA': {
            sendResponse(await buildDashboardSnapshot());
            return;
          }

          case 'CLEAR_PENDING_QUEUE': {
            await clearQueueItems();
            sendResponse({ ok: true });
            return;
          }

          case 'DELETE_ALL_ACTIVITIES': {
            await clearAllActivities();
            await clearLeetCodeRecovery();
            sendResponse({ ok: true });
            return;
          }

          default: {
            // Also handle unknown safely
            const all = await getAllActivities();
            sendResponse({ ok: false, error: `Unsupported action`, count: all.length });
          }
        }
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Unexpected StudySync background error'
        });
      }
    })();

    return true; // keep async response channel open
  }
);
