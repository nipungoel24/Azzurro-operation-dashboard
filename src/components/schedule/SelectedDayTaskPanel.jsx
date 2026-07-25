'use client';

import React from 'react';
import { sydneyLongFormatted } from '../../utils/scheduleDateUtils';

export default function SelectedDayTaskPanel({
  darkMode,
  selectedDay,
  dayTasks = [],
  onAssign,
  onEditTask,
  onComplete,
  onIncomplete,
  onFollowUp,
  onAddUpdate,
  onStatusChange,
  onDelete,
  statusColors,
}) {
  const selDate = selectedDay ? new Date(selectedDay + 'T00:00:00') : null;
  const formatted = selDate ? sydneyLongFormatted(selectedDay) : '';

  const scheduled = dayTasks.filter((t) => t.status === 'scheduled').length;
  const inProgress = dayTasks.filter((t) => t.status === 'in_progress').length;
  const completed = dayTasks.filter((t) => t.status === 'completed').length;
  const overdue = dayTasks.filter((t) => t.status === 'overdue').length;

  return (
    <div className="flex flex-col h-full">
      {selectedDay ? (
        <>
          <div className="flex items-center justify-between mb-4 flex-shrink-0">
            <div>
              <h3 className={`text-base font-bold font-serif-display ${darkMode ? 'text-slate-100' : 'text-slate-800'}`}>
                Tasks for {formatted}
              </h3>
              <div className="flex gap-2 mt-1 flex-wrap">
                <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${darkMode ? 'bg-white/10 text-slate-300' : 'bg-slate-200 text-slate-600'}`}>
                  {dayTasks.length} total
                </span>
                {scheduled > 0 && (
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${darkMode ? 'bg-blue-500/10 text-blue-400' : 'bg-blue-50 text-blue-600'}`}>
                    {scheduled} scheduled
                  </span>
                )}
                {inProgress > 0 && (
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${darkMode ? 'bg-amber-500/10 text-amber-400' : 'bg-amber-50 text-amber-600'}`}>
                    {inProgress} in progress
                  </span>
                )}
                {completed > 0 && (
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${darkMode ? 'bg-emerald-500/10 text-emerald-400' : 'bg-emerald-100 text-emerald-700'}`}>
                    {completed} done
                  </span>
                )}
                {overdue > 0 && (
                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${darkMode ? 'bg-red-500/20 text-red-400' : 'bg-red-50 text-red-600'}`}>
                    {overdue} overdue
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 min-h-0">
            {dayTasks.length === 0 ? (
              <div className={`text-center py-8 rounded-xl border border-dashed ${darkMode ? 'border-white/[0.06] text-slate-500' : 'border-slate-200 text-slate-400'}`}>
                <span className="material-symbols-outlined select-none text-3xl mb-2 block opacity-40">event_busy</span>
                <p className="text-xs font-medium">No activities scheduled for this day</p>
                <button
                  onClick={onAssign}
                  className={`mt-3 text-[11px] font-semibold px-3 py-1.5 rounded-xl transition-colors ${darkMode ? 'bg-indigo-600/20 text-indigo-400 hover:bg-indigo-600/30' : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100'}`}
                >
                  + Assign Task
                </button>
              </div>
            ) : (
              dayTasks.map((task) => (
                <article
                  key={task.id}
                  className={`rounded-2xl border p-3 shadow-sm ${
                    task.status === 'overdue'
                      ? darkMode
                        ? 'border-red-500/20 bg-red-500/[0.03]'
                        : 'border-red-200 bg-red-50'
                      : darkMode
                        ? 'border-white/10 bg-[#1a1d23]/75'
                        : 'border-white/70 bg-white/70'
                  }`}
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-bold text-[13px] text-slate-900 dark:text-slate-100 truncate flex-1">
                        {task.title}
                      </h4>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${statusColors(task.status)}`}>
                        {task.status.replace('_', ' ')}
                      </span>
                      {task.priority === 'high' && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-500">High</span>
                      )}
                    </div>

                    <div className="flex gap-2 text-[10px] text-slate-400 flex-wrap">
                      {task.propertyName && <span>{task.propertyName}</span>}
                      {task.shift && <span>Shift: {task.shift}</span>}
                      {task.assigneeName && <span>Assignee: {task.assigneeName}</span>}
                      {task.category && <span className="uppercase opacity-60">{task.category.replace(/_/g, ' ')}</span>}
                    </div>

                    {task.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">{task.description}</p>
                    )}
                    {task.incompleteReason && (
                      <p className="text-xs text-rose-400">Reason: {task.incompleteReason}</p>
                    )}
                    {task.completionNotes && (
                      <p className="text-xs text-emerald-400">Notes: {task.completionNotes}</p>
                    )}
                    {task.updates && Array.isArray(task.updates) && task.updates.length > 0 && (
                      <div className={`mt-2 border-t pt-2 ${darkMode ? 'border-white/[0.06]' : 'border-slate-100'}`}>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Updates</p>
                        {task.updates.map((u, i) => (
                          <div key={i} className={`text-[10px] mb-1 pl-2 border-l-2 ${darkMode ? 'border-cyan-500/30 text-slate-300' : 'border-cyan-500/40 text-slate-600'}`}>
                            <p>{u.text}</p>
                            <p className="text-[9px] text-slate-500 dark:text-slate-500 mt-0.5">
                              — {u.by}, {new Date(u.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex gap-1.5 flex-wrap mt-1">
                      <button
                        onClick={() => onEditTask?.(task)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-all ${darkMode ? 'bg-indigo-500/10 text-indigo-400 hover:bg-indigo-500/20 border border-indigo-500/20' : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100'}`}
                        title="Edit task"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => onAddUpdate?.(task.id)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-all ${darkMode ? 'bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20 border border-cyan-500/20' : 'bg-cyan-50 text-cyan-600 hover:bg-cyan-100'}`}
                        title="Add update"
                      >
                        Update
                      </button>
                      <button
                        onClick={() => onDelete?.(task.id, task.title)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-all ${darkMode ? 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 border border-rose-500/20' : 'bg-rose-50 text-rose-600 hover:bg-rose-100'}`}
                        title="Delete task"
                      >
                        Delete
                      </button>
                      {(task.status === 'scheduled' || task.status === 'in_progress') && (
                        <button
                          onClick={() => onComplete?.(task.id)}
                          className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-all ${darkMode ? 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20' : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'}`}
                        >
                          Complete
                        </button>
                      )}
                      {task.status === 'scheduled' && (
                        <button
                          onClick={() => onIncomplete?.(task.id)}
                          className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-all ${darkMode ? 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 border border-rose-500/20' : 'bg-rose-50 text-rose-600 hover:bg-rose-100'}`}
                        >
                          Incomplete
                        </button>
                      )}
                      {task.status === 'incomplete' && (
                        <button
                          onClick={() => onFollowUp?.(task.id)}
                          className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-all ${darkMode ? 'bg-violet-500/10 text-violet-400 hover:bg-violet-500/20 border border-violet-500/20' : 'bg-violet-50 text-violet-600 hover:bg-violet-100'}`}
                        >
                          Follow-up
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        </>
      ) : (
        <div className={`flex items-center justify-center h-full text-center ${darkMode ? 'text-slate-500' : 'text-slate-400'}`}>
          <div>
            <span className="material-symbols-outlined select-none text-4xl mb-2 block opacity-40">calendar_month</span>
            <p className="text-sm font-medium">Select a day to view tasks</p>
          </div>
        </div>
      )}
    </div>
  );
}
