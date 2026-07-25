'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import TaskAssignModal from './TaskAssignModal';
import CompactCalendar from './schedule/CompactCalendar';
import SelectedDayTaskPanel from './schedule/SelectedDayTaskPanel';
import ExportFilterModal from './schedule/ExportFilterModal';
import CategoryManager from './schedule/CategoryManager';
import ErrorCard from './ErrorCard';
import { sydneyToday, sydneyTodayStr, MONTHS } from '../utils/scheduleDateUtils';
import { generateCopyText, downloadCSV, downloadDocx } from '../utils/scheduleExportUtils';

const DEFAULT_CATEGORIES = [
  { key: 'bathroom_deep_clean', label: 'Bathroom Deep Clean' },
  { key: 'vent_cleaning', label: 'Vent Cleaning' },
  { key: 'general_cleaning', label: 'General Cleaning' },
  { key: 'night_shift', label: 'Night Shift' },
  { key: 'overnight_maintenance', label: 'Overnight Maintenance' },
  { key: 'cockroach_spraying', label: 'Cockroach Spraying' },
  { key: 'ac_check', label: 'AC Check' },
  { key: 'hardware_check', label: 'Hardware Check' },
  { key: 'supplies', label: 'Supplies' },
  { key: 'bed_frame_check', label: 'Bed Frame Check' },
  { key: 'curtain_rod_check', label: 'Curtain Rod Check' },
  { key: 'other', label: 'Other' },
];

const STATUSES = [
  { value: '', label: 'All Statuses' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'incomplete', label: 'Incomplete' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'overdue', label: 'Overdue' },
];

