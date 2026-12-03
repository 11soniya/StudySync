import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileCode2,
  FolderTree,
  GitCommitHorizontal,
  Loader2,
  RefreshCw,
  Send,
  Trash2
} from 'lucide-react';
import {
  buildStudyFilePath,
  generateStudySessionMarkdown
} from '../core/markdown-generator';
import { PlatformBadge } from '../shared/components/Badges';
import { StudySyncLogo } from '../shared/components/Logo';
import { STUDY_CATEGORIES } from '../shared/constants';
import type { SessionDraft } from '../shared/types';
import type { PublishSessionResponse } from '../shared/types/messages';
import { deleteSessionDraft, getSessionDraft } from '../storage/settings';

export const PreviewApp: React.FC = () => {
  const [draft, setDraft] = useState<SessionDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('');
  const [customCategory, setCustomCategory] = useState('');
  const [markdown, setMarkdown] = useState('');
  const [activeTab, setActiveTab] = useState<'edit' | 'extracted'>('edit');
  const [includeTimestamps, setIncludeTimestamps] = useState(false);

  const [pushing, setPushing] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [publishSuccess, setPublishSuccess] = useState<Extract<
    PublishSessionResponse,
    { ok: true }
  > | null>(null);
  const [cancelled, setCancelled] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const draftId = params.get('draftId');
    if (!draftId) {
      setLoading(false);
      setNotFound(true);
      return;
    }

    void (async () => {
      const loaded = await getSessionDraft(draftId);
      if (!loaded) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setDraft(loaded);
      setTitle(loaded.title);
      setCategory(loaded.category);
      setMarkdown(loaded.markdown);
      setLoading(false);
    })();
  }, []);

  const effectiveCategory = customCategory.trim() || category;
  const computedFilePath = useMemo(
    () => buildStudyFilePath(effectiveCategory || 'Research', title || 'Study-Session'),
    [effectiveCategory, title]
  );

  const handleRegenerate = () => {
    if (!draft) return;
    const regenerated = generateStudySessionMarkdown(draft.extracted, {
      titleOverride: title,
      categoryOverride: effectiveCategory,
      includeTimestamps
    });
    setMarkdown(regenerated.markdown);
    setPushError(null);
  };

  const handleCancel = async () => {
    if (draft) {
      await deleteSessionDraft(draft.draftId);
    }
    setCancelled(true);
    window.close();
  };

  const handlePushToGitHub = async () => {
    if (!draft) return;
    setPushing(true);
    setPushError(null);

    const updatedDraft: SessionDraft = {
      ...draft,
      title: title.trim() || draft.title,
      category: effectiveCategory || draft.category,
      filePath: computedFilePath,
      markdown
    };

    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'PUBLISH_SESSION_DRAFT',
        draft: updatedDraft
      })) as PublishSessionResponse;

      if (res.ok) {
        setPublishSuccess(res);
      } else {
        setPushError(res.error);
      }
    } catch (err) {
      setPushError(err instanceof Error ? err.message : 'GitHub upload failed.');
    } finally {
      setPushing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-zinc-400 gap-2">
        <Loader2 size={18} className="animate-spin text-violet-400" />
        Loading session draft...
      </div>
    );
  }

  if (notFound || !draft) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
        <StudySyncLogo size="lg" />
        <div className="ss-card p-6 max-w-md space-y-2">
          <h1 className="text-lg font-bold text-white">Draft Not Found</h1>
          <p className="text-xs text-zinc-400">
            This session draft was already published, discarded, or expired. Click Save Session on
            ChatGPT or Gemini to capture a fresh draft.
          </p>
        </div>
      </div>
    );
  }

  if (cancelled) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-3">
        <StudySyncLogo size="md" />
        <p className="text-sm text-zinc-300">
          Draft discarded. Nothing was uploaded to GitHub. You can close this tab.
        </p>
      </div>
    );
  }

  if (publishSuccess) {
    return (
      <div className="min-h-screen bg-[#0b0d12] bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.12),_transparent_55%)] py-12 px-4">
        <div className="max-w-2xl mx-auto ss-card p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <CheckCircle2 size={26} className="text-emerald-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Published to GitHub</h1>
              <p className="text-xs text-zinc-400">
                StudySync confirmed the commit on your configured repository.
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-[#0e1017] border border-white/10 p-4 space-y-2.5 text-xs">
            <div className="flex justify-between gap-4">
              <span className="text-zinc-400">Repository</span>
              <span className="text-white font-mono">{publishSuccess.repoFullName}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-400">File Path</span>
              <span className="text-violet-300 font-mono">{publishSuccess.filePath}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-400">Commit SHA</span>
              <span className="text-zinc-200 font-mono flex items-center gap-1">
                <GitCommitHorizontal size={13} className="text-emerald-400" />
                {publishSuccess.commitSha ? publishSuccess.commitSha.slice(0, 12) : 'Committed'}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-zinc-400">Upload Timestamp</span>
              <span className="text-zinc-200">
                {new Date(publishSuccess.uploadedAt).toLocaleString()}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <a
              href={publishSuccess.htmlUrl}
              target="_blank"
              rel="noreferrer"
              className="ss-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-2"
            >
              View on GitHub <ExternalLink size={15} />
            </a>
            <a
              href={chrome.runtime.getURL('dashboard/index.html')}
              className="px-4 py-2.5 rounded-xl text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
            >
              Open Dashboard
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b0d12] py-6 px-4 md:px-8">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <StudySyncLogo size="sm" />
            <PlatformBadge platform={draft.platform} />
            <span className="text-xs text-zinc-400 inline-flex items-center gap-1.5">
              <Calendar size={13} />
              {new Date(draft.extracted.capturedAt).toLocaleString()}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRegenerate}
              className="px-3.5 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 inline-flex items-center gap-1.5"
            >
              <RefreshCw size={13} /> Regenerate Summary
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="px-3.5 py-2 rounded-xl text-xs font-medium bg-zinc-900 hover:bg-rose-950/50 text-zinc-300 hover:text-rose-300 border border-white/10 inline-flex items-center gap-1.5"
            >
              <Trash2 size={13} /> Cancel
            </button>
            <button
              type="button"
              disabled={pushing || !markdown.trim()}
              onClick={handlePushToGitHub}
              className="ss-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              {pushing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
              Push to GitHub
            </button>
          </div>
        </div>

        {/* Incomplete Warning */}
        {draft.extracted.isPotentiallyIncomplete && (
          <div className="rounded-xl p-3.5 bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-200">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-400" />
            <div>
              <strong className="block">Potential Incomplete Capture Warning</strong>
              <span>
                {draft.extracted.incompleteReason ||
                  'Some messages may not have been rendered in the conversation DOM. Review the extracted content carefully before publishing.'}
              </span>
            </div>
          </div>
        )}

        {pushError && (
          <div className="rounded-xl p-3.5 bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
            {pushError}
          </div>
        )}

        {/* Metadata Editor */}
        <div className="ss-card p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
              Document Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl bg-[#0b0d12] border border-white/15 px-3 py-2 text-sm text-white focus:outline-none focus:border-violet-500"
            />
          </div>

          <div>
            <label className="block text-[11px] uppercase tracking-wider text-zinc-400 mb-1.5">
              Category
            </label>
            <div className="flex gap-2">
              <select
                value={
                  STUDY_CATEGORIES.includes(category as (typeof STUDY_CATEGORIES)[number])
                    ? category
                    : '__custom__'
                }
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    setCategory(e.target.value);
                    setCustomCategory('');
                  }
                }}
                className="w-full rounded-xl bg-[#0b0d12] border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-500"
              >
                {STUDY_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="__custom__">Custom path...</option>
              </select>
            </div>
            <input
              type="text"
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
              placeholder="Or type custom folder e.g. AI-ML/Agents"
              className="mt-1.5 w-full rounded-lg bg-[#0b0d12] border border-white/10 px-2.5 py-1 text-xs text-zinc-200 focus:outline-none focus:border-violet-500"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] uppercase tracking-wider text-zinc-400">
              Suggested GitHub File Path
            </label>
            <div className="rounded-xl bg-[#0b0d12] border border-white/10 px-3 py-2 text-xs font-mono text-violet-300 flex items-center gap-2 break-all">
              <FolderTree size={14} className="shrink-0 text-violet-400" />
              {computedFilePath}
            </div>
            <label className="inline-flex items-center gap-2 text-[11px] text-zinc-400 pt-1">
              <input
                type="checkbox"
                checked={includeTimestamps}
                onChange={(e) => setIncludeTimestamps(e.target.checked)}
                className="accent-violet-500"
              />
              Include turn timestamps on Regenerate
            </label>
          </div>
        </div>

        {/* Workspace Tabs */}
        <div className="ss-card overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 bg-[#10131b]">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('edit')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition ${
                  activeTab === 'edit'
                    ? 'bg-violet-500/20 text-violet-200 border border-violet-500/30'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <FileCode2 size={14} /> Editable Markdown
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('extracted')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  activeTab === 'extracted'
                    ? 'bg-violet-500/20 text-violet-200 border border-violet-500/30'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Extracted Conversation ({draft.extracted.messages.length} turns)
              </button>
            </div>
            <span className="text-[11px] text-zinc-400">
              Nothing is uploaded until you click Push to GitHub
            </span>
          </div>

          {activeTab === 'edit' ? (
            <textarea
              value={markdown}
              onChange={(e) => setMarkdown(e.target.value)}
              rows={24}
              spellCheck={false}
              className="w-full bg-[#0b0d12] p-5 text-xs md:text-sm font-mono text-zinc-100 leading-relaxed focus:outline-none resize-y"
            />
          ) : (
            <div className="p-5 space-y-4 max-h-[650px] overflow-y-auto bg-[#0b0d12]">
              {draft.extracted.messages.map((msg, index) => (
                <div
                  key={msg.id}
                  className={`rounded-xl p-4 border ${
                    msg.role === 'user'
                      ? 'bg-violet-950/20 border-violet-500/25'
                      : 'bg-[#12151f] border-white/10'
                  }`}
                >
                  <div className="text-[11px] font-semibold uppercase tracking-wider mb-1.5 text-zinc-400">
                    Turn {index + 1} • {msg.role === 'user' ? 'User Prompt' : 'Assistant Response'}
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-xs text-zinc-200 leading-relaxed">
                    {msg.content}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
