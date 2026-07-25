import { sydneyTodayStr, toSydneyDate } from './scheduleDateUtils';

export function buildExportFilter(filter) {
  const validated = {
    dateMode: filter.dateMode || 'all',
    startDate: filter.startDate || null,
    endDate: filter.endDate || null,
    propertyNames: Array.isArray(filter.propertyNames) ? filter.propertyNames.filter(Boolean) : [],
    categories: Array.isArray(filter.categories) ? filter.categories.filter(Boolean) : [],
    statuses: Array.isArray(filter.statuses) ? filter.statuses.filter(Boolean) : [],
    shifts: Array.isArray(filter.shifts) ? filter.shifts.filter(Boolean) : [],
    assignees: Array.isArray(filter.assignees) ? filter.assignees.filter(Boolean) : [],
    includeCompleted: filter.includeCompleted ?? true,
    includeCancelled: filter.includeCancelled ?? true,
    includeUndated: filter.includeUndated ?? false,
  };

  if (validated.dateMode === 'today') {
    validated.startDate = sydneyTodayStr();
    validated.endDate = sydneyTodayStr();
  } else if (validated.dateMode === 'tomorrow') {
    const t = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' }));
    t.setDate(t.getDate() + 1);
    const ts = t.toISOString().slice(0, 10);
    validated.startDate = ts;
    validated.endDate = ts;
  } else if (validated.dateMode === 'this_week') {
    const t = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' }));
    const day = t.getDay();
    const diff = t.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(t);
    monday.setDate(diff);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    validated.startDate = monday.toISOString().slice(0, 10);
    validated.endDate = sunday.toISOString().slice(0, 10);
  } else if (validated.dateMode === 'next_seven') {
    validated.startDate = sydneyTodayStr();
    const t = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' }));
    t.setDate(t.getDate() + 6);
    validated.endDate = t.toISOString().slice(0, 10);
  } else if (validated.dateMode === 'this_month') {
    const t = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' }));
    const y = t.getFullYear();
    const m = String(t.getMonth() + 1).padStart(2, '0');
    const lastDay = new Date(y, t.getMonth() + 1, 0).getDate();
    validated.startDate = `${y}-${m}-01`;
    validated.endDate = `${y}-${m}-${String(lastDay).padStart(2, '0')}`;
  } else if (validated.dateMode === 'specific') {
    validated.startDate = validated.startDate || sydneyTodayStr();
    validated.endDate = validated.startDate;
  } else if (validated.dateMode === 'range') {
    if (!validated.startDate && !validated.endDate) {
      validated.startDate = sydneyTodayStr();
      validated.endDate = sydneyTodayStr();
    }
  }

  return validated;
}

export function applyExportFilter(tasks, filter) {
  const f = buildExportFilter(filter);
  return tasks.filter((task) => {
    if (!task) return false;

    if (f.startDate && f.endDate) {
      const date = task.scheduledStart;
      if (!date) return !!f.includeUndated;
      if (date < f.startDate || date > f.endDate) return false;
    } else if (f.startDate && !f.endDate) {
      const date = task.scheduledStart;
      if (!date) return !!f.includeUndated;
      if (date < f.startDate) return false;
    }

    if (f.propertyNames.length > 0) {
      if (!task.propertyName || !f.propertyNames.includes(task.propertyName)) return false;
    }

    if (f.categories.length > 0) {
      if (!task.category || !f.categories.includes(task.category)) return false;
    }

    if (f.statuses.length > 0) {
      if (!task.status || !f.statuses.includes(task.status)) return false;
    }

    if (f.shifts.length > 0) {
      if (!task.shift || !f.shifts.includes(task.shift)) return false;
    }

    if (f.assignees.length > 0) {
      if (!task.assigneeName || !f.assignees.includes(task.assigneeName)) return false;
    }

    if (!f.includeCompleted && task.status === 'completed') return false;
    if (!f.includeCancelled && task.status === 'cancelled') return false;

    if (!task.scheduledStart && !f.includeUndated) return false;

    return true;
  });
}

export function sanitizeForCell(value) {
  if (value == null) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

export function escapeCSVField(value) {
  if (value == null) return '';
  const str = String(value);
  let needsQuoting = false;
  if (/^[=+\-@\t\r]/.test(str)) {
    needsQuoting = true;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    needsQuoting = true;
  }
  let escaped = str.replace(/"/g, '""');
  if (needsQuoting && /^[=+\-@\t\r]/.test(str)) {
    escaped = "'" + escaped;
  }
  if (needsQuoting || str.includes(',')) {
    return '"' + escaped + '"';
  }
  return str;
}