export default function ScheduleView({ darkMode, scheduleExportRef, assignTrigger }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [filterProperty, setFilterProperty] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [generating, setGenerating] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);
  const toastTimer = React.useRef(null);
  const [viewMode, setViewMode] = useState('calendar');
  const [assignModal, setAssignModal] = useState(false);
  const [editTask, setEditTask] = useState(null);
  const [updateModal, setUpdateModal] = useState(null);
  const [updateText, setUpdateText] = useState('');
  const [updatingTask, setUpdatingTask] = useState(false);
  const [dynamicCategories, setDynamicCategories] = useState(DEFAULT_CATEGORIES);
  const [showCategoryEditor, setShowCategoryEditor] = useState(false);
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [editingCatKey, setEditingCatKey] = useState(null);
  const [editCatLabel, setEditCatLabel] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState({});

  const [exportModal, setExportModal] = useState(false);

  const sydneyNow = sydneyToday();
  const [calMonth, setCalMonth] = useState(sydneyNow.getMonth());
  const [calYear, setCalYear] = useState(sydneyNow.getFullYear());
  const [selectedDay, setSelectedDay] = useState(sydneyTodayStr());

  const [allProperties, setAllProperties] = useState(['Potts Point', 'Surry Hills', 'Darling Harbour', 'Central Sydney', 'The Pyrmont Budget Hotel', 'Olympic Hotel']);

  const showToast = (msg) => {
    setToastMsg(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), 3000);
  };

  const fetchTasks = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (filterProperty) params.set('propertyName', filterProperty);
      if (filterStatus) params.set('status', filterStatus);
      if (filterCategory) params.set('category', filterCategory);
      params.set('limit', '500');
      const res = await fetch(`/api/scheduled-tasks?${params}`);
      const data = await res.json();
      if (Array.isArray(data)) setTasks(data);
      setFetchError(null);
    } catch (err) {
      console.error('Failed:', err);
      setFetchError('Unable to connect');
    }
  }, [filterProperty, filterStatus, filterCategory]);

  useEffect(() => { (async () => { setLoading(true); await fetchTasks(); setLoading(false); })(); }, [fetchTasks]);

  useEffect(() => {
    if (assignTrigger > 0) setAssignModal(true);
  }, [assignTrigger]);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((data) => { if (Array.isArray(data) && data.length) setDynamicCategories(data); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetch('/api/properties')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data) && data.length) {
          const names = data.map((p) => p.name).filter(Boolean);
          if (names.length > 0) setAllProperties(names);
        }
      })
      .catch(() => {});
  }, []);

  const handleAssign = async (formData) => {
    try {
      const res = await fetch('/api/scheduled-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      if (res.ok) {
        showToast('Task assigned successfully');
        await fetchTasks();
        setAssignModal(false);
      } else {
        const d = await res.json().catch(() => ({}));
        showToast(d.error || `Server error (${res.status})`);
        throw new Error(d.error);
      }
    } catch (err) {
      if (!err.message?.startsWith('Server error')) {
        console.error('Assign task failed:', err);
        showToast('Network error - check console');
      }
      throw err;
    }
  };

  const handleEdit = async (formData) => {
    const res = await fetch(`/api/scheduled-tasks/${formData.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(formData),
    });
    if (res.ok) {
      showToast('Task updated successfully');
      await fetchTasks();
      setEditTask(null);
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || 'Update failed');
      throw new Error(d.error || 'Update failed');
    }
  };

  const handleAddUpdate = async (taskId) => {
    if (!updateText.trim() || updatingTask) return;
    const text = updateText.trim();
    setUpdatingTask(true);
    try {
      const res = await fetch(`/api/scheduled-tasks/${taskId}/updates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      const d = await res.json().catch(() => ({}));
      if (res.ok && d.success) {
        showToast('Update added');
        setUpdateText('');
        setUpdateModal(null);
        await fetchTasks();
      } else {
        showToast(d.error || 'Failed to add update');
      }
    } catch { showToast('Network error'); }
    setUpdatingTask(false);
  };

  const handleComplete = async (id) => {
    await fetch(`/api/scheduled-tasks/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'complete', completionNotes: '' }),
    });
    fetchTasks();
  };

  const handleIncomplete = async (id) => {
    const reason = prompt('Why is this task incomplete?');
    if (!reason) return;
    await fetch(`/api/scheduled-tasks/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'incomplete', reason }),
    });
    fetchTasks();
  };

  const handleFollowUp = async (taskId) => {
    const hours = prompt('Follow-up shift hours?', '5');
    if (!hours) return;
    await fetch('/api/scheduled-tasks/follow-up', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskId, shiftHours: parseInt(hours), assignedTo: 'Brema' }),
    });
    fetchTasks();
    showToast('Follow-up shift created');
  };

  const handleDelete = async (taskId, taskTitle) => {
    if (!confirm(`Delete task "${taskTitle}"? This cannot be undone.`)) return;
    try {
      const res = await fetch(`/api/scheduled-tasks/${taskId}`, { method: 'DELETE' });
      if (res.ok) {
        showToast('Task deleted');
        fetchTasks();
      } else {
        const d = await res.json();
        showToast(d.error || 'Failed to delete');
      }
    } catch { showToast('Network error'); }
  };

  const handleAddCategory = async () => {
    const label = newCategoryLabel.trim();
    if (!label) return;
    const key = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    try {
      const res = await fetch('/api/categories', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, label }),
      });
      if (res.ok) {
        const cat = await res.json();
        setDynamicCategories((prev) => [...prev, cat]);
        setNewCategoryLabel('');
        setShowCategoryEditor(false);
        showToast('Category added');
      } else {
        const d = await res.json();
        showToast(d.error || 'Failed');
      }
    } catch { showToast('Network error'); }
  };

  const handleDeleteCategory = async (key) => {
    if (!confirm('Delete this category?')) return;
    try {
      const res = await fetch('/api/categories', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
      });
      if (res.ok) {
        setDynamicCategories((prev) => prev.filter((c) => c.key !== key));
        if (filterCategory === key) setFilterCategory('');
        showToast('Category deleted');
      } else {
        const d = await res.json();
        showToast(d.error || 'Failed');
      }
    } catch { showToast('Network error'); }
  };

  const handleUpdateCategory = async (key) => {
    if (!editCatLabel.trim()) return;
    try {
      const res = await fetch('/api/categories', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, label: editCatLabel.trim() }),
      });
      if (res.ok) {
        const cat = await res.json();
        setDynamicCategories((prev) => prev.map((c) => (c.key === key ? { ...c, label: cat.label, icon: cat.icon } : c)));
        setEditingCatKey(null);
        showToast('Category updated');
      } else {
        const d = await res.json();
        showToast(d.error || 'Failed');
      }
    } catch { showToast('Network error'); }
  };

  const handleStatus = async (id, newStatus) => {
    await fetch(`/api/scheduled-tasks/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    });
    fetchTasks();
  };

  const handleToday = () => {
    const today = sydneyToday();
    setCalMonth(today.getMonth());
    setCalYear(today.getFullYear());
    setSelectedDay(sydneyTodayStr());
  };

  const copyToClipboard = (text, successMsg) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => showToast(successMsg || 'Copied to clipboard!'))
        .catch(() => {
          const textarea = document.createElement('textarea');
          textarea.value = text;
          textarea.style.position = 'fixed';
          textarea.style.opacity = '0';
          document.body.appendChild(textarea);
          textarea.select();
          try { document.execCommand('copy'); showToast(successMsg || 'Copied to clipboard!'); } catch { showToast('Failed to copy to clipboard.'); }
          document.body.removeChild(textarea);
        });
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try { document.execCommand('copy'); showToast(successMsg || 'Copied to clipboard!'); } catch { showToast('Failed to copy to clipboard.'); }
      document.body.removeChild(textarea);
    }
  };

  const handleExportCopy = (filter) => {
    const text = generateCopyText(tasks, filter);
    copyToClipboard(text, 'Schedule report copied to clipboard!');
  };

  const handleExportWord = async (filter) => {
    try {
      await downloadDocx(tasks, filter);
      showToast('Word document downloaded.');
    } catch (err) {
      console.error('Word export failed:', err);
      showToast('Word export failed. Check console.');
    }
  };

  const handleExportCsv = (filter) => {
    try {
      downloadCSV(tasks, filter);
      showToast('CSV file downloaded.');
    } catch (err) {
      console.error('CSV export failed:', err);
      showToast('CSV export failed. Check console.');
    }
  };

  useEffect(() => {
    if (scheduleExportRef) {
      scheduleExportRef.current = {
        copyData: () => setExportModal(true),
        exportWord: () => setExportModal(true),
        exportCsv: () => setExportModal(true),
      };
    }
  });

  const statusColor = (s) => {
    const m = {
      scheduled: darkMode ? 'bg-blue-500/10 text-blue-400' : 'bg-blue-50 text-blue-600',
      in_progress: darkMode ? 'bg-amber-500/10 text-amber-400' : 'bg-amber-50 text-amber-600',
      completed: darkMode ? 'bg-emerald-500/10 text-emerald-400' : 'bg-emerald-50 text-emerald-600',
      incomplete: darkMode ? 'bg-rose-500/10 text-rose-400' : 'bg-rose-50 text-rose-600',
      cancelled: darkMode ? 'bg-slate-500/10 text-slate-400' : 'bg-slate-100 text-slate-600',
      overdue: darkMode ? 'bg-red-500/20 text-red-400' : 'bg-red-50 text-red-600',
    };
    return m[s] || (darkMode ? 'bg-slate-500/10 text-slate-400' : 'bg-slate-100 text-slate-600');
  };

  const tasksByDate = useMemo(() => {
    const map = {};
    for (const t of tasks) {
      const d = t.scheduledStart;
      if (!d) continue;
      if (!map[d]) map[d] = [];
      map[d].push(t);
    }
    return map;
  }, [tasks]);

  const categoryGroups = useMemo(() => {
    const groups = {};
    const categories = [
      { key: 'bathroom_deep_clean', label: 'Bathroom Deep Clean', icon: 'shower' },
      { key: 'vent_cleaning', label: 'Vent Cleaning', icon: 'air' },
      { key: 'general_cleaning', label: 'General Cleaning', icon: 'cleaning_services' },
      { key: 'night_shift', label: 'Night Shift', icon: 'dark_mode' },
      { key: 'cockroach_spraying', label: 'Pest Control', icon: 'bug_report' },
      { key: 'ac_check', label: 'AC Check', icon: 'ac_unit' },
      { key: 'hardware_check', label: 'Hardware Check', icon: 'build' },
      { key: 'supplies', label: 'Supplies', icon: 'inventory_2' },
      { key: 'laundry_pod', label: 'Laundry Pod', icon: 'local_laundry_service' },
      { key: 'go_key_charge', label: 'Go-Key Charge', icon: 'key' },
      { key: 'bed_frame_check', label: 'Bed Frame Check', icon: 'bed' },
      { key: 'curtain_rod_check', label: 'Curtain Rod Check', icon: 'blinds' },
      { key: 'other', label: 'Other Tasks', icon: 'more_horiz' },
    ];
    categories.forEach((c) => { groups[c.key] = { ...c, tasks: [] }; });
    groups['__uncategorized__'] = { key: '__uncategorized__', label: 'Uncategorized', icon: 'label', tasks: [] };

    tasks.forEach((t) => {
      const key = t.category && groups[t.category] ? t.category : '__uncategorized__';
      groups[key].tasks.push(t);
    });

    return Object.values(groups).filter((g) => g.tasks.length > 0);
  }, [tasks]);

  const toggleCategory = (key) => {
    setCollapsedCategories((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const dayTasks = useMemo(() => {
    if (!selectedDay) return [];
    return tasksByDate[selectedDay] || [];
  }, [selectedDay, tasksByDate]);

  return (
    <div className="space-y-6">
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900/80 backdrop-blur-md text-white px-5 py-3 rounded-lg shadow-xl border border-white/10 text-sm font-medium">
          {toastMsg}
        </div>
      )}

      {/* Header */}
      <section className={`rounded-[28px] border p-5 md:p-6 shadow-sm backdrop-blur-xl ${darkMode ? 'border-white/10 bg-[#1a1d23]/75' : 'border-white/70 bg-white/70'}`}>
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h3 className="text-2xl font-black font-serif-display tracking-tight text-slate-900 dark:text-slate-100">Scheduled Activities</h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Daily and weekly cleaning and maintenance schedule.</p>
          </div>
          <div className="flex gap-2 flex-wrap items-center">
            <div className={`flex rounded-xl p-0.5 border ${darkMode ? 'bg-white/[0.04] border-white/[0.08]' : 'bg-slate-100 border-slate-200'}`}>
              <button onClick={() => setViewMode('list')} className={`px-4 py-2 rounded-[10px] text-[12px] font-semibold transition-all ${viewMode === 'list' ? (darkMode ? 'bg-white/10 text-white' : 'bg-white text-slate-900 shadow-sm') : (darkMode ? 'text-slate-400' : 'text-slate-500')}`}>
                List
              </button>
              <button onClick={() => setViewMode('calendar')} className={`px-4 py-2 rounded-[10px] text-[12px] font-semibold transition-all ${viewMode === 'calendar' ? (darkMode ? 'bg-white/10 text-white' : 'bg-white text-slate-900 shadow-sm') : (darkMode ? 'text-slate-400' : 'text-slate-500')}`}>
                Calendar
              </button>
            </div>
            <button onClick={() => setAssignModal(true)} className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-[13px] font-semibold transition-all active:scale-[0.97] ${darkMode ? 'bg-indigo-600 text-white hover:bg-indigo-500' : 'bg-slate-900 text-white hover:bg-slate-800'}`}>
              <span className="material-symbols-outlined select-none text-lg">add</span>
              Assign
            </button>
            <button onClick={() => setExportModal(true)} title="Copy report" className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-all active:scale-[0.97] border cursor-pointer ${darkMode ? 'border-white/10 text-slate-300 hover:bg-white/5' : 'border-slate-200 text-slate-600 hover:bg-slate-100'}`}>
              <span className="material-symbols-outlined select-none text-[18px]">content_copy</span>
            </button>
            <button onClick={() => setExportModal(true)} title="Download Word document" className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-[12px] font-semibold transition-all active:scale-[0.97] border cursor-pointer ${darkMode ? 'border-white/10 text-blue-400 hover:bg-blue-500/10' : 'border-blue-200 text-blue-600 hover:bg-blue-50'}`}>
              <span className="material-symbols-outlined select-none text-[18px]">download</span> Word
            </button>
            <button onClick={() => setExportModal(true)} title="Download CSV" className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-[12px] font-semibold transition-all active:scale-[0.97] border cursor-pointer ${darkMode ? 'border-white/10 text-emerald-400 hover:bg-emerald-500/10' : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'}`}>
              <span className="material-symbols-outlined select-none text-[18px]">download</span> CSV
            </button>
          </div>
        </div>

        <div className="mt-4 flex gap-2 lg:gap-4 flex-wrap">
          <select value={filterProperty} onChange={(e) => setFilterProperty(e.target.value)} className={`rounded-xl px-3 py-2 text-sm outline-none border ${darkMode ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'}`}>
            <option value="">All Properties</option>
            {allProperties.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={`rounded-xl px-3 py-2 text-sm outline-none border ${darkMode ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'}`}>
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className={`rounded-xl px-3 py-2 text-sm outline-none border ${darkMode ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-white border-slate-200 text-slate-800'}`}>
            <option value="">All Categories</option>
            {dynamicCategories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
          <button onClick={() => setShowCategoryEditor(!showCategoryEditor)} title="Manage categories" className={`rounded-xl px-2.5 py-2 text-sm border transition-all ${darkMode ? 'border-white/10 text-slate-400 hover:text-white hover:bg-white/5' : 'border-slate-200 text-slate-500 hover:text-slate-700 hover:bg-slate-50'}`}>
            <span className="material-symbols-outlined select-none text-[18px]">{showCategoryEditor ? 'close' : 'edit'}</span>
          </button>
          <span className={`text-sm self-center ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>{tasks.length} tasks</span>
        </div>

        {showCategoryEditor && (
          <div className="mt-3">
            <CategoryManager
              darkMode={darkMode}
              dynamicCategories={dynamicCategories}
              newCategoryLabel={newCategoryLabel}
              setNewCategoryLabel={setNewCategoryLabel}
              editingCatKey={editingCatKey}
              setEditingCatKey={setEditingCatKey}
              editCatLabel={editCatLabel}
              setEditCatLabel={setEditCatLabel}
              onAddCategory={handleAddCategory}
              onUpdateCategory={handleUpdateCategory}
              onDeleteCategory={handleDeleteCategory}
            />
          </div>
        )}
      </section>

      {/* Calendar View — Compact split layout */}
      {fetchError ? (
        <ErrorCard message="We could not connect to the service right now. Please try again shortly." onRetry={async () => { setLoading(true); setFetchError(null); await fetchTasks(); setLoading(false); }} darkMode={darkMode} />
      ) : viewMode === 'calendar' && (
        <section className={`rounded-[28px] border p-4 md:p-5 shadow-sm backdrop-blur-xl ${darkMode ? 'border-white/10 bg-[#1a1d23]/75' : 'border-white/70 bg-white/70'}`}>
          <div className="flex flex-col lg:flex-row gap-5 lg:gap-6">
            {/* Left: Compact Calendar */}
            <div className="flex-shrink-0 w-full lg:w-[38%]">
              <CompactCalendar
                darkMode={darkMode}
                calMonth={calMonth}
                calYear={calYear}
                selectedDay={selectedDay}
                tasksByDate={tasksByDate}
                onMonthChange={(m, y) => { setCalMonth(m); setCalYear(y); }}
                onDaySelect={setSelectedDay}
                onToday={handleToday}
              />
            </div>

            {/* Right: Selected Day Task Panel */}
            <div className={`flex-1 min-h-0 lg:border-l ${darkMode ? 'lg:border-white/[0.06]' : 'lg:border-slate-100'} lg:pl-6`}>
              <SelectedDayTaskPanel
                darkMode={darkMode}
                selectedDay={selectedDay}
                dayTasks={dayTasks}
                onAssign={() => setAssignModal(true)}
                onEditTask={setEditTask}
                onComplete={handleComplete}
                onIncomplete={handleIncomplete}
                onFollowUp={handleFollowUp}
                onAddUpdate={(taskId) => { setUpdateModal(taskId); setUpdateText(''); }}
                onStatusChange={handleStatus}
                onDelete={handleDelete}
                statusColors={statusColor}
              />
            </div>
          </div>
        </section>
      )}

      {/* List View */}
      {!fetchError && viewMode === 'list' && (
        <section className="space-y-6">
          {loading ? (
            <p className="text-center text-slate-400 py-8">Loading...</p>
          ) : tasks.length === 0 ? (
            <p className="text-center text-slate-400 py-8">No tasks found. Assign a task or generate from the top bar.</p>
          ) : (
            categoryGroups.map((group) => {
              const isCollapsed = collapsedCategories[group.key];
              const completed = group.tasks.filter((t) => t.status === 'completed' || t.status === 'cancelled').length;
              const active = group.tasks.length - completed;
              return (
                <div key={group.key}>
                  <button
                    onClick={() => toggleCategory(group.key)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl border transition-all ${darkMode ? 'border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.04]' : 'border-slate-100 bg-slate-50/50 hover:bg-slate-50'}`}
                  >
                    <span className="material-symbols-outlined select-none text-[20px] text-slate-400">{group.icon}</span>
                    <span className={`flex-1 text-left text-[14px] font-bold ${darkMode ? 'text-slate-200' : 'text-slate-700'}`}>{group.label}</span>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${darkMode ? 'bg-white/10 text-slate-300' : 'bg-slate-200 text-slate-600'}`}>{active} active</span>
                    {completed > 0 && <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${darkMode ? 'bg-emerald-500/10 text-emerald-400' : 'bg-emerald-100 text-emerald-700'}`}>{completed} done</span>}
                    <span className={`material-symbols-outlined select-none text-[18px] transition-transform ${darkMode ? 'text-slate-500' : 'text-slate-400'} ${isCollapsed ? '' : 'rotate-180'}`}>expand_more</span>
                  </button>

                  {!isCollapsed && (
                    <div className="space-y-2 mt-2">
                      {group.tasks.map((task) => (
                        <article key={task.id} className={`rounded-2xl border p-4 shadow-sm ${task.status === 'overdue' ? (darkMode ? 'border-red-500/20 bg-red-500/[0.03]' : 'border-red-200 bg-red-50') : (darkMode ? 'border-white/10 bg-[#1a1d23]/75' : 'border-white/70 bg-white/70')}`}>
                          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="font-bold text-slate-900 dark:text-slate-100 truncate">{task.title}</h4>
                                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${statusColor(task.status)}`}>{task.status.replace('_', ' ')}</span>
                                {task.priority === 'high' && <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-500">High</span>}
                                {task.generatedSource && task.generatedSource !== 'ui' && <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400">auto</span>}
                              </div>
                              <div className="flex gap-3 text-xs text-slate-400 mt-1 flex-wrap">
                                {task.propertyName && <span>{task.propertyName}</span>}
                                {task.assigneeName && <span>Assignee: {task.assigneeName}</span>}
                                {task.scheduledStart && <span>{task.scheduledStart}</span>}
                                {task.shift && <span>Shift: {task.shift}</span>}
                                {task.category && <span className="uppercase opacity-60">{task.category.replace(/_/g, ' ')}</span>}
                                {task.recurrenceReference && <span className="text-violet-400">{formatRecurrence(task.recurrenceReference)}</span>}
                                {task.parentTaskId && <span className="text-amber-400">Follow-up</span>}
                              </div>
                            </div>
                            <div className="flex gap-2 flex-shrink-0 flex-wrap items-center">
                              <button onClick={() => setEditTask(task)} className="rounded-xl bg-indigo-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 transition-all active:scale-[0.97] border border-indigo-500/20" title="Edit task">
                                <span className="material-symbols-outlined select-none text-[14px]">edit</span>
                              </button>
                              <button onClick={() => handleDelete(task.id, task.title)} className="rounded-xl bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-all active:scale-[0.97] border border-rose-500/20" title="Delete task">
                                <span className="material-symbols-outlined select-none text-[14px]">delete</span>
                              </button>
                              <button onClick={() => { setUpdateModal(task.id); setUpdateText(''); }} className="rounded-xl bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/20 transition-all active:scale-[0.97] border border-cyan-500/20" title="Add update">
                                <span className="material-symbols-outlined select-none text-[14px]">chat</span>
                              </button>
                              {(task.status === 'scheduled' || task.status === 'in_progress') && (
                                <button onClick={() => handleComplete(task.id)} className="rounded-xl bg-emerald-500/10 px-3 py-1.5 text-[12px] font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-all active:scale-[0.97] border border-emerald-500/20">Complete</button>
                              )}
                              {task.status === 'scheduled' && (
                                <button onClick={() => handleIncomplete(task.id)} className="rounded-xl bg-rose-500/10 px-3 py-1.5 text-[12px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-all active:scale-[0.97] border border-rose-500/20">Incomplete</button>
                              )}
                              {task.status === 'incomplete' && (
                                <button onClick={() => handleFollowUp(task.id)} className="rounded-xl bg-violet-500/10 px-3 py-1.5 text-[12px] font-semibold text-violet-600 dark:text-violet-400 hover:bg-violet-500/20 transition-all active:scale-[0.97] border border-violet-500/20">Follow-up</button>
                              )}
                            </div>
                          </div>
                          {task.description && <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">{task.description}</p>}
                          {task.updates && Array.isArray(task.updates) && task.updates.length > 0 && (
                            <div className={`mt-3 border-t pt-2 ${darkMode ? 'border-white/[0.06]' : 'border-slate-100'}`}>
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Updates</p>
                              {task.updates.map((u, i) => (
                                <div key={i} className={`text-[11px] mb-1.5 pl-2 border-l-2 ${darkMode ? 'border-cyan-500/30 text-slate-300' : 'border-cyan-500/40 text-slate-600'}`}>
                                  <p>{u.text}</p>
                                  <p className="text-[9px] text-slate-500 dark:text-slate-500 mt-0.5">— {u.by}, {new Date(u.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
                                </div>
                              ))}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}

      <TaskAssignModal open={assignModal} onClose={() => setAssignModal(false)} onSave={handleAssign} darkMode={darkMode} />
      <TaskAssignModal open={!!editTask} onClose={() => setEditTask(null)} onSave={handleEdit} darkMode={darkMode} task={editTask} />

      {updateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className={`w-full max-w-sm rounded-2xl shadow-2xl border overflow-hidden ${darkMode ? 'bg-[#1c1f26] border-white/[0.08]' : 'bg-white border-slate-200'}`}>
            <div className={`flex items-center justify-between px-5 py-4 border-b ${darkMode ? 'border-white/[0.06]' : 'border-slate-100'}`}>
              <h3 className={`text-base font-bold ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>Add Update</h3>
              <button onClick={() => { setUpdateModal(null); setUpdateText(''); }} className={`w-8 h-8 rounded-lg flex items-center justify-center ${darkMode ? 'hover:bg-white/10 text-slate-400' : 'hover:bg-slate-100 text-slate-500'}`}>
                <span className="material-symbols-outlined select-none text-lg">close</span>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <textarea value={updateText} onChange={(e) => setUpdateText(e.target.value)} rows={3} placeholder="What's the update?" className={`w-full rounded-xl px-3.5 py-2.5 text-[13px] outline-none transition-colors resize-none ${darkMode ? 'bg-white/[0.05] border border-white/[0.08] text-slate-200 focus:border-cyan-500/40' : 'bg-slate-50 border border-slate-200 text-slate-800 focus:border-cyan-300'}`} autoFocus />
              <div className="flex gap-3">
                <button onClick={() => { setUpdateModal(null); setUpdateText(''); }} className={`flex-1 py-2.5 rounded-xl text-[13px] font-semibold border transition-colors ${darkMode ? 'border-white/[0.08] text-slate-400 hover:bg-white/[0.04]' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`} disabled={updatingTask}>
                  Cancel
                </button>
                <button onClick={() => handleAddUpdate(updateModal)} disabled={updatingTask || !updateText.trim()} className={`flex-1 py-2.5 rounded-xl text-[13px] font-semibold text-white transition-all active:scale-[0.97] ${darkMode ? 'bg-cyan-600 hover:bg-cyan-500' : 'bg-slate-900 hover:bg-slate-800'} disabled:opacity-40`}>
                  {updatingTask ? 'Saving...' : 'Add Update'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ExportFilterModal
        open={exportModal}
        onClose={() => setExportModal(false)}
        onCopy={handleExportCopy}
        onWord={handleExportWord}
        onCsv={handleExportCsv}
        darkMode={darkMode}
        tasks={tasks}
        properties={allProperties}
        dynamicCategories={dynamicCategories}
        selectedDay={selectedDay}
      />
    </div>
  );
}

function formatRecurrence(ref) {
  if (!ref) return null;
  if (ref === 'none') return 'Once';
  const parts = ref.split(':');
  const type = parts[0];
  const count = parseInt(parts[1]) || 1;
  const unit = parts[2] || 'days';
  if (type === 'daily') return count === 1 ? 'Daily' : `Every ${count} days`;
  if (type === 'weekly') return count === 1 ? 'Weekly' : `Every ${count} weeks`;
  if (type === 'biweekly') return 'Every 2 weeks';
  if (type === 'monthly') return count === 1 ? 'Monthly' : `Every ${count} months`;
  if (type === 'custom') return `Every ${count} ${unit}`;
  return 'Recurring';
}
