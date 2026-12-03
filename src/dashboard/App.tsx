import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Github,
  History,
  LayoutGrid,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Sliders,
  Trash2,
  Unplug
} from 'lucide-react';
import { PlatformBadge, StatusPill } from '../shared/components/Badges';
import { StudySyncLogo } from '../shared/components/Logo';
import { RepoConfigCard } from '../shared/components/RepoConfigCard';
import {
  SECURITY_LIMITATION_NOTICE,
  STUDY_CATEGORIES,
  SUGGESTED_REPOS
} from '../shared/constants';
import type {
  GitHubRepoSummary,
  PlatformId,
  StudySyncSettings
} from '../shared/types';
import type { DashboardDataSnapshot } from '../shared/types/messages';
import { formatRelativeTime } from '../shared/utils';

type NavSection =
  | 'overview'
  | 'history'
  | 'repositories'
  | 'platforms'
  | 'sync'
  | 'privacy';

export const DashboardApp: React.FC = () => {
  const [section, setSection] = useState<NavSection>('overview');
  const [data, setData] = useState<DashboardDataSnapshot | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<StudySyncSettings | null>(null);
  const [availableRepos, setAvailableRepos] = useState<GitHubRepoSummary[]>([]);

  // Filters for Activity History
  const [searchQuery, setSearchQuery] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | PlatformId>('all');

  // Auth / Privacy state
  const [newToken, setNewToken] = useState('');
  const [newExclusion, setNewExclusion] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadDashboard = async () => {
    const snap = (await chrome.runtime.sendMessage({
      type: 'GET_DASHBOARD_DATA'
    })) as DashboardDataSnapshot;
    setData(snap);
    setSettingsDraft(snap.settings);

    if (snap.auth.hasToken && snap.auth.tokenStatus === 'valid') {
      const repoRes = (await chrome.runtime.sendMessage({
        type: 'LIST_GITHUB_REPOS'
      })) as { ok: boolean; repos?: GitHubRepoSummary[] };
      if (repoRes.ok && repoRes.repos) {
        setAvailableRepos(repoRes.repos);
      }
    } else {
      setAvailableRepos([]);
    }
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  const stats = useMemo(() => {
    const activities = data?.activities || [];
    return {
      leetcode: activities.filter((a) => a.platform === 'leetcode').length,
      chatgpt: activities.filter((a) => a.platform === 'chatgpt').length,
      gemini: activities.filter((a) => a.platform === 'gemini').length,
      synced: activities.filter((a) => a.status === 'synced').length,
      pending: (data?.queue || []).length
    };
  }, [data]);

  const filteredActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.activities || []).filter((act) => {
      if (platformFilter !== 'all' && act.platform !== platformFilter) return false;
      if (!q) return true;
      return (
        act.title.toLowerCase().includes(q) ||
        act.category.toLowerCase().includes(q) ||
        act.repoName.toLowerCase().includes(q) ||
        act.filePath.toLowerCase().includes(q)
      );
    });
  }, [data, searchQuery, platformFilter]);

  const saveSettingsDraft = async (next: StudySyncSettings, message = 'Settings saved.') => {
    setBusy('save-settings');
    setBanner(null);
    try {
      await chrome.runtime.sendMessage({ type: 'SAVE_SETTINGS', settings: next });
      setBanner({ type: 'ok', text: message });
      await loadDashboard();
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save settings.'
      });
    } finally {
      setBusy(null);
    }
  };

  const handleConnectToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newToken.trim()) return;
    setBusy('connect-token');
    setBanner(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'CONNECT_GITHUB',
        token: newToken.trim()
      })) as { ok: boolean; username?: string; error?: string };

      if (res.ok) {
        setNewToken('');
        setBanner({ type: 'ok', text: `Connected GitHub account @${res.username}.` });
        await loadDashboard();
      } else {
        setBanner({ type: 'err', text: res.error || 'Token validation failed.' });
      }
    } finally {
      setBusy(null);
    }
  };

  const handleSyncNow = async () => {
    setBusy('sync-now');
    setBanner(null);
    try {
      const res = (await chrome.runtime.sendMessage({ type: 'SYNC_NOW' })) as {
        queueResult: { attempted: number; succeeded: number; failed: number };
        digestResult: { generated: boolean; skippedReason?: string; error?: string };
      };
      setBanner({
        type: res.queueResult.failed > 0 || res.digestResult.error ? 'err' : 'ok',
        text: `Queue: ${res.queueResult.succeeded}/${res.queueResult.attempted} synced. Digest: ${
          res.digestResult.generated
            ? 'Published today.'
            : res.digestResult.error || res.digestResult.skippedReason || 'Skipped.'
        }`
      });
      await loadDashboard();
    } finally {
      setBusy(null);
    }
  };

  const handleRetryFailed = async () => {
    setBusy('retry-failed');
    setBanner(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'RETRY_FAILED_UPLOADS'
      })) as { attempted: number; succeeded: number; failed: number };
      setBanner({
        type: res.failed > 0 ? 'err' : 'ok',
        text: `Retried ${res.attempted} item(s): ${res.succeeded} succeeded, ${res.failed} failed.`
      });
      await loadDashboard();
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateDigest = async () => {
    setBusy('digest-now');
    setBanner(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'GENERATE_DAILY_DIGEST_NOW'
      })) as { generated: boolean; skippedReason?: string; error?: string };
      setBanner({
        type: res.error ? 'err' : 'ok',
        text: res.generated
          ? 'Daily Learning Digest published to GitHub.'
          : res.error || res.skippedReason || 'No digest generated.'
      });
      await loadDashboard();
    } finally {
      setBusy(null);
    }
  };

  if (!data || !settingsDraft) {
    return (
      <div className="min-h-screen flex items-center justify-center text-zinc-400 gap-2">
        <Loader2 size={18} className="animate-spin text-violet-400" />
        Loading StudySync Dashboard...
      </div>
    );
  }

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <LayoutGrid size={16} /> },
    { id: 'history', label: 'Activity History', icon: <History size={16} /> },
    { id: 'repositories', label: 'Repository Settings', icon: <FolderGit2 size={16} /> },
    { id: 'platforms', label: 'Platform Settings', icon: <Sliders size={16} /> },
    { id: 'sync', label: 'Synchronization', icon: <CalendarClock size={16} /> },
    { id: 'privacy', label: 'Privacy & Security', icon: <Shield size={16} /> }
  ];

  const failedQueueItems = data.queue.filter((q) => q.status === 'failed');

  return (
    <div className="min-h-screen bg-[#0b0d12] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 border-b lg:border-b-0 lg:border-r border-white/10 bg-[#0d1017] p-5 flex flex-col justify-between shrink-0">
        <div className="space-y-6">
          <StudySyncLogo size="md" />

          <nav className="space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setBanner(null);
                  setSection(item.id);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition ${
                  section === item.id
                    ? 'bg-violet-500/15 text-violet-200 border border-violet-500/30'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5 border border-transparent'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="pt-6 mt-6 border-t border-white/10 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">GitHub</span>
            {data.auth.tokenStatus === 'valid' ? (
              <span className="text-emerald-300 font-medium">@{data.auth.username}</span>
            ) : (
              <span className="text-amber-300 font-medium">Not Connected</span>
            )}
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-400">Last Sync</span>
            <span className="text-zinc-200">{formatRelativeTime(settingsDraft.sync.lastSyncAt)}</span>
          </div>
          <a
            href={chrome.runtime.getURL('onboarding/index.html')}
            className="block text-center py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-white/10 transition"
          >
            Run Setup Wizard
          </a>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 md:p-8 max-w-6xl w-full mx-auto space-y-6">
        {banner && (
          <div
            className={`rounded-xl px-4 py-3 text-xs flex items-center gap-2 border ${
              banner.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
            }`}
          >
            {banner.type === 'ok' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{banner.text}</span>
          </div>
        )}

        {/* OVERVIEW */}
        {section === 'overview' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-white">Overview</h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Real-time summary of captured academic & coding activity in Brave.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={busy === 'sync-now'}
                  className="ss-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw size={14} className={busy === 'sync-now' ? 'animate-spin' : ''} />
                  Sync Now
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="ss-card p-4">
                <div className="text-2xl font-bold text-amber-300">{stats.leetcode}</div>
                <div className="text-xs text-zinc-400 mt-1">LeetCode Solutions</div>
              </div>
              <div className="ss-card p-4">
                <div className="text-2xl font-bold text-emerald-300">{stats.chatgpt}</div>
                <div className="text-xs text-zinc-400 mt-1">ChatGPT Sessions</div>
              </div>
              <div className="ss-card p-4">
                <div className="text-2xl font-bold text-violet-300">{stats.gemini}</div>
                <div className="text-xs text-zinc-400 mt-1">Gemini Sessions</div>
              </div>
              <div className="ss-card p-4">
                <div className="text-2xl font-bold text-white">{stats.synced}</div>
                <div className="text-xs text-zinc-400 mt-1">Successful Uploads</div>
              </div>
              <div className="ss-card p-4">
                <div className="text-2xl font-bold text-rose-300">{stats.pending}</div>
                <div className="text-xs text-zinc-400 mt-1">Pending Queue</div>
              </div>
            </div>

            <div className="ss-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Activity size={16} className="text-violet-400" />
                  Recent Activity
                </h2>
                <button
                  type="button"
                  onClick={() => setSection('history')}
                  className="text-xs text-violet-400 hover:text-violet-300"
                >
                  View All
                </button>
              </div>

              {data.activities.length === 0 ? (
                <div className="py-8 text-center text-xs text-zinc-500">
                  No activities recorded yet. Submit an Accepted LeetCode solution or click Save
                  Session on ChatGPT / Gemini.
                </div>
              ) : (
                <div className="divide-y divide-white/5">
                  {data.activities.slice(0, 8).map((act) => (
                    <div
                      key={act.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <PlatformBadge platform={act.platform} />
                        <div className="min-w-0">
                          <div className="text-zinc-100 font-medium truncate">{act.title}</div>
                          <div className="text-zinc-500 font-mono text-[11px] truncate">
                            {act.repoOwner}/{act.repoName} • {act.filePath}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-zinc-400">
                          {new Date(act.createdAt).toLocaleDateString()}
                        </span>
                        <StatusPill status={act.status} />
                        {act.htmlUrl && (
                          <a
                            href={act.htmlUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-violet-400 hover:text-violet-300"
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ACTIVITY HISTORY */}
        {section === 'history' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-bold text-white">Activity History</h1>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title, category, repo..."
                  className="rounded-xl bg-[#11131b] border border-white/10 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500"
                />
                <select
                  value={platformFilter}
                  onChange={(e) => setPlatformFilter(e.target.value as 'all' | PlatformId)}
                  className="rounded-xl bg-[#11131b] border border-white/10 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-violet-500"
                >
                  <option value="all">All Platforms</option>
                  <option value="leetcode">LeetCode</option>
                  <option value="chatgpt">ChatGPT</option>
                  <option value="gemini">Gemini</option>
                </select>
              </div>
            </div>

            <div className="ss-card overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/10 text-zinc-400 uppercase text-[11px]">
                  <tr>
                    <th className="py-3 px-4">Activity Title</th>
                    <th className="py-3 px-4">Platform</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Repository</th>
                    <th className="py-3 px-4">Sync Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredActivities.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-zinc-500">
                        No matching activity records found.
                      </td>
                    </tr>
                  ) : (
                    filteredActivities.map((act) => (
                      <tr key={act.id} className="hover:bg-white/[0.02]">
                        <td className="py-3 px-4 font-medium text-zinc-100">
                          <div>{act.title}</div>
                          {act.lastError && (
                            <div className="text-[11px] text-rose-400 mt-0.5">{act.lastError}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <PlatformBadge platform={act.platform} />
                        </td>
                        <td className="py-3 px-4 font-mono text-zinc-300">{act.category}</td>
                        <td className="py-3 px-4 text-zinc-400">
                          {new Date(act.createdAt).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 font-mono text-zinc-300">
                          {act.repoOwner}/{act.repoName}
                        </td>
                        <td className="py-3 px-4">
                          <StatusPill status={act.status} />
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          {(act.status === 'failed' || act.status === 'pending') && (
                            <button
                              type="button"
                              onClick={async () => {
                                setBusy(act.id);
                                const r = (await chrome.runtime.sendMessage({
                                  type: 'RETRY_SINGLE_ACTIVITY',
                                  activityId: act.id
                                })) as { ok: boolean; error?: string };
                                setBanner({
                                  type: r.ok ? 'ok' : 'err',
                                  text: r.ok
                                    ? `Synced "${act.title}" to GitHub.`
                                    : r.error || 'Retry failed.'
                                });
                                await loadDashboard();
                                setBusy(null);
                              }}
                              className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 inline-flex items-center gap-1"
                            >
                              <RotateCcw size={12} /> Retry
                            </button>
                          )}
                          {act.htmlUrl && (
                            <a
                              href={act.htmlUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-violet-400 hover:text-violet-300"
                            >
                              GitHub <ExternalLink size={12} />
                            </a>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* REPOSITORY SETTINGS */}
        {section === 'repositories' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-white">Repository Settings</h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Manage GitHub authorization and destination repositories for each platform.
                </p>
              </div>
              <button
                type="button"
                disabled={busy === 'save-settings'}
                onClick={() =>
                  void saveSettingsDraft(settingsDraft, 'Repository settings saved.')
                }
                className="ss-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Save size={14} /> Save Settings
              </button>
            </div>

            <div className="ss-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Github size={20} className="text-white" />
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {data.auth.tokenStatus === 'valid'
                        ? `Connected as @${data.auth.username}`
                        : data.auth.tokenStatus === 'invalid'
                          ? 'GitHub Token Expired / Revoked'
                          : 'GitHub Not Connected'}
                    </div>
                    <div className="text-xs text-zinc-400">
                      Fine-grained PAT (Contents: Read & write, Metadata: Read-only)
                    </div>
                  </div>
                </div>
              </div>

              <form onSubmit={handleConnectToken} className="flex flex-wrap gap-2">
                <input
                  type="password"
                  value={newToken}
                  onChange={(e) => setNewToken(e.target.value)}
                  placeholder="Enter new github_pat_... to connect or rotate token"
                  className="flex-1 min-w-[240px] rounded-xl bg-[#0b0d12] border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
                />
                <button
                  type="submit"
                  disabled={busy === 'connect-token' || !newToken.trim()}
                  className="ss-btn-primary px-4 py-2 rounded-xl text-xs font-semibold"
                >
                  Validate & Update Token
                </button>
              </form>
            </div>

            <RepoConfigCard
              label="LeetCode Repository"
              description="Stores topic-organized solution code and README.md files."
              suggestedName={SUGGESTED_REPOS.leetcode}
              value={settingsDraft.repos.leetcode}
              availableRepos={availableRepos}
              defaultOwner={data.auth.username}
              onChange={(next) =>
                setSettingsDraft({
                  ...settingsDraft,
                  repos: { ...settingsDraft.repos, leetcode: next }
                })
              }
            />

            <RepoConfigCard
              label="ChatGPT Study Repository"
              description="Stores confirmed study notes captured from chatgpt.com."
              suggestedName={SUGGESTED_REPOS.chatgpt}
              value={settingsDraft.repos.chatgpt}
              availableRepos={availableRepos}
              defaultOwner={data.auth.username}
              onChange={(next) =>
                setSettingsDraft({
                  ...settingsDraft,
                  repos: { ...settingsDraft.repos, chatgpt: next }
                })
              }
            />

            <RepoConfigCard
              label="Gemini Research Repository"
              description="Stores confirmed research notes captured from gemini.google.com."
              suggestedName={SUGGESTED_REPOS.gemini}
              value={settingsDraft.repos.gemini}
              availableRepos={availableRepos}
              defaultOwner={data.auth.username}
              onChange={(next) =>
                setSettingsDraft({
                  ...settingsDraft,
                  repos: { ...settingsDraft.repos, gemini: next }
                })
              }
            />
          </div>
        )}

        {/* PLATFORM SETTINGS */}
        {section === 'platforms' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-bold text-white">Platform Settings</h1>
              <button
                type="button"
                disabled={busy === 'save-settings'}
                onClick={() => void saveSettingsDraft(settingsDraft, 'Platform settings saved.')}
                className="ss-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Save size={14} /> Save Settings
              </button>
            </div>

            <div className="ss-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-amber-300">LeetCode Integration</h2>
                  <p className="text-xs text-zinc-400">
                    Detects Accepted verdicts on leetcode.com and extracts submitted source code.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settingsDraft.platforms.leetcode.enabled}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      platforms: {
                        ...settingsDraft.platforms,
                        leetcode: {
                          ...settingsDraft.platforms.leetcode,
                          enabled: e.target.checked
                        }
                      }
                    })
                  }
                  className="w-4 h-4 accent-violet-500"
                />
              </div>
              <label className="flex items-center justify-between pt-3 border-t border-white/5 text-xs">
                <span className="text-zinc-300">
                  Automatically push Accepted solutions to GitHub without manual click
                </span>
                <input
                  type="checkbox"
                  checked={settingsDraft.platforms.leetcode.autoPublish}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      platforms: {
                        ...settingsDraft.platforms,
                        leetcode: {
                          ...settingsDraft.platforms.leetcode,
                          autoPublish: e.target.checked
                        }
                      }
                    })
                  }
                  className="w-4 h-4 accent-violet-500"
                />
              </label>
            </div>

            <div className="ss-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-emerald-300">ChatGPT Integration</h2>
                  <p className="text-xs text-zinc-400">
                    Manual Save Session button on chatgpt.com with preview before publishing.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settingsDraft.platforms.chatgpt.enabled}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      platforms: {
                        ...settingsDraft.platforms,
                        chatgpt: {
                          ...settingsDraft.platforms.chatgpt,
                          enabled: e.target.checked
                        }
                      }
                    })
                  }
                  className="w-4 h-4 accent-violet-500"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-white/5 text-xs">
                <div>
                  <label className="block text-zinc-400 mb-1">Default Fallback Category</label>
                  <select
                    value={settingsDraft.platforms.chatgpt.defaultCategory}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        platforms: {
                          ...settingsDraft.platforms,
                          chatgpt: {
                            ...settingsDraft.platforms.chatgpt,
                            defaultCategory: e.target.value
                          }
                        }
                      })
                    }
                    className="w-full rounded-lg bg-[#0b0d12] border border-white/10 px-3 py-1.5 text-white"
                  >
                    {STUDY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10">
                  <span className="text-zinc-300">Include timestamps when available</span>
                  <input
                    type="checkbox"
                    checked={settingsDraft.platforms.chatgpt.includeTimestamps}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        platforms: {
                          ...settingsDraft.platforms,
                          chatgpt: {
                            ...settingsDraft.platforms.chatgpt,
                            includeTimestamps: e.target.checked
                          }
                        }
                      })
                    }
                    className="accent-violet-500"
                  />
                </label>
              </div>
            </div>

            <div className="ss-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-violet-300">
                    Google Gemini Integration
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Independent manual Save Session button on gemini.google.com with preview.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settingsDraft.platforms.gemini.enabled}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      platforms: {
                        ...settingsDraft.platforms,
                        gemini: {
                          ...settingsDraft.platforms.gemini,
                          enabled: e.target.checked
                        }
                      }
                    })
                  }
                  className="w-4 h-4 accent-violet-500"
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t border-white/5 text-xs">
                <div>
                  <label className="block text-zinc-400 mb-1">Default Fallback Category</label>
                  <select
                    value={settingsDraft.platforms.gemini.defaultCategory}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        platforms: {
                          ...settingsDraft.platforms,
                          gemini: {
                            ...settingsDraft.platforms.gemini,
                            defaultCategory: e.target.value
                          }
                        }
                      })
                    }
                    className="w-full rounded-lg bg-[#0b0d12] border border-white/10 px-3 py-1.5 text-white"
                  >
                    {STUDY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#0b0d12] border border-white/10">
                  <span className="text-zinc-300">Include timestamps when available</span>
                  <input
                    type="checkbox"
                    checked={settingsDraft.platforms.gemini.includeTimestamps}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        platforms: {
                          ...settingsDraft.platforms,
                          gemini: {
                            ...settingsDraft.platforms.gemini,
                            includeTimestamps: e.target.checked
                          }
                        }
                      })
                    }
                    className="accent-violet-500"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* SYNCHRONIZATION */}
        {section === 'sync' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-bold text-white">Synchronization & Daily Digest</h1>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleGenerateDigest}
                  disabled={busy === 'digest-now'}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10"
                >
                  Generate Today&apos;s Digest
                </button>
                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={busy === 'sync-now'}
                  className="ss-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw size={14} className={busy === 'sync-now' ? 'animate-spin' : ''} />
                  Sync Now
                </button>
              </div>
            </div>

            <div className="ss-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">Daily Digest Schedule</h2>
                  <p className="text-xs text-zinc-400">
                    Generates Daily-Digests/YYYY-MM-DD.md strictly from already captured activities.
                    Never auto-publishes open ChatGPT or Gemini chats.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settingsDraft.sync.dailyDigestEnabled}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      sync: { ...settingsDraft.sync, dailyDigestEnabled: e.target.checked }
                    })
                  }
                  className="w-4 h-4 accent-violet-500"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-zinc-400 mb-1">Scheduled Time (Local)</label>
                  <input
                    type="time"
                    value={settingsDraft.sync.dailyDigestTime}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        sync: { ...settingsDraft.sync, dailyDigestTime: e.target.value }
                      })
                    }
                    className="w-full rounded-lg bg-[#0b0d12] border border-white/10 px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1">Target Repository</label>
                  <select
                    value={settingsDraft.sync.dailyDigestRepo}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        sync: {
                          ...settingsDraft.sync,
                          dailyDigestRepo: e.target.value as PlatformId
                        }
                      })
                    }
                    className="w-full rounded-lg bg-[#0b0d12] border border-white/10 px-3 py-1.5 text-white"
                  >
                    <option value="leetcode">LeetCode ({settingsDraft.repos.leetcode.name})</option>
                    <option value="chatgpt">ChatGPT ({settingsDraft.repos.chatgpt.name})</option>
                    <option value="gemini">Gemini ({settingsDraft.repos.gemini.name})</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    onClick={() => void saveSettingsDraft(settingsDraft, 'Schedule updated.')}
                    className="ss-btn-primary w-full py-2 rounded-lg text-xs font-semibold"
                  >
                    Save Schedule
                  </button>
                </div>
              </div>

              <div className="rounded-xl p-3 bg-zinc-900/80 border border-white/10 text-[11px] text-zinc-400">
                <strong className="text-zinc-200">Brave Browser Scheduler Note:</strong> Chrome
                Alarms cannot execute at exact wall-clock times when Brave is completely closed.
                Pending queue retries and missed tasks automatically run when Brave starts and
                reconnects.
              </div>
            </div>

            {/* Pending & Failed Queue */}
            <div className="ss-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">
                  Pending & Failed Upload Queue ({data.queue.length})
                </h2>
                {failedQueueItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRetryFailed}
                    disabled={busy === 'retry-failed'}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 inline-flex items-center gap-1.5"
                  >
                    <RotateCcw size={13} /> Retry Failed Uploads ({failedQueueItems.length})
                  </button>
                )}
              </div>

              {data.queue.length === 0 ? (
                <p className="text-xs text-zinc-500 py-4">Upload queue is empty.</p>
              ) : (
                <div className="divide-y divide-white/5 text-xs">
                  {data.queue.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div>
                        <div className="text-zinc-100 font-medium">{item.commitMessage}</div>
                        <div className="text-zinc-500 text-[11px]">
                          {item.repoOwner}/{item.repoName} • Retries: {item.retryCount}
                          {item.lastError ? ` • ${item.lastError}` : ''}
                        </div>
                      </div>
                      <StatusPill status={item.status === 'failed' ? 'failed' : 'pending'} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* PRIVACY & SECURITY */}
        {section === 'privacy' && (
          <div className="space-y-5">
            <h1 className="text-2xl font-bold text-white">Privacy & Security</h1>

            <div className="ss-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-white">Pause All Tracking</h2>
                  <p className="text-xs text-zinc-400">
                    Immediately stops LeetCode automatic capture, hides Save Session buttons, and
                    pauses background sync.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await chrome.runtime.sendMessage({
                      type: 'TOGGLE_PAUSE',
                      paused: !settingsDraft.sync.paused
                    });
                    await loadDashboard();
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border ${
                    settingsDraft.sync.paused
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  {settingsDraft.sync.paused ? <Play size={14} /> : <Pause size={14} />}
                  {settingsDraft.sync.paused ? 'Resume Tracking' : 'Pause Tracking'}
                </button>
              </div>
            </div>

            <div className="ss-card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Exclude Conversations / Problems</h2>
              <p className="text-xs text-zinc-400">
                Any URL or title matching these case-insensitive keywords will be blocked from
                capture.
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newExclusion}
                  onChange={(e) => setNewExclusion(e.target.value)}
                  placeholder="e.g. confidential, salary, private-notes"
                  className="flex-1 rounded-xl bg-[#0b0d12] border border-white/15 px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = newExclusion.trim();
                    if (!clean) return;
                    const updated: StudySyncSettings = {
                      ...settingsDraft,
                      privacy: {
                        excludedConversationPatterns: Array.from(
                          new Set([...settingsDraft.privacy.excludedConversationPatterns, clean])
                        )
                      }
                    };
                    setNewExclusion('');
                    void saveSettingsDraft(updated, 'Exclusion rule added.');
                  }}
                  className="ss-btn-primary px-4 py-2 rounded-xl text-xs font-semibold"
                >
                  Add Rule
                </button>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {settingsDraft.privacy.excludedConversationPatterns.map((pattern) => (
                  <span
                    key={pattern}
                    className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900 border border-white/10 text-xs text-zinc-200"
                  >
                    {pattern}
                    <button
                      type="button"
                      onClick={() => {
                        const updated: StudySyncSettings = {
                          ...settingsDraft,
                          privacy: {
                            excludedConversationPatterns:
                              settingsDraft.privacy.excludedConversationPatterns.filter(
                                (p) => p !== pattern
                              )
                          }
                        };
                        void saveSettingsDraft(updated, 'Exclusion rule removed.');
                      }}
                      className="text-zinc-500 hover:text-rose-400"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <div className="ss-card p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Local Storage Security Notice</h2>
              <p className="text-xs text-zinc-400 leading-relaxed">{SECURITY_LIMITATION_NOTICE}</p>
            </div>

            <div className="ss-card p-5 space-y-3 border-rose-500/20">
              <h2 className="text-sm font-semibold text-rose-300">Danger Zone & Data Cleanup</h2>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    await chrome.runtime.sendMessage({ type: 'CLEAR_PENDING_QUEUE' });
                    setBanner({ type: 'ok', text: 'Pending upload queue cleared.' });
                    await loadDashboard();
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 inline-flex items-center gap-1.5"
                >
                  <Trash2 size={13} /> Clear Pending Queue
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    if (!window.confirm('Delete all locally stored StudySync activity records?')) {
                      return;
                    }
                    await chrome.runtime.sendMessage({ type: 'DELETE_ALL_ACTIVITIES' });
                    setBanner({ type: 'ok', text: 'All local activity records deleted.' });
                    await loadDashboard();
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 inline-flex items-center gap-1.5"
                >
                  <Trash2 size={13} /> Delete Stored Activity Records
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    await chrome.runtime.sendMessage({ type: 'DISCONNECT_GITHUB' });
                    setBanner({ type: 'ok', text: 'GitHub token removed from local storage.' });
                    await loadDashboard();
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/35 inline-flex items-center gap-1.5"
                >
                  <Unplug size={13} /> Disconnect GitHub
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
