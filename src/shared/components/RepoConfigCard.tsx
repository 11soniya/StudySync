import React, { useState } from 'react';
import { CheckCircle2, FolderGit2, Loader2, XCircle } from 'lucide-react';
import type {
  GitHubRepoSummary,
  RepoConfig,
  RepoConnectionTestResult
} from '../types';

interface RepoSelectorProps {
  label: string;
  description: string;
  suggestedName: string;
  value: RepoConfig;
  availableRepos: GitHubRepoSummary[];
  defaultOwner?: string;
  onChange: (next: RepoConfig) => void;
}

export const RepoConfigCard: React.FC<RepoSelectorProps> = ({
  label,
  description,
  suggestedName,
  value,
  availableRepos,
  defaultOwner = '',
  onChange
}) => {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<RepoConnectionTestResult | null>(null);

  const handleSelectRepo = (fullName: string) => {
    setTestResult(null);
    if (!fullName) return;
    const match = availableRepos.find((r) => r.fullName === fullName);
    if (match) {
      onChange({
        owner: match.owner,
        name: match.name,
        branch: match.defaultBranch || 'main'
      });
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'TEST_REPO_CONNECTION',
        repo: {
          owner: value.owner || defaultOwner,
          name: value.name,
          branch: value.branch || 'main'
        }
      })) as RepoConnectionTestResult;
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        owner: value.owner,
        repo: value.name,
        branch: value.branch,
        canWrite: false,
        error: err instanceof Error ? err.message : 'Test failed'
      });
    } finally {
      setTesting(false);
    }
  };

  const selectedFullName =
    value.owner && value.name ? `${value.owner}/${value.name}` : '';

  return (
    <div className="ss-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <FolderGit2 size={16} className="text-violet-400" />
            {label}
          </div>
          <p className="text-xs text-zinc-400 mt-0.5">{description}</p>
        </div>
        <button
          type="button"
          onClick={handleTest}
          disabled={testing || !value.name || !(value.owner || defaultOwner)}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-white/10 disabled:opacity-40 transition flex items-center gap-1.5 shrink-0"
        >
          {testing ? <Loader2 size={13} className="animate-spin" /> : null}
          Test Connection
        </button>
      </div>

      {availableRepos.length > 0 && (
        <div>
          <label className="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1">
            Select existing GitHub repository
          </label>
          <select
            value={
              availableRepos.some((r) => r.fullName === selectedFullName)
                ? selectedFullName
                : ''
            }
            onChange={(e) => handleSelectRepo(e.target.value)}
            className="w-full rounded-lg bg-[#0d0f15] border border-white/10 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
          >
            <option value="">-- Choose from accessible repositories --</option>
            {availableRepos.map((repo) => (
              <option key={repo.id} value={repo.fullName}>
                {repo.fullName} ({repo.private ? 'Private' : 'Public'} • {repo.defaultBranch})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="block text-[11px] text-zinc-400 mb-1">Owner / Org</label>
          <input
            type="text"
            value={value.owner}
            placeholder={defaultOwner || 'username'}
            onChange={(e) => {
              setTestResult(null);
              onChange({ ...value, owner: e.target.value.trim() });
            }}
            className="w-full rounded-lg bg-[#0d0f15] border border-white/10 px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
          />
        </div>
        <div>
          <label className="block text-[11px] text-zinc-400 mb-1">Repository Name</label>
          <input
            type="text"
            value={value.name}
            placeholder={suggestedName}
            onChange={(e) => {
              setTestResult(null);
              onChange({ ...value, name: e.target.value.trim() });
            }}
            className="w-full rounded-lg bg-[#0d0f15] border border-white/10 px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
          />
        </div>
        <div>
          <label className="block text-[11px] text-zinc-400 mb-1">Branch</label>
          <input
            type="text"
            value={value.branch}
            placeholder="main"
            onChange={(e) => {
              setTestResult(null);
              onChange({ ...value, branch: e.target.value.trim() });
            }}
            className="w-full rounded-lg bg-[#0d0f15] border border-white/10 px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-violet-500"
          />
        </div>
      </div>

      {testResult && (
        <div
          className={`flex items-start gap-2 rounded-lg px-3 py-2 text-xs border ${
            testResult.ok
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          {testResult.ok ? (
            <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
          ) : (
            <XCircle size={15} className="shrink-0 mt-0.5" />
          )}
          <div>
            {testResult.ok ? (
              <span>
                Connected to <strong>{testResult.owner}/{testResult.repo}</strong> ({testResult.branch})
                {testResult.isEmptyRepo
                  ? ' — Empty repository detected (initial commit will be created on first push).'
                  : ' — Write permissions verified.'}
              </span>
            ) : (
              <span>{testResult.error}</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
