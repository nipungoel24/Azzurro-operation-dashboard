import React from 'react';

export default function ErrorCard({ message, onRetry, darkMode }) {
  return (
    <div className={`rounded-[28px] border p-8 text-center ${darkMode ? 'border-red-500/20 bg-[#1a1d23]/75' : 'border-red-200 bg-white/70'}`}>
      <span className="material-symbols-outlined select-none text-4xl leading-none text-red-400 mb-3 block">error</span>
      <p className={`text-sm font-semibold ${darkMode ? 'text-red-300' : 'text-red-600'}`}>{message || 'Something went wrong.'}</p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-red-500/10 px-4 py-2 text-xs font-bold text-red-400 hover:bg-red-500/20 border border-red-500/20 transition-all active:scale-[0.97]"
        >
          <span className="material-symbols-outlined select-none text-[16px]">refresh</span>
          Retry
        </button>
      )}
    </div>
  );
}

export function LoadingCard({ message, darkMode }) {
  return (
    <div className={`rounded-[28px] border p-8 text-center ${darkMode ? 'border-white/10 bg-[#1a1d23]/75' : 'border-white/70 bg-white/70'}`}>
      <p className={`text-sm font-semibold ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>{message || 'Loading...'}</p>
    </div>
  );
}

export function EmptyCard({ message, darkMode }) {
  return (
    <div className={`rounded-[28px] border border-dashed p-10 text-center ${darkMode ? 'border-slate-800 bg-[#15181d]/65' : 'border-slate-200 bg-white/65'}`}>
      <span className="material-symbols-outlined select-none text-3xl leading-none text-slate-400 mb-2 block">inventory_2</span>
      <p className={`text-sm font-medium ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>{message || 'No data available.'}</p>
    </div>
  );
}
