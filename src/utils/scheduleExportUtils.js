import { sydneyTodayStr, sydneyISO, sydneyFormatted } from './scheduleDateUtils';
import { applyExportFilter, escapeCSVField, sanitizeForCell } from './scheduleFilterUtils';
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, HeadingLevel } from 'docx';

function groupTasksByDate(tasks) {
  const groups = {};
  tasks.forEach((t) => {
    const key = t.scheduledStart || '__undated__';
    if (!groups[key]) groups[key] = [];
    groups[key].push(t);
  });
  const sorted = Object.entries(groups).sort(([a], [b]) => {
    if (a === '__undated__') return 1;
    if (b === '__undated__') return -1;
    return a.localeCompare(b);
  });
  return sorted.map(([date, dayTasks]) => ({ date: date === '__undated__' ? null : date, tasks: dayTasks }));
}

export function generateCopyText(tasks, filter) {
  const filtered = applyExportFilter(tasks, filter);
  if (filtered.length === 0) return 'No tasks matched the selected filters.';

  const grouped = groupTasksByDate(filtered);
  const statusEmoji = { completed: '\u2705', overdue: '\u26D4', incomplete: '\u274C', cancelled: '\uD83D\uDEAB', in_progress: '\uD83D\uDD04', scheduled: '\uD83D\uDCCB' };

  let text = `*AZZURRO HOTEL \u2014 SCHEDULED ACTIVITIES REPORT*\n`;
  const startLabel = filter.startDate ? sydneyFormatted(filter.startDate) : 'All dates';
  const endLabel = filter.endDate && filter.endDate !== filter.startDate ? ` to ${sydneyFormatted(filter.endDate)}` : '';
  text += `_${startLabel}${endLabel}_\n`;
  text += `_${filtered.length} tasks_\n\n`;

  grouped.forEach(({ date, tasks: dateTasks }) => {
    const label = date ? sydneyFormatted(date) : 'No date';
    text += `\uD83D\uDCC5 *${label}* (${dateTasks.length} task${dateTasks.length !== 1 ? 's' : ''})\n`;

    const byProp = {};
    dateTasks.forEach((t) => {
      const p = t.propertyName || 'No property';
      if (!byProp[p]) byProp[p] = [];
      byProp[p].push(t);
    });

    Object.entries(byProp).forEach(([prop, propTasks]) => {
      text += `  \uD83D\uDCCD _${prop}_ (${propTasks.length})\n`;

      const byCat = {};
      propTasks.forEach((t) => {
        const c = t.category || 'uncategorized';
        if (!byCat[c]) byCat[c] = [];
        byCat[c].push(t);
      });

      Object.entries(byCat).forEach(([cat, catTasks]) => {
        text += `    \uD83C\uDFF7\uFE0F ${cat.replace(/_/g, ' ')} (${catTasks.length})\n`;
        catTasks.forEach((t) => {
          const emoji = statusEmoji[t.status] || '\uD83D\uDCCB';
          const isDone = t.status === 'completed' || t.status === 'cancelled';
          const titleLine = isDone ? `      ~${emoji} ${t.title}~` : `      ${emoji} *${t.title}*`;
          text += titleLine + '\n';

          const details = [];
          if (t.shift) details.push(`\uD83D\uDD50 ${t.shift}`);
          if (t.assigneeName) details.push(`\uD83D\uDC64 ${t.assigneeName}`);
          if (t.priority && t.priority !== 'medium') details.push(`\u26A1${t.priority}`);
          if (details.length > 0) text += `      _${details.join(' \u2502 ')}_\n`;

          if (t.incompleteReason) text += `      \u26A0\uFE0F _${t.incompleteReason}_\n`;
          if (t.completionNotes) text += `      \uD83D\uDCDD _${t.completionNotes}_\n`;
        });
      });
    });

    text += '\n';
  });

  return text;
}

export function generateCSV(tasks, filter) {
  const filtered = applyExportFilter(tasks, filter);
  const BOM = '\uFEFF';
  const headers = [
    'Task ID', 'Title', 'Property', 'Date', 'Shift', 'Assignee',
    'Category', 'Status', 'Priority', 'Room', 'Facility', 'Description',
    'Instructions', 'Incomplete Reason', 'Completion Notes', 'Created By', 'Updated By',
  ];

  const makeRow = (t) => [
    escapeCSVField(t.id || ''),
    escapeCSVField(t.title || ''),
    escapeCSVField(t.propertyName || ''),
    escapeCSVField(t.scheduledStart || ''),
    escapeCSVField(t.shift || ''),
    escapeCSVField(t.assigneeName || ''),
    escapeCSVField((t.category || '').replace(/_/g, ' ')),
    escapeCSVField(t.status || ''),
    escapeCSVField(t.priority || ''),
    escapeCSVField(t.roomId || ''),
    escapeCSVField(t.facilityId || ''),
    escapeCSVField(t.description || ''),
    escapeCSVField(t.instructions || ''),
    escapeCSVField(t.incompleteReason || ''),
    escapeCSVField(t.completionNotes || ''),
    escapeCSVField(t.createdByName || ''),
    escapeCSVField(t.updatedByName || ''),
  ];

  const rows = filtered.map(makeRow);
  return BOM + [headers.join(','), ...rows].join('\n');
}

