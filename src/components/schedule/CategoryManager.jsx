'use client';

import React from 'react';

export default function CategoryManager({
  darkMode,
  dynamicCategories,
  newCategoryLabel,
  setNewCategoryLabel,
  editingCatKey,
  setEditingCatKey,
  editCatLabel,
  setEditCatLabel,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
}) {
  return (
    <div className={`p-4 rounded-2xl border ${darkMode ? 'border-white/[0.06] bg-white/[0.03]' : 'border-slate-100 bg-slate-50/50'}`}>
      <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-3">Manage Categories</p>
      <div className="flex gap-2 mb-3">
        <input
          type="text"
          value={newCategoryLabel}
          onChange={(e) => setNewCategoryLabel(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && onAddCategory()}
          placeholder="New category name..."
          className={`flex-1 rounded-xl px-3 py-2 text-sm outline-none border ${darkMode ? 'bg-slate-900 border-slate-700 text-slate-200 placeholder:text-slate-600' : 'bg-white border-slate-200 text-slate-800'}`}
        />
        <button
          onClick={onAddCategory}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          Add
        </button>
      </div>
      <div className="space-y-1 max-h-48 overflow-y-auto">
        {dynamicCategories.map((c) => (
          <div key={c.key} className={`flex items-center gap-2 text-[12px] px-2 py-1 rounded-lg ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
            {editingCatKey === c.key ? (
              <>
                <input
                  type="text"
                  value={editCatLabel}
                  onChange={(e) => setEditCatLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onUpdateCategory(c.key);
                    if (e.key === 'Escape') setEditingCatKey(null);
                  }}
                  autoFocus
                  className={`flex-1 rounded-lg px-2 py-1 text-xs outline-none border ${darkMode ? 'bg-slate-800 border-slate-600 text-slate-200' : 'bg-white border-slate-300 text-slate-800'}`}
                />
                <button onClick={() => onUpdateCategory(c.key)} className="text-emerald-400 hover:text-emerald-300 text-[11px] font-medium">save</button>
                <button onClick={() => setEditingCatKey(null)} className="text-slate-400 hover:text-slate-300 text-[11px] font-medium">cancel</button>
              </>
            ) : (
              <>
                <span className="flex-1">{c.label}</span>
                <span className="text-[10px] opacity-40">{c.key}</span>
                <button
                  onClick={() => { setEditingCatKey(c.key); setEditCatLabel(c.label); }}
                  className="text-indigo-400 hover:text-indigo-300 text-[11px] font-medium"
                >
                  edit
                </button>
                <button
                  onClick={() => onDeleteCategory(c.key)}
                  className="text-rose-400 hover:text-rose-300 text-[11px] font-medium"
                >
                  remove
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
