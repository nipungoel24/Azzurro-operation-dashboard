'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { sydneyTodayStr, tomorrowStr, firstOfMonth, sydneyFormatted } from '../../utils/scheduleDateUtils';
import { buildExportFilter, applyExportFilter } from '../../utils/scheduleFilterUtils';
import { saveExportFilter, loadExportFilter } from '../../utils/scheduleExportUtils';

const DATE_MODES = [
  { value: 'today', label: 'Today' },
  { value: 'selected', label: 'Selected calendar date' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'this_week', label: 'This week' },
  { value: 'next_seven', label: 'Next seven days' },
  { value: 'this_month', label: 'Current month' },
  { value: 'specific', label: 'Specific date' },
  { value: 'range', label: 'Date range' },
  { value: 'all', label: 'All dates' },
];

const STATUSES = [
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'incomplete', label: 'Incomplete' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'overdue', label: 'Overdue' },
];

const SHIFTS = ['morning', 'afternoon', 'night', 'overnight'];

export default function ExportFilterModal({
  open,
  onClose,
  onCopy,
  onWord,
  onCsv,
  darkMode,
  tasks,
  properties,
  dynamicCategories,
  selectedDay,
  showAdvanced = false,
}) {
  const [dateMode, setDateMode] = useState('today');
  const [startDate, setStartDate] = useState(sydneyTodayStr());
  const [endDate, setEndDate] = useState(sydneyTodayStr());
  const [selectedProperties, setSelectedProperties] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState([]);
  const [selectedStatuses, setSelectedStatuses] = useState([]);
  const [selectedShifts, setSelectedShifts] = useState([]);
  const [assigneeInput, setAssigneeInput] = useState('');
  const [includeCompleted, setIncludeCompleted] = useState(true);
  const [includeCancelled, setIncludeCancelled] = useState(true);
  const [includeUndated, setIncludeUndated] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!open) return;
    const stored = loadExportFilter();
    if (stored) {
      setDateMode(stored.dateMode || 'today');
      setStartDate(stored.startDate || sydneyTodayStr());
      setEndDate(stored.endDate || sydneyTodayStr());
      setSelectedProperties(stored.propertyNames || []);
      setSelectedCategories(stored.categories || []);
      setSelectedStatuses(stored.statuses || []);
      setSelectedShifts(stored.shifts || []);
      setAssigneeInput(stored.assignees?.[0] || '');
      setIncludeCompleted(stored.includeCompleted ?? true);
      setIncludeCancelled(stored.includeCancelled ?? true);
      setIncludeUndated(stored.includeUndated ?? false);
    } else {
      if (selectedDay) {
        setDateMode('selected');
        setStartDate(selectedDay);
        setEndDate(selectedDay);
      }
    }
  }, [open, selectedDay]);

  const currentFilter = useMemo(() => {
    const assignees = assigneeInput.trim() ? [assigneeInput.trim()] : [];
    return buildExportFilter({
      dateMode,
      startDate,
      endDate,
      propertyNames: selectedProperties,
      categories: selectedCategories,
      statuses: selectedStatuses,
      shifts: selectedShifts,
      assignees,
      includeCompleted,
      includeCancelled,
      includeUndated,
    });
  }, [dateMode, startDate, endDate, selectedProperties, selectedCategories, selectedStatuses, selectedShifts, assigneeInput, includeCompleted, includeCancelled, includeUndated]);

  const matchingTasks = useMemo(() => applyExportFilter(tasks, currentFilter), [tasks, currentFilter]);

  const availableAssignees = useMemo(() => {
    const names = new Set();
    tasks.forEach((t) => { if (t.assigneeName) names.add(t.assigneeName); });
    return [...names].sort();
  }, [tasks]);

  const toggleMulti = (setter, list, item) => {
    setter((prev) => (prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]));
  };

  const handleAction = (mode) => {
    const filter = { ...currentFilter };
    saveExportFilter(filter);
    if (mode === 'copy') onCopy(filter);
    else if (mode === 'word') onWord(filter);
    else if (mode === 'csv') onCsv(filter);
    onClose();
  };

  const handleReset = () => {
    setDateMode('today');
    setStartDate(sydneyTodayStr());
    setEndDate(sydneyTodayStr());
    setSelectedProperties([]);
    setSelectedCategories([]);
    setSelectedStatuses([]);
    setSelectedShifts([]);
    setAssigneeInput('');
    setIncludeCompleted(true);
    setIncludeCancelled(true);
    setIncludeUndated(false);
    try { sessionStorage.removeItem('schedule_export_filter'); } catch {}
  };

  if (!open) return null;

  const selectCls = `w-full rounded-xl px-3 py-2 text-[13px] outline-none border transition-colors ${darkMode ? 'bg-white/[0.05] border-white/[0.08] text-slate-200 focus:border-indigo-500/40' : 'bg-slate-50 border border-slate-200 text-slate-800 focus:border-indigo-300'}`;
  const inputCls = `w-full rounded-xl px-3.5 py-2.5 text-[13px] outline-none transition-colors ${darkMode ? 'bg-white/[0.05] border border-white/[0.08] text-slate-200 focus:border-indigo-500/40' : 'bg-slate-50 border border-slate-200 text-slate-800 focus:border-indigo-300'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className={`w-full max-w-xl rounded-2xl shadow-2xl border overflow-hidden animate-fade-in-up ${darkMode ? 'bg-[#1c1f26] border-white/[0.08]' : 'bg-white border-slate-200'}`}>
        <div className={`flex items-center justify-between px-5 py-4 border-b ${darkMode ? 'border-white/[0.06]' : 'border-slate-100'}`}>
          <h3 className={`text-base font-bold ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>Export &amp; Copy</h3>
          <button onClick={onClose} className={`w-8 h-8 rounded-lg flex items-center justify-center ${darkMode ? 'hover:bg-white/10 text-slate-400' : 'hover:bg-slate-100 text-slate-500'}`}>
            <span className="material-symbols-outlined select-none text-lg">close</span>
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          {/* Date Selection */}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Date Range</label>
            <select value={dateMode} onChange={(e) => setDateMode(e.target.value)} className={selectCls}>
              {DATE_MODES.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
            {(dateMode === 'specific' || dateMode === 'range' || dateMode === 'selected') && (
              <div className="grid grid-cols-2 gap-2 mt-2">
                <div>
                  <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">Start</label>
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
                </div>
                {(dateMode === 'range') && (
                  <div>
                    <label className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">End</label>
                    <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputCls} />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Property Selection */}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Properties</label>
            <div className="flex flex-wrap gap-1.5">
              {properties.map((p) => (
                <button
                  key={p}
                  onClick={() => toggleMulti(setSelectedProperties, selectedProperties, p)}
                  className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-all ${
                    selectedProperties.includes(p)
                      ? darkMode ? 'bg-indigo-600/20 border-indigo-500/30 text-indigo-300' : 'bg-indigo-50 border-indigo-300 text-indigo-700'
                      : darkMode ? 'border-white/[0.06] text-slate-400 hover:text-slate-200' : 'border-slate-200 text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Category Selection */}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Categories</label>
            <div className="flex flex-wrap gap-1.5">
              {dynamicCategories.map((c) => (
                <button
                  key={c.key}
                  onClick={() => toggleMulti(setSelectedCategories, selectedCategories, c.key)}
                  className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-all ${
                    selectedCategories.includes(c.key)
                      ? darkMode ? 'bg-indigo-600/20 border-indigo-500/30 text-indigo-300' : 'bg-indigo-50 border-indigo-300 text-indigo-700'
                      : darkMode ? 'border-white/[0.06] text-slate-400 hover:text-slate-200' : 'border-slate-200 text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Advanced Options */}
          <button
            onClick={() => setExpanded(!expanded)}
            className={`flex items-center gap-1.5 text-[11px] font-semibold transition-colors ${darkMode ? 'text-slate-400 hover:text-slate-200' : 'text-slate-500 hover:text-slate-700'}`}
          >
            <span className="material-symbols-outlined select-none text-base">{expanded ? 'expand_less' : 'expand_more'}</span>
            Advanced filters
          </button>

          {expanded && (
            <div className="space-y-3 pl-1">
              {/* Status */}
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Status</label>
                <div className="flex flex-wrap gap-1.5">
                  {STATUSES.map((s) => (
                    <button
                      key={s.value}
                      onClick={() => toggleMulti(setSelectedStatuses, selectedStatuses, s.value)}
                      className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-all ${
                        selectedStatuses.includes(s.value)
                          ? darkMode ? 'bg-indigo-600/20 border-indigo-500/30 text-indigo-300' : 'bg-indigo-50 border-indigo-300 text-indigo-700'
                          : darkMode ? 'border-white/[0.06] text-slate-400 hover:text-slate-200' : 'border-slate-200 text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Shift */}
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Shift</label>
                <div className="flex flex-wrap gap-1.5">
                  {SHIFTS.map((s) => (
                    <button
                      key={s}
                      onClick={() => toggleMulti(setSelectedShifts, selectedShifts, s)}
                      className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-all ${
                        selectedShifts.includes(s)
                          ? darkMode ? 'bg-indigo-600/20 border-indigo-500/30 text-indigo-300' : 'bg-indigo-50 border-indigo-300 text-indigo-700'
                          : darkMode ? 'border-white/[0.06] text-slate-400 hover:text-slate-200' : 'border-slate-200 text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Assignee */}
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5 block">Assignee</label>
                <select value={assigneeInput} onChange={(e) => setAssigneeInput(e.target.value)} className={selectCls}>
                  <option value="">Any</option>
                  {availableAssignees.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </div>

              {/* Toggles */}
              <div className="space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={includeCompleted} onChange={(e) => setIncludeCompleted(e.target.checked)} className="rounded" />
                  <span className={`text-[12px] ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>Include completed tasks</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={includeCancelled} onChange={(e) => setIncludeCancelled(e.target.checked)} className="rounded" />
                  <span className={`text-[12px] ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>Include cancelled tasks</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={includeUndated} onChange={(e) => setIncludeUndated(e.target.checked)} className="rounded" />
                  <span className={`text-[12px] ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>Include tasks without a date</span>
                </label>
              </div>
            </div>
          )}

          {/* Preview */}
          <div className={`rounded-xl border p-3 ${darkMode ? 'border-white/[0.06] bg-white/[0.02]' : 'border-slate-100 bg-slate-50'}`}>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Preview</p>
            <div className={`text-[12px] space-y-1 ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
              <p><strong>{matchingTasks.length}</strong> matching task{matchingTasks.length !== 1 ? 's' : ''}</p>
              {currentFilter.startDate && (
                <p>Date: {currentFilter.startDate}{currentFilter.endDate && currentFilter.endDate !== currentFilter.startDate ? ` to ${currentFilter.endDate}` : ''}</p>
              )}
              {currentFilter.propertyNames.length > 0 && (
                <p>Properties: {currentFilter.propertyNames.join(', ')}</p>
              )}
              {currentFilter.categories.length > 0 && (
                <p>Categories: {currentFilter.categories.join(', ')}</p>
              )}
              <p>Completed: {includeCompleted ? 'Included' : 'Excluded'} | Cancelled: {includeCancelled ? 'Included' : 'Excluded'}</p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className={`flex gap-2 p-4 border-t ${darkMode ? 'border-white/[0.06]' : 'border-slate-100'}`}>
          <button
            onClick={handleReset}
            className={`px-3 py-2.5 rounded-xl text-[12px] font-semibold border transition-colors ${darkMode ? 'border-white/[0.08] text-slate-400 hover:bg-white/[0.04]' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}
          >
            Reset Filters
          </button>
          <div className="flex-1" />
          <button
            onClick={() => handleAction('copy')}
            disabled={matchingTasks.length === 0}
            title="Copy to clipboard"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-[12px] font-semibold transition-all active:scale-[0.97] border disabled:opacity-30 disabled:cursor-not-allowed ${
              darkMode ? 'border-white/10 text-slate-300 hover:bg-white/5' : 'border-slate-200 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <span className="material-symbols-outlined select-none text-[16px]">content_copy</span> Copy
          </button>
          <button
            onClick={() => handleAction('word')}
            disabled={matchingTasks.length === 0}
            title="Download Word document"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-[12px] font-semibold transition-all active:scale-[0.97] border disabled:opacity-30 disabled:cursor-not-allowed ${
              darkMode ? 'border-white/10 text-blue-400 hover:bg-blue-500/10' : 'border-blue-200 text-blue-600 hover:bg-blue-50'
            }`}
          >
            <span className="material-symbols-outlined select-none text-[16px]">download</span> Word
          </button>
          <button
            onClick={() => handleAction('csv')}
            disabled={matchingTasks.length === 0}
            title="Download CSV"
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-[12px] font-semibold transition-all active:scale-[0.97] border disabled:opacity-30 disabled:cursor-not-allowed ${
              darkMode ? 'border-white/10 text-emerald-400 hover:bg-emerald-500/10' : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
            }`}
          >
            <span className="material-symbols-outlined select-none text-[16px]">download</span> CSV
          </button>
        </div>
      </div>
    </div>
  );
}
