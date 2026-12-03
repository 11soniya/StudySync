import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Code2,
  Github,
  KeyRound,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { StudySyncLogo } from '../shared/components/Logo';
import { RepoConfigCard } from '../shared/components/RepoConfigCard';
import {
  DEFAULT_SETTINGS,
  SECURITY_LIMITATION_NOTICE,
  SUGGESTED_REPOS
} from '../shared/constants';
import type {
  GitHubRepoSummary,
  StudySyncSettings
} from '../shared/types';

type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const OnboardingApp: React.FC = () => {
  const [step, setStep] = useState<Step>(1);
  const [token, setToken] = useState('');
  const [validating, setValidating] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<{
    connected: boolean;
    username?: string;
    avatarUrl?: string;
  }>({ connected: false });

  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [settings, setSettings] = useState<StudySyncSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const [existingSettings, existingAuth] = await Promise.all([
          chrome.runtime.sendMessage({ type: 'GET_SETTINGS' }) as Promise<StudySyncSettings>,
          chrome.runtime.sendMessage({ type: 'GET_AUTH_INFO' }) as Promise<{
            connected: boolean;
            username?: string;
            avatarUrl?: string;
          }>
        ]);
        if (existingSettings && 'repos' in existingSettings) {
          setSettings(existingSettings);
        }
        if (existingAuth && typeof existingAuth.connected === 'boolean') {
          setAuthInfo(existingAuth);
          if (existingAuth.connected) {
            const repoRes = (await chrome.runtime.sendMessage({
              type: 'LIST_GITHUB_REPOS'
            })) as { ok: boolean; repos?: GitHubRepoSummary[] };
            if (repoRes?.ok && repoRes.repos) {
              setRepos(repoRes.repos);
            }
          }
        }
      } catch (err) {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Unable to communicate with StudySync background service worker.'
        );
      }
    })();
  }, []);

  const handleValidateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim()) return;
    setValidating(true);
    setAuthError(null);

    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'CONNECT_GITHUB',
        token: token.trim()
      })) as { ok?: boolean; username?: string; avatarUrl?: string; error?: string };

      if (!res?.ok || !res.username) {
        setAuthError(res?.error || 'Token validation failed.');
        return;
      }

      setAuthInfo({
        connected: true,
        username: res.username,
        avatarUrl: res.avatarUrl
      });

      // Prefill owner if empty & auto-match suggested repository names if present
      const repoRes = (await chrome.runtime.sendMessage({
        type: 'LIST_GITHUB_REPOS'
      })) as { ok?: boolean; repos?: GitHubRepoSummary[] };

      const accessible = repoRes?.ok && repoRes.repos ? repoRes.repos : [];
      setRepos(accessible);

      setSettings((prev) => {
        const matchOrDefault = (
          current: StudySyncSettings['repos']['leetcode'],
          suggested: string
        ) => {
          const matched = accessible.find(
            (r) => r.name.toLowerCase() === (current.name || suggested).toLowerCase()
          );
          if (matched) {
            return {
              owner: matched.owner,
              name: matched.name,
              branch: matched.defaultBranch || 'main'
            };
          }
          return {
            owner: current.owner || res.username || '',
            name: current.name || suggested,
            branch: current.branch || 'main'
          };
        };

        return {
          ...prev,
          repos: {
            leetcode: matchOrDefault(prev.repos.leetcode, SUGGESTED_REPOS.leetcode),
            chatgpt: matchOrDefault(prev.repos.chatgpt, SUGGESTED_REPOS.chatgpt),
            gemini: matchOrDefault(prev.repos.gemini, SUGGESTED_REPOS.gemini)
          }
        };
      });

      setStep(3);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Failed to contact StudySync background service worker.'
      );
    } finally {
      setValidating(false);
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      const finalSettings: StudySyncSettings = {
        ...settings,
        onboardingCompleted: true
      };
      await chrome.runtime.sendMessage({
        type: 'SAVE_SETTINGS',
        settings: finalSettings
      });
      setStep(7);
    } finally {
      setSaving(false);
    }
  };

  const stepsMeta = [
    'Welcome',
    'Connect GitHub',
    'Verified Account',
    'Repositories',
    'Sync & Security',
    'Platforms',
    'Ready'
  ];

  return (
    <div className="min-h-screen bg-[#0b0d12] bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.14),_transparent_55%)] py-10 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <StudySyncLogo size="md" />
          <div className="text-xs text-zinc-400">
            Step {step} of {stepsMeta.length} — <span className="text-violet-300">{stepsMeta[step - 1]}</span>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="grid grid-cols-7 gap-1.5">
          {stepsMeta.map((label, idx) => (
            <div
              key={label}
              className={`h-1.5 rounded-full transition-all ${
                idx + 1 <= step ? 'bg-violet-500' : 'bg-zinc-800'
              }`}
            />
          ))}
        </div>

        {/* Step 1: Welcome */}
        {step === 1 && (
          <div className="ss-card p-8 space-y-6">
            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-violet-500/15 text-violet-300 border border-violet-500/30">
                Built for Brave Desktop • Local-First MV3
              </span>
              <h1 className="text-2xl font-bold text-white tracking-tight">
                Welcome to StudySync
              </h1>
              <p className="text-sm text-zinc-300 leading-relaxed">
                StudySync keeps an organized GitHub record of your daily coding practice and
                technical research across exactly three platforms—with zero mandatory backend and
                zero third-party AI API keys.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="rounded-xl p-4 bg-[#10131b] border border-white/10 space-y-1.5">
                <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
                  <Code2 size={16} /> LeetCode
                </div>
                <p className="text-xs text-zinc-400">
                  Automatically captures Accepted submissions, extracts the actual submitted code,
                  generates documentation, and pushes to GitHub.
                </p>
              </div>
              <div className="rounded-xl p-4 bg-[#10131b] border border-white/10 space-y-1.5">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
                  <MessageSquare size={16} /> ChatGPT
                </div>
                <p className="text-xs text-zinc-400">
                  Adds a manual Save Session button. Extract, preview, edit structured Markdown
                  notes, and push only after your confirmation.
                </p>
              </div>
              <div className="rounded-xl p-4 bg-[#10131b] border border-white/10 space-y-1.5">
                <div className="flex items-center gap-2 text-violet-300 font-semibold text-sm">
                  <Sparkles size={16} /> Google Gemini
                </div>
                <p className="text-xs text-zinc-400">
                  Independent manual Save Session workflow for gemini.google.com with editable
                  research notes and preview.
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="ss-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
              >
                Get Started <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Connect GitHub */}
        {step === 2 && (
          <div className="ss-card p-8 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-zinc-800 border border-white/10 flex items-center justify-center">
                <Github size={20} className="text-white" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">Connect GitHub Account</h2>
                <p className="text-xs text-zinc-400">
                  Use a GitHub Fine-grained Personal Access Token scoped to your study repositories.
                </p>
              </div>
            </div>

            <div className="rounded-xl p-4 bg-[#10131b] border border-white/10 text-xs text-zinc-300 space-y-2">
              <div className="font-semibold text-white">Required Token Permissions (Minimal):</div>
              <ul className="list-disc list-inside space-y-1 text-zinc-400">
                <li>
                  Repository access: <strong className="text-zinc-200">Only select repositories</strong>{' '}
                  (choose your LeetCode, ChatGPT, and Gemini repos)
                </li>
                <li>
                  <strong className="text-zinc-200">Contents</strong>: Read and write
                </li>
                <li>
                  <strong className="text-zinc-200">Metadata</strong>: Read-only
                </li>
              </ul>
            </div>

            <form onSubmit={handleValidateToken} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Fine-grained Personal Access Token
                </label>
                <div className="relative">
                  <KeyRound
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500"
                  />
                  <input
                    type="password"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="github_pat_..."
                    className="w-full rounded-xl bg-[#0d0f15] border border-white/15 pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>

              {authError && (
                <div className="rounded-xl p-3 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {authError}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 inline-flex items-center gap-1.5"
                >
                  <ArrowLeft size={14} /> Back
                </button>

                <div className="flex items-center gap-2">
                  {authInfo.connected && (
                    <button
                      type="button"
                      onClick={() => setStep(3)}
                      className="px-4 py-2 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-emerald-300 border border-emerald-500/30"
                    >
                      Keep @{authInfo.username}
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={validating || !token.trim()}
                    className="ss-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
                  >
                    {validating ? <Loader2 size={15} className="animate-spin" /> : null}
                    Validate & Connect
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* Step 3: Authenticated Username Verification */}
        {step === 3 && (
          <div className="ss-card p-8 space-y-6">
            <div className="flex items-center gap-4">
              {authInfo.avatarUrl ? (
                <img
                  src={authInfo.avatarUrl}
                  alt={authInfo.username}
                  className="w-14 h-14 rounded-full border border-violet-500/40"
                />
              ) : (
                <div className="w-14 h-14 rounded-full bg-violet-500/20 flex items-center justify-center">
                  <Github size={26} className="text-violet-300" />
                </div>
              )}
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 size={14} /> GitHub Authorization Validated
                </div>
                <h2 className="text-xl font-bold text-white mt-0.5">@{authInfo.username}</h2>
                <p className="text-xs text-zinc-400">
                  Found {repos.length} accessible repository(s) under this token.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 inline-flex items-center gap-1.5"
              >
                <ArrowLeft size={14} /> Use Different Token
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="ss-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
              >
                Select Repositories <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Three Repositories */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="ss-card p-5">
              <h2 className="text-lg font-bold text-white">Select Destination Repositories</h2>
              <p className="text-xs text-zinc-400 mt-1">
                Configure separate repositories for LeetCode, ChatGPT, and Gemini. Suggested names
                are prefilled, or select any existing repository and test its connection before
                saving.
              </p>
            </div>

            <RepoConfigCard
              label="LeetCode Repository"
              description="Automatic Accepted solution files and generated problem READMEs."
              suggestedName={SUGGESTED_REPOS.leetcode}
              value={settings.repos.leetcode}
              availableRepos={repos}
              defaultOwner={authInfo.username}
              onChange={(next) =>
                setSettings((s) => ({ ...s, repos: { ...s.repos, leetcode: next } }))
              }
            />

            <RepoConfigCard
              label="ChatGPT Study Repository"
              description="Confirmed structured Markdown study notes saved from chatgpt.com."
              suggestedName={SUGGESTED_REPOS.chatgpt}
              value={settings.repos.chatgpt}
              availableRepos={repos}
              defaultOwner={authInfo.username}
              onChange={(next) =>
                setSettings((s) => ({ ...s, repos: { ...s.repos, chatgpt: next } }))
              }
            />

            <RepoConfigCard
              label="Gemini Research Repository"
              description="Confirmed structured Markdown research notes saved from gemini.google.com."
              suggestedName={SUGGESTED_REPOS.gemini}
              value={settings.repos.gemini}
              availableRepos={repos}
              defaultOwner={authInfo.username}
              onChange={(next) =>
                setSettings((s) => ({ ...s, repos: { ...s.repos, gemini: next } }))
              }
            />

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 inline-flex items-center gap-1.5"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                onClick={() => setStep(5)}
                className="ss-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
              >
                Sync Preferences <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Step 5: Sync Preferences & Security Limitations */}
        {step === 5 && (
          <div className="ss-card p-8 space-y-5">
            <h2 className="text-xl font-bold text-white">Synchronization & Security</h2>

            <div className="space-y-4">
              <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#10131b] border border-white/10">
                <div>
                  <div className="text-sm font-medium text-white">Daily Learning Digest</div>
                  <div className="text-xs text-zinc-400">
                    Generates Daily-Digests/YYYY-MM-DD.md from activities captured that day.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.sync.dailyDigestEnabled}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      sync: { ...s.sync, dailyDigestEnabled: e.target.checked }
                    }))
                  }
                  className="w-4 h-4 accent-violet-500"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-[#10131b] border border-white/10">
                  <label className="block text-xs text-zinc-400 mb-1">Daily Digest Time</label>
                  <input
                    type="time"
                    value={settings.sync.dailyDigestTime}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        sync: { ...s.sync, dailyDigestTime: e.target.value }
                      }))
                    }
                    className="w-full rounded-lg bg-[#0b0d12] border border-white/10 px-3 py-1.5 text-sm text-white"
                  />
                </div>
                <div className="p-3.5 rounded-xl bg-[#10131b] border border-white/10">
                  <label className="block text-xs text-zinc-400 mb-1">
                    Digest Destination Repo
                  </label>
                  <select
                    value={settings.sync.dailyDigestRepo}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        sync: {
                          ...s.sync,
                          dailyDigestRepo: e.target.value as 'leetcode' | 'chatgpt' | 'gemini'
                        }
                      }))
                    }
                    className="w-full rounded-lg bg-[#0b0d12] border border-white/10 px-3 py-1.5 text-sm text-white"
                  >
                    <option value="leetcode">LeetCode Repo ({settings.repos.leetcode.name})</option>
                    <option value="chatgpt">ChatGPT Repo ({settings.repos.chatgpt.name})</option>
                    <option value="gemini">Gemini Repo ({settings.repos.gemini.name})</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#10131b] border border-white/10">
                <div>
                  <div className="text-sm font-medium text-white">Auto-Retry Failed Uploads</div>
                  <div className="text-xs text-zinc-400">
                    Retries queued uploads every 15 minutes and when Brave restarts.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.sync.autoRetry}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      sync: { ...s.sync, autoRetry: e.target.checked }
                    }))
                  }
                  className="w-4 h-4 accent-violet-500"
                />
              </label>

              <div className="rounded-xl p-4 bg-violet-500/10 border border-violet-500/25 flex items-start gap-3">
                <ShieldCheck size={18} className="text-violet-300 shrink-0 mt-0.5" />
                <div className="text-xs text-zinc-300 leading-relaxed">
                  <strong className="text-white block mb-1">Local Extension Storage Security</strong>
                  {SECURITY_LIMITATION_NOTICE}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 inline-flex items-center gap-1.5"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                onClick={() => setStep(6)}
                className="ss-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
              >
                Platform Integrations <ArrowRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Step 6: Platform Integrations */}
        {step === 6 && (
          <div className="ss-card p-8 space-y-5">
            <h2 className="text-xl font-bold text-white">Enable Platform Integrations</h2>

            <div className="space-y-3">
              <label className="flex items-center justify-between p-4 rounded-xl bg-[#10131b] border border-white/10">
                <div>
                  <div className="text-sm font-semibold text-amber-300">
                    LeetCode — Automatic Accepted Tracking
                  </div>
                  <div className="text-xs text-zinc-400">
                    Detects Accepted verdicts, extracts submitted code, generates README, pushes
                    automatically.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.platforms.leetcode.enabled}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      platforms: {
                        ...s.platforms,
                        leetcode: { ...s.platforms.leetcode, enabled: e.target.checked }
                      }
                    }))
                  }
                  className="w-4 h-4 accent-violet-500"
                />
              </label>

              <label className="flex items-center justify-between p-4 rounded-xl bg-[#10131b] border border-white/10">
                <div>
                  <div className="text-sm font-semibold text-emerald-300">
                    ChatGPT — Manual Save Session
                  </div>
                  <div className="text-xs text-zinc-400">
                    Injects the Save Session button on chatgpt.com. Requires review & confirmation.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.platforms.chatgpt.enabled}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      platforms: {
                        ...s.platforms,
                        chatgpt: { ...s.platforms.chatgpt, enabled: e.target.checked }
                      }
                    }))
                  }
                  className="w-4 h-4 accent-violet-500"
                />
              </label>

              <label className="flex items-center justify-between p-4 rounded-xl bg-[#10131b] border border-white/10">
                <div>
                  <div className="text-sm font-semibold text-violet-300">
                    Google Gemini — Manual Save Session
                  </div>
                  <div className="text-xs text-zinc-400">
                    Injects the Save Session button on gemini.google.com. Requires review &
                    confirmation.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.platforms.gemini.enabled}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      platforms: {
                        ...s.platforms,
                        gemini: { ...s.platforms.gemini, enabled: e.target.checked }
                      }
                    }))
                  }
                  className="w-4 h-4 accent-violet-500"
                />
              </label>
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(5)}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 inline-flex items-center gap-1.5"
              >
                <ArrowLeft size={14} /> Back
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleFinish}
                className="ss-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : null}
                Finish Setup
              </button>
            </div>
          </div>
        )}

        {/* Step 7: Done */}
        {step === 7 && (
          <div className="ss-card p-8 text-center space-y-5">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <CheckCircle2 size={30} className="text-emerald-400" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-2xl font-bold text-white">StudySync is Ready</h2>
              <p className="text-sm text-zinc-400 max-w-md mx-auto">
                Your Brave extension is configured for @{authInfo.username}. Open LeetCode to
                auto-track Accepted solutions, or use Save Session on ChatGPT and Gemini.
              </p>
            </div>
            <div className="flex justify-center gap-3">
              <a
                href={chrome.runtime.getURL('dashboard/index.html')}
                className="ss-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold"
              >
                Open Dashboard
              </a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
