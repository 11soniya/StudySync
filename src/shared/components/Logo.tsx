import React from 'react';
import { Sparkles } from 'lucide-react';

export const StudySyncLogo: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  const boxClass =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : size === 'lg'
        ? 'w-11 h-11 rounded-xl'
        : 'w-9 h-9 rounded-xl';
  const iconSize = size === 'sm' ? 15 : size === 'lg' ? 22 : 18;
  const textClass =
    size === 'sm'
      ? 'text-sm font-bold'
      : size === 'lg'
        ? 'text-xl font-bold'
        : 'text-base font-bold';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${boxClass} flex items-center justify-center bg-gradient-to-br from-violet-500 to-indigo-700 border border-violet-400/40 shadow-lg shadow-violet-950/50`}
      >
        <Sparkles size={iconSize} className="text-white" />
      </div>
      <div className="leading-tight">
        <div className={`${textClass} tracking-tight text-white`}>
          Study<span className="text-violet-400">Sync</span>
        </div>
        {size !== 'sm' && (
          <div className="text-[11px] text-zinc-400 font-medium">Brave Academic Tracker</div>
        )}
      </div>
    </div>
  );
};