export function downloadCSV(tasks, filter) {
  const csv = generateCSV(tasks, filter);
  const start = filter.startDate ? filter.startDate : 'all';
  const end = filter.endDate ? `_to_${filter.endDate}` : '';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Azzurro_Schedule_${start}${end}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function generateDocx(tasks, filter) {
  const filtered = applyExportFilter(tasks, filter);

  const border = { style: BorderStyle.SINGLE, size: 1, color: 'E3DED0' };
  const cellBorder = {
    top: border, bottom: border, left: border, right: border,
  };

  const nowStr = new Date().toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    timeZone: 'Australia/Sydney',
  });

  const tableHeaderRow = new TableRow({
    tableHeader: true,
    children: ['Task', 'Date', 'Shift', 'Assignee', 'Category', 'Status', 'Priority'].map((text) =>
      new TableCell({
        children: [new Paragraph({ children: [new TextRun({ text, bold: true, size: 18, color: '5C5446' })], spacing: { before: 40, after: 40 } })],
        shading: { fill: 'F0ECE1' },
        borders: cellBorder,
        width: { size: 14, type: WidthType.PERCENTAGE },
      })
    ),
  });

  const grouped = groupTasksByDate(filtered);
  const children = [];

  children.push(
    new Paragraph({
      text: 'AZZURRO HOTEL - SCHEDULED ACTIVITIES',
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 200 },
    })
  );

  children.push(
    new Paragraph({
      children: [new TextRun({ text: `Generated: ${nowStr} (Sydney time)`, size: 20, color: '888888' })],
      spacing: { after: 100 },
    })
  );

  if (filter.startDate || filter.endDate) {
    const range = [filter.startDate, filter.endDate].filter(Boolean).join(' to ');
    children.push(
      new Paragraph({
        children: [new TextRun({ text: `Date range: ${range}`, size: 20, color: '888888' })],
        spacing: { after: 40 },
      })
    );
  }

  if (filter.propertyNames?.length > 0) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: `Properties: ${filter.propertyNames.join(', ')}`, size: 20, color: '888888' })],
        spacing: { after: 40 },
      })
    );
  }

  if (filter.categories?.length > 0) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: `Categories: ${filter.categories.join(', ')}`, size: 20, color: '888888' })],
        spacing: { after: 40 },
      })
    );
  }

  children.push(
    new Paragraph({
      children: [new TextRun({ text: `Total tasks: ${filtered.length}`, size: 20, color: '888888' })],
      spacing: { after: 300 },
    })
  );

  grouped.forEach(({ date, tasks: dateTasks }) => {
    const label = date ? sydneyFormatted(date) : 'No scheduled date';
    children.push(
      new Paragraph({
        text: `${label} (${dateTasks.length} task${dateTasks.length !== 1 ? 's' : ''})`,
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 300, after: 100 },
      })
    );

    const tableRows = [tableHeaderRow];
    dateTasks.forEach((t) => {
      tableRows.push(
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: sanitizeForCell(t.title || ''), bold: true, size: 18 })] })], borders: cellBorder }),
            new TableCell({ children: [new Paragraph({ text: sanitizeForCell(t.scheduledStart || 'N/A'), size: 18 })], borders: cellBorder }),
            new TableCell({ children: [new Paragraph({ text: sanitizeForCell(t.shift || '-'), size: 18 })], borders: cellBorder }),
            new TableCell({ children: [new Paragraph({ text: sanitizeForCell(t.assigneeName || 'unassigned'), size: 18 })], borders: cellBorder }),
            new TableCell({ children: [new Paragraph({ text: sanitizeForCell((t.category || 'general').replace(/_/g, ' ')), size: 18 })], borders: cellBorder }),
            new TableCell({ children: [new Paragraph({ text: sanitizeForCell((t.status || '').replace(/_/g, ' ')), size: 18, bold: true })], borders: cellBorder }),
            new TableCell({ children: [new Paragraph({ text: sanitizeForCell(t.priority || 'normal'), size: 18 })], borders: cellBorder }),
          ],
        })
      );
    });

    children.push(
      new Table({
        rows: tableRows,
        width: { size: 100, type: WidthType.PERCENTAGE },
      })
    );
  });

  return children;
}

export async function downloadDocx(tasks, filter) {
  const docChildren = await generateDocx(tasks, filter);

  const doc = new Document({
    title: 'Azzurro Hotel - Schedule Report',
    sections: [{
      properties: {
        page: {
          margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 },
        },
      },
      children: docChildren,
    }],
  });

  const buffer = await Packer.toBlob(doc);
  const start = filter.startDate ? filter.startDate : 'all';
  const end = filter.endDate ? `_to_${filter.endDate}` : '';
  const url = URL.createObjectURL(buffer);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Azzurro_Schedule_${start}${end}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const FILTER_STORAGE_KEY = 'schedule_export_filter';

export function saveExportFilter(filter) {
  try {
    const toStore = { ...filter };
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify(toStore));
  } catch { /* silently ignore */ }
}

export function loadExportFilter() {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const stored = sessionStorage.getItem(FILTER_STORAGE_KEY);
    if (stored) return JSON.parse(stored);
  } catch { /* silently ignore */ }
  return null;
}

export function clearExportFilter() {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(FILTER_STORAGE_KEY);
  } catch { /* silently ignore */ }
}
