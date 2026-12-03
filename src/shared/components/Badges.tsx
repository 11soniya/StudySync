import React from 'react';
import { Code2, MessageSquare, Sparkles } from 'lucide-react';
import type { ActivityStatus, PlatformId } from '../types';

export const PlatformBadge: React.FC<{ platform: PlatformId }> = ({ platform }) => {
  if (platform === 'leetcode') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-300 border border-amber-500/25">
        <Code2 size={12} />
        LeetCode
      </span>
    );
  }
  if (platform === 'chatgpt') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
        <MessageSquare size={12} />
        ChatGPT
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-violet-500/15 text-violet-300 border border-violet-500/30">
      <Sparkles size={12} />
      Gemini
    </span>
  );
};

export const StatusPill: React.FC<{ status: ActivityStatus }> = ({ status }) => {
  const styles: Record<ActivityStatus, string> = {
    synced: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
    pending: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
    failed: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
    draft: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/25'
  };

  const labels: Record<ActivityStatus, string> = {
    synced: 'Synced',
    pending: 'Pending',
    failed: 'Failed',
    draft: 'Draft'
  };

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
};
