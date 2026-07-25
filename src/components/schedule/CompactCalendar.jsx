'use client';

import React from 'react';
import { MONTHS, DAYS, sydneyTodayStr } from '../../utils/scheduleDateUtils';

export default function CompactCalendar({
  darkMode,
  calMonth,
  calYear,
  selectedDay,
  tasksByDate,
  onMonthChange,
  onDaySelect,
  onToday,
}) {
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay();
  const calDays = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const todayStr = sydneyTodayStr();

  const prevMonth = () => {
    const prev = new Date(calYear, calMonth - 1, 1);
    onMonthChange(prev.getMonth(), prev.getFullYear());
  };

  const nextMonth = () => {
    const next = new Date(calYear, calMonth + 1, 1);
    onMonthChange(next.getMonth(), next.getFullYear());
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between mb-3">
        <button
          onClick={prevMonth}
          aria-label="Previous month"
          className={`p-1.5 rounded-lg hover:bg-white/5 transition-colors ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}
        >
          <span className="material-symbols-outlined select-none text-lg">chevron_left</span>
        </button>
        <h4 className={`text-sm font-bold ${darkMode ? 'text-slate-200' : 'text-slate-800'}`}>
          {MONTHS[calMonth]} {calYear}
        </h4>
        <button
          onClick={nextMonth}
          aria-label="Next month"
          className={`p-1.5 rounded-lg hover:bg-white/5 transition-colors ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}
        >
          <span className="material-symbols-outlined select-none text-lg">chevron_right</span>
        </button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 mb-0.5">
        {DAYS.map((d) => (
          <p key={d} className="text-center text-[9px] font-bold text-slate-400 uppercase tracking-wider py-0.5">
            {d.slice(0, 2)}
          </p>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-0.5 flex-1">
        {Array.from({ length: firstDayOfWeek }, (_, i) => (
          <div key={`e${i}`} className="aspect-square" />
        ))}
        {calDays.map((d) => {
          const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const dayTasks = tasksByDate[iso] || [];
          const isToday = iso === todayStr;
          const isSelected = selectedDay === iso;

          const taskCount = dayTasks.length;
          const completedCount = dayTasks.filter((t) => t.status === 'completed').length;
          const overdueCount = dayTasks.filter((t) => t.status === 'overdue').length;
          const activeCount = taskCount - completedCount;

          return (
            <button
              key={d}
              onClick={() => onDaySelect(isSelected ? null : iso)}
              aria-label={`${d} ${MONTHS[calMonth]} ${taskCount} tasks`}
              className={`aspect-square rounded-lg p-0.5 flex flex-col overflow-hidden transition-all cursor-pointer text-left ${
                isSelected
                  ? darkMode
                    ? 'ring-2 ring-indigo-400 bg-indigo-500/10'
                    : 'ring-2 ring-indigo-500 bg-indigo-100'
                  : isToday
                    ? darkMode
                      ? 'ring-1 ring-indigo-500/30 bg-indigo-500/5'
                      : 'ring-1 ring-indigo-300 bg-indigo-50'
                    : darkMode
                      ? 'hover:bg-white/[0.04]'
                      : 'hover:bg-slate-50'
              }`}
            >
              <span
                className={`text-[10px] font-semibold self-end px-0.5 ${isToday ? (darkMode ? 'text-indigo-400' : 'text-indigo-600') : darkMode ? 'text-slate-400' : 'text-slate-600'}`}
              >
                {d}
              </span>
              {taskCount > 0 && (
                <div className="flex-1 flex flex-col justify-end gap-[1px] pb-0.5">
                  {activeCount > 0 && (
                    <div
                      className={`h-1 rounded-full ${darkMode ? 'bg-amber-400/60' : 'bg-amber-500/60'}`}
                      style={{ width: `${Math.min(100, (activeCount / Math.max(taskCount, 1)) * 100)}%` }}
                      title={`${activeCount} active`}
                    />
                  )}
                  {completedCount > 0 && (
                    <div
                      className={`h-1 rounded-full ${darkMode ? 'bg-emerald-400/60' : 'bg-emerald-500/60'}`}
                      style={{ width: `${Math.min(100, (completedCount / Math.max(taskCount, 1)) * 100)}%` }}
                      title={`${completedCount} completed`}
                    />
                  )}
                  {overdueCount > 0 && (
                    <div
                      className="h-1 rounded-full bg-red-400/60"
                      style={{ width: `${Math.min(100, (overdueCount / Math.max(taskCount, 1)) * 100)}%` }}
                      title={`${overdueCount} overdue`}
                    />
                  )}
                  <span className={`text-[8px] font-medium ${darkMode ? 'text-slate-500' : 'text-slate-500'}`}>
                    {taskCount}
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>

      <button
        onClick={onToday}
        className={`mt-2 w-full text-[10px] font-semibold py-1.5 rounded-xl border transition-all ${
          darkMode
            ? 'border-white/10 text-slate-400 hover:bg-white/5 hover:text-slate-200'
            : 'border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-700'
        }`}
      >
        Today
      </button>
    </div>
  );
}
