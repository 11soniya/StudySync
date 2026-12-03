import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  ExternalLink,
  LayoutDashboard,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Settings2,
  ShieldAlert
} from 'lucide-react';
import { PlatformBadge, StatusPill } from '../shared/components/Badges';
import { StudySyncLogo } from '../shared/components/Logo';
import type {
  LeetCodePageStatus,
  PlatformId,
  PopupStateSnapshot
} from '../shared/types';
import {
  formatRelativeTime,
  resolveFileExtension
} from '../shared/utils';
import {
  clearLeetCodeRecovery,
  getLeetCodeRecovery,
  type LeetCodeRecoveryPayload
} from '../storage/settings';

type ActiveSite = PlatformId | 'other';

function detectSiteFromUrl(url?: string): ActiveSite {
  if (!url) return 'other';
  if (/^https:\/\/leetcode\.com\//i.test(url)) return 'leetcode';
  if (/^https:\/\/(chatgpt\.com|chat\.openai\.com)\//i.test(url)) return 'chatgpt';
  if (/^https:\/\/gemini\.google\.com\//i.test(url)) return 'gemini';
  return 'other';
}

export const PopupApp: React.FC = () => {
  const [snapshot, setSnapshot] = useState<PopupStateSnapshot | null>(null);
  const [activeTabId, setActiveTabId] = useState<number | undefined>();
  const [activeSite, setActiveSite] = useState<ActiveSite>('other');
  const [lcStatus, setLcStatus] = useState<LeetCodePageStatus | null>(null);
  const [recovery, setRecovery] = useState<LeetCodeRecoveryPayload | null>(null);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryLang, setRecoveryLang] = useState('Python 3');
  const [showRecoveryForm, setShowRecoveryForm] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadState = async () => {
    const [snap, rec] = await Promise.all([
      chrome.runtime.sendMessage({ type: 'GET_POPUP_SNAPSHOT' }) as Promise<PopupStateSnapshot>,
      getLeetCodeRecovery()
    ]);
    setSnapshot(snap);
    setRecovery(rec);
    if (rec?.language) setRecoveryLang(rec.language);

    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];
    setActiveTabId(tab?.id);
    const site = detectSiteFromUrl(tab?.url);
    setActiveSite(site);

    if (site === 'leetcode' && tab?.id) {
      try {
        const pageStatus = (await chrome.tabs.sendMessage(tab.id, {
          type: 'GET_LEETCODE_PAGE_STATUS'
        })) as LeetCodePageStatus;
        setLcStatus(pageStatus);
      } catch {
        setLcStatus(null);
      }
    }
  };

  useEffect(() => {
    void loadState();
  }, []);

  const handleTogglePause = async () => {
    if (!snapshot) return;
    setBusyAction('pause');
    try {
      await chrome.runtime.sendMessage({
        type: 'TOGGLE_PAUSE',
        paused: !snapshot.settings.sync.paused
      });
      await loadState();
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncNow = async () => {
    setBusyAction('sync');
    setFeedback(null);
    try {
      const res = (await chrome.runtime.sendMessage({ type: 'SYNC_NOW' })) as {
        queueResult: { attempted: number; succeeded: number; failed: number };
      };
      setFeedback({
        type: res.queueResult.failed > 0 ? 'err' : 'ok',
        text:
          res.queueResult.attempted === 0
            ? 'All captured activities are already synced.'
            : `Synced ${res.queueResult.succeeded}/${res.queueResult.attempted} queued item(s).`
      });
      await loadState();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Sync failed'
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleBackupSaveSession = async () => {
    if (!activeTabId) return;
    setBusyAction('save-session');
    setFeedback(null);
    try {
      const res = (await chrome.tabs.sendMessage(activeTabId, {
        type: 'TRIGGER_POPUP_SAVE_SESSION'
      })) as { ok?: boolean };
      if (res?.ok) {
        window.close();
      } else {
        setFeedback({
          type: 'err',
          text: 'No accessible conversation found on this tab.'
        });
      }
    } catch {
      setFeedback({
        type: 'err',
        text: 'Reload the active ChatGPT/Gemini tab and try again.'
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitManualRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recovery || !recoveryCode.trim()) return;
    setBusyAction('recovery');
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'LEETCODE_MANUAL_RECOVERY_SUBMIT',
        submission: {
          platform: 'leetcode',
          problemTitle: recovery.problemTitle,
          problemNumber: recovery.problemNumber,
          problemSlug: recovery.problemSlug,
          problemUrl: recovery.problemUrl,
          difficulty: recovery.difficulty,
          topicTags: [],
          language: recoveryLang,
          fileExtension: resolveFileExtension(recoveryLang),
          code: recoveryCode,
          submissionId: recovery.submissionId,
          submissionTimestamp: recovery.createdAt,
          status: 'Accepted'
        }
      })) as { status?: string; error?: string };

      setShowRecoveryForm(false);
      setRecoveryCode('');
      setFeedback({
        type: res.status === 'published' ? 'ok' : 'err',
        text:
          res.status === 'published'
            ? 'Recovered solution saved to GitHub.'
            : res.error || 'Queued locally for GitHub retry.'
      });
      await loadState();
    } finally {
      setBusyAction(null);
    }
  };

  const openPage = (path: string) => {
    void chrome.tabs.create({ url: chrome.runtime.getURL(path) });
  };

  if (!snapshot) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[300px] text-zinc-400 text-sm gap-2">
        <Loader2 size={16} className="animate-spin text-violet-400" />
        Loading StudySync...
      </div>
    );
  }

  const { auth, settings, todayCount, pendingCount, failedCount, lastSyncAt, recentLeetCode } =
    snapshot;
  const paused = settings.sync.paused;

  const siteIntegrationEnabled =
    activeSite === 'other' ? false : settings.platforms[activeSite].enabled;

  return (
    <div className="p-4 space-y-3.5 bg-[#0b0d12]">
      {/* Header */}
      <div className="flex items-center justify-between">
        <StudySyncLogo size="sm" />
        {auth.connected ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />@{auth.username}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => openPage('onboarding/index.html')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition"
          >
            <Settings2 size={12} />
            Connect GitHub
          </button>
        )}
      </div>

      {/* Onboarding CTA if incomplete */}
      {!settings.onboardingCompleted && (
        <div className="rounded-xl p-3 bg-violet-500/10 border border-violet-500/30 flex items-center justify-between gap-2">
          <div className="text-xs text-violet-200">
            Complete initial setup to configure your 3 GitHub repositories.
          </div>
          <button
            type="button"
            onClick={() => openPage('onboarding/index.html')}
            className="ss-btn-primary px-2.5 py-1.5 rounded-lg text-xs font-semibold shrink-0"
          >
            Setup
          </button>
        </div>
      )}

      {/* Manual Recovery Alert for LeetCode */}
      {recovery && (
        <div className="rounded-xl p-3 bg-amber-500/10 border border-amber-500/30 space-y-2">
          <div className="flex items-start gap-2 text-xs text-amber-200">
            <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
            <div>
              <div className="font-semibold">Manual Recovery: {recovery.problemTitle}</div>
              <div className="text-[11px] text-amber-200/80 mt-0.5">{recovery.reason}</div>
            </div>
          </div>

          {!showRecoveryForm ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowRecoveryForm(true)}
                className="px-2.5 py-1 rounded-lg bg-amber-500 text-black text-xs font-semibold hover:bg-amber-400 transition"
              >
                Paste Accepted Code
              </button>
              <button
                type="button"
                onClick={async () => {
                  await clearLeetCodeRecovery();
                  setRecovery(null);
                }}
                className="px-2.5 py-1 rounded-lg bg-zinc-800 text-zinc-300 text-xs hover:bg-zinc-700"
              >
                Dismiss
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmitManualRecovery} className="space-y-2">
              <input
                type="text"
                value={recoveryLang}
                onChange={(e) => setRecoveryLang(e.target.value)}
                placeholder="Language (e.g. C++, Python 3)"
                className="w-full rounded-lg bg-[#0b0d12] border border-white/10 px-2.5 py-1 text-xs text-white"
              />
              <textarea
                rows={4}
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value)}
                placeholder="Paste your exact accepted code from LeetCode submission details..."
                className="w-full rounded-lg bg-[#0b0d12] border border-white/10 px-2.5 py-1.5 text-xs font-mono text-white"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busyAction === 'recovery' || !recoveryCode.trim()}
                  className="ss-btn-primary px-3 py-1 rounded-lg text-xs font-semibold"
                >
                  Save to GitHub
                </button>
                <button
                  type="button"
                  onClick={() => setShowRecoveryForm(false)}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 text-zinc-300 text-xs"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Current Website Card */}
      <div className="ss-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] uppercase tracking-wider text-zinc-400 font-medium">
            Current Website
          </span>
          {activeSite !== 'other' ? (
            <PlatformBadge platform={activeSite} />
          ) : (
            <span className="text-xs text-zinc-400">Inactive Site</span>
          )}
        </div>

        {activeSite === 'other' && (
          <p className="text-xs text-zinc-400">
            Open <strong>LeetCode</strong>, <strong>ChatGPT</strong>, or{' '}
            <strong>Google Gemini</strong> to track study sessions.
          </p>
        )}

        {activeSite !== 'other' && (
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300">Integration Status</span>
            <span
              className={`font-medium ${
                paused
                  ? 'text-amber-300'
                  : siteIntegrationEnabled
                    ? 'text-emerald-300'
                    : 'text-zinc-400'
              }`}
            >
              {paused ? 'Paused' : siteIntegrationEnabled ? 'Active' : 'Disabled'}
            </span>
          </div>
        )}

        {/* ChatGPT / Gemini Backup Save Session Button */}
        {(activeSite === 'chatgpt' || activeSite === 'gemini') && (
          <button
            type="button"
            disabled={paused || !siteIntegrationEnabled || busyAction === 'save-session'}
            onClick={handleBackupSaveSession}
            className="ss-btn-primary w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2"
          >
            {busyAction === 'save-session' ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <BookmarkPlus size={14} />
            )}
            Save Session (Backup Trigger)
          </button>
        )}

        {/* LeetCode Live Status */}
        {activeSite === 'leetcode' && (
          <div className="pt-1 border-t border-white/5 space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Problem</span>
              <span className="text-zinc-100 font-medium truncate max-w-[220px]">
                {lcStatus?.onProblemPage
                  ? `${lcStatus.problemNumber ? `${lcStatus.problemNumber}. ` : ''}${lcStatus.problemTitle}`
                  : 'Browse a problem to track'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Detector</span>
              <span className="text-violet-300 capitalize">
                {lcStatus?.detectorState?.replace('_', ' ') || 'Watching'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Auto-Publish</span>
              <span className="text-zinc-200">
                {settings.platforms.leetcode.autoPublish ? 'Enabled' : 'Queue only'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-3 gap-2">
        <div className="ss-card p-2.5 text-center">
          <div className="text-lg font-bold text-white">{todayCount}</div>
          <div className="text-[11px] text-zinc-400">Today</div>
        </div>
        <div className="ss-card p-2.5 text-center">
          <div className="text-lg font-bold text-amber-300">{pendingCount + failedCount}</div>
          <div className="text-[11px] text-zinc-400">Pending</div>
        </div>
        <div className="ss-card p-2.5 text-center">
          <div className="text-xs font-semibold text-zinc-200 mt-1 truncate">
            {formatRelativeTime(lastSyncAt)}
          </div>
          <div className="text-[11px] text-zinc-400 mt-0.5">Last Sync</div>
        </div>
      </div>

      {/* Recent LeetCode Accepted Submissions when on LeetCode */}
      {activeSite === 'leetcode' && recentLeetCode.length > 0 && (
        <div className="ss-card p-3 space-y-2">
          <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-medium">
            Recent Accepted Solutions
          </div>
          <div className="space-y-1.5">
            {recentLeetCode.slice(0, 3).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 text-xs py-1 border-b border-white/5 last:border-none"
              >
                <span className="truncate text-zinc-200">{item.title}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <StatusPill status={item.status} />
                  {item.htmlUrl && (
                    <a
                      href={item.htmlUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-violet-400 hover:text-violet-300"
                    >
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-xl px-3 py-2 text-xs flex items-center gap-2 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          {feedback.type === 'ok' ? <CheckCircle2 size={14} /> : <ShieldAlert size={14} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Action Controls */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handleTogglePause}
          disabled={busyAction === 'pause'}
          className="px-3 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 flex items-center justify-center gap-1.5 transition"
        >
          {paused ? <Play size={13} className="text-emerald-400" /> : <Pause size={13} className="text-amber-400" />}
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button
          type="button"
          onClick={handleSyncNow}
          disabled={busyAction === 'sync'}
          className="px-3 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 flex items-center justify-center gap-1.5 transition"
        >
          <RefreshCw size={13} className={busyAction === 'sync' ? 'animate-spin text-violet-400' : 'text-violet-400'} />
          Sync Now
        </button>
      </div>

      <button
        type="button"
        onClick={() => openPage('dashboard/index.html')}
        className="w-full py-2.5 px-3 rounded-xl text-xs font-semibold bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border border-violet-500/30 flex items-center justify-center gap-2 transition"
      >
        <LayoutDashboard size={14} />
        Open Dashboard
      </button>
    </div>
  );
};
