import * as XLSX from 'xlsx';
import { parse } from 'csv-parse/sync';
import mammoth from 'mammoth';

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME_TYPES = [
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/bmp',
];

const ALLOWED_EXTENSIONS = ['.csv', '.xlsx', '.xls', '.docx', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'];

const BLOCKED_MIME_TYPES = [
  'application/x-msdownload',
  'application/x-executable',
  'application/x-msdos-program',
  'application/x-msi',
  'application/vnd.ms-excel.sheet.macroEnabled.12',
  'application/vnd.ms-excel.sheet.macroenabled.12',
  'application/vnd.ms-word.document.macroEnabled.12',
  'application/vnd.ms-word.document.macroenabled.12',
  'application/x-sh',
  'application/x-bat',
  'application/x-powershell',
];

export const SUPPORTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/bmp'];
export const SUPPORTED_SPREADSHEET_TYPES = [
  'text/csv', 'application/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];
export const SUPPORTED_DOC_TYPES = ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

export function validateFile(fileName, mimeType, fileSize) {
  const ext = '.' + (fileName || '').split('.').pop().toLowerCase();

  if (fileSize <= 0 || fileSize > MAX_FILE_SIZE) {
    return { valid: false, error: `File size must be between 1 byte and ${MAX_FILE_SIZE / 1024 / 1024} MB. Got ${(fileSize / 1024 / 1024).toFixed(1)} MB.` };
  }

  if (BLOCKED_MIME_TYPES.includes(mimeType)) {
    return { valid: false, error: `Blocked file type: ${mimeType}. Macro-enabled and executable files are not accepted.` };
  }

  if (!ALLOWED_MIME_TYPES.includes(mimeType) && !ALLOWED_EXTENSIONS.includes(ext)) {
    return { valid: false, error: `Unsupported file type: ${mimeType || ext}. Allowed: CSV, XLSX, DOCX, PNG, JPG, GIF, WebP.` };
  }

  return { valid: true, ext };
}

export function sanitizeFilename(fileName) {
  let sanitized = (fileName || 'file').replace(/[\\/:*?"<>|]/g, '_');
  sanitized = sanitized.replace(/\.\./g, '_');
  sanitized = sanitized.replace(/^\.+|\.+$/g, '_');
  if (sanitized.length > 200) {
    const ext = sanitized.lastIndexOf('.');
    if (ext > 0) {
      sanitized = sanitized.slice(0, 180) + sanitized.slice(ext);
    } else {
      sanitized = sanitized.slice(0, 200);
    }
  }
  return sanitized || 'unnamed_file';
}

function isImageType(mimeType) {
  return SUPPORTED_IMAGE_TYPES.includes(mimeType);
}

function isSpreadsheetType(mimeType) {
  return SUPPORTED_SPREADSHEET_TYPES.includes(mimeType);
}

function isDocType(mimeType) {
  return SUPPORTED_DOC_TYPES.includes(mimeType);
}

// ── Detect CSV delimiter ──────────────────────────────────────────────

function detectDelimiter(text) {
  const firstLine = text.split('\n')[0] || '';
  const counts = {
    ',': (firstLine.match(/,/g) || []).length,
    '\t': (firstLine.match(/\t/g) || []).length,
    ';': (firstLine.match(/;/g) || []).length,
    '|': (firstLine.match(/\|/g) || []).length,
  };
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : ',';
}

function detectEncoding(buffer) {
  // Check UTF-8 BOM
  if (buffer[0] === 0xEF && buffer[1] === 0xBB && buffer[2] === 0xBF) {
    return 'utf-8-bom';
  }
  // Check UTF-16 LE BOM
  if (buffer[0] === 0xFF && buffer[1] === 0xFE) {
    return 'utf-16le';
  }
  // Check UTF-16 BE BOM
  if (buffer[0] === 0xFE && buffer[1] === 0xFF) {
    return 'utf-16be';
  }
  return 'utf-8';
}

// ── CSV parsing ───────────────────────────────────────────────────────

export async function parseCSV(buffer, fileName) {
  const encoding = detectEncoding(new Uint8Array(buffer.slice(0, 4)));
  let text;
  if (encoding === 'utf-16le') {
    text = new TextDecoder('utf-16le').decode(buffer);
  } else if (encoding === 'utf-16be') {
    text = new TextDecoder('utf-16be').decode(buffer);
  } else {
    text = new TextDecoder('utf-8').decode(buffer);
  }
  // Strip BOM if present
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);

  const delimiter = detectDelimiter(text);

  let records;
  try {
    records = parse(text, {
      delimiter,
      columns: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
      bom: true,
    });
  } catch {
    records = parse(text, {
      delimiter,
      columns: false,
      skip_empty_lines: true,
      trim: true,
    });
  }

  if (!records || records.length === 0) {
    return { success: false, error: 'CSV file is empty or unreadable', headers: [], rows: [], count: 0 };
  }

  const headers = Object.keys(records[0] || {});
  const rows = records.map((r, i) => {
    if (Array.isArray(r)) {
      const obj = {};
      r.forEach((val, idx) => { obj[`Column_${idx + 1}`] = val; });
      return obj;
    }
    return r;
  });

  const preview = generateSpreadsheetPreview(headers, rows, delimiter);

  return {
    success: true,
    headers,
    rows: rows.slice(0, 500),
    count: rows.length,
    truncated: rows.length > 500,
    delimiter,
    encoding,
    preview,
  };
}

// ── XLSX/XLS parsing ──────────────────────────────────────────────────

export async function parseExcel(buffer, fileName, sheetName = null) {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellFormula: false, cellStyles: false, cellDates: true });

  const sheetNames = workbook.SheetNames;
  if (sheetNames.length === 0) {
    return { success: false, error: 'No sheets found in Excel file', sheets: [] };
  }

  const targetSheet = sheetName || sheetNames[0];
  const allSheets = [];

  for (const sheet of sheetNames) {
    const ws = workbook.Sheets[sheet];
    // Convert to array of arrays first to find header row
    const rawData = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false, blankrows: false });

    if (rawData.length === 0) {
      allSheets.push({ name: sheet, headers: [], rows: [], count: 0 });
      continue;
    }

    // Find header row (first non-empty row)
    const headerRow = rawData[0] || [];
    const headers = headerRow.map((h, i) => {
      const val = String(h || '').trim();
      return val || `Column_${i + 1}`;
    });

    // Parse remaining rows as objects
    const rowsData = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false, blankrows: false });

    const rows = rowsData.map(row => {
      const obj = {};
      if (Array.isArray(row)) {
        headers.forEach((h, i) => { obj[h] = row[i] || ''; });
      } else {
        Object.assign(obj, row);
      }
      return obj;
    });

    // Normalize date cells
    const normalizedRows = rows.map(row => {
      const normalized = {};
      for (const [key, val] of Object.entries(row)) {
        if (val instanceof Date) {
          normalized[key] = val.toISOString().split('T')[0];
        } else {
          normalized[key] = val;
        }
      }
      return normalized;
    });

    const preview = generateSpreadsheetPreview(headers, normalizedRows);

    allSheets.push({
      name: sheet,
      headers,
      rows: normalizedRows.slice(0, 500),
      count: normalizedRows.length,
      truncated: normalizedRows.length > 500,
      preview,
    });
  }

  const targetIndex = sheetNames.indexOf(targetSheet);
  const target = allSheets[targetIndex >= 0 ? targetIndex : 0];

  return {
    success: true,
    sheets: allSheets,
    sheetNames,
    activeSheet: target.name,
    ...target,
  };
}

// ── DOCX parsing ──────────────────────────────────────────────────────

export async function parseDOCX(buffer) {
  let result;
  try {
    result = await mammoth.extractRawText({ buffer });
  } catch (err) {
    return { success: false, error: `Failed to parse DOCX: ${err.message}` };
  }

  const text = result.value || '';

  if (!text.trim()) {
    return { success: false, error: 'Document appears to be empty', paragraphs: [], tables: [], preview: '' };
  }

  const paragraphs = text.split('\n\n').filter(p => p.trim()).map((p, i) => ({
    index: i,
    text: p.trim(),
  }));

  // Try to extract tables from the raw HTML that mammoth produces via a different path
  let tables = [];
  try {
    const htmlResult = await mammoth.convertToHtml({ buffer }, {
      styleMap: ['table => table:separator'],
    });

    const tableRegex = /<table[\s\S]*?<\/table>/gi;
    const htmlTables = (htmlResult.value || '').match(tableRegex) || [];

    tables = htmlTables.map((tableHtml, i) => {
      const rowRegex = /<tr[\s\S]*?<\/tr>/gi;
      const rows = (tableHtml.match(rowRegex) || []).map(row => {
        const cellRegex = /<t[dh][\s\S]*?<\/t[dh]>/gi;
        return (row.match(cellRegex) || []).map(cell => cell.replace(/<[^>]+>/g, '').trim());
      });
      return { index: i, rows };
    });
  } catch {
    // Tables extraction is best-effort
  }

  const preview = paragraphs.slice(0, 20).map(p => p.text).join('\n\n');
  const warning = result.warnings?.length ? result.warnings.join('; ') : null;

  return {
    success: true,
    paragraphs,
    tables,
    paragraphCount: paragraphs.length,
    tableCount: tables.length,
    preview: preview.slice(0, 5000),
    warning,
  };
}

// ── Image handling ────────────────────────────────────────────────────

export function handleImage(fileName, mimeType, fileSize, hasVisionProvider = false) {
  if (!hasVisionProvider) {
    return {
      success: true,
      isImage: true,
      visionAvailable: false,
      message: 'Image uploaded but image understanding is not configured. The assistant can only reference this as an attachment.',
      fileName,
      mimeType,
      fileSize,
      extractedText: null,
      preview: {
        type: 'image_unavailable',
        fileName,
        message: 'Image understanding is not available with the current text-only provider. Configure a vision provider (OpenAI or Gemini) to enable image analysis.',
      },
    };
  }

  return {
    success: true,
    isImage: true,
    visionAvailable: true,
    fileName,
    mimeType,
    fileSize,
  };
}

// ── Main dispatch ─────────────────────────────────────────────────────

export async function processAttachment(buffer, fileName, mimeType, fileSize, hasVisionProvider = false) {
  const validation = validateFile(fileName, mimeType, fileSize);
  if (!validation.valid) {
    return { success: false, error: validation.error, type: 'rejected' };
  }

  if (isImageType(mimeType)) {
    const result = handleImage(fileName, mimeType, fileSize, hasVisionProvider);
    return { ...result, type: 'image' };
  }

  if (isSpreadsheetType(mimeType)) {
    try {
      if (mimeType === 'text/csv' || mimeType === 'application/csv' || fileName.endsWith('.csv')) {
        const result = await parseCSV(buffer, fileName);
        return { ...result, type: 'spreadsheet', format: 'csv' };
      }
      const result = await parseExcel(buffer, fileName);
      return { ...result, type: 'spreadsheet', format: validation.ext === '.xls' ? 'xls' : 'xlsx' };
    } catch (err) {
      return { success: false, error: `Failed to parse spreadsheet: ${err.message}`, type: 'spreadsheet' };
    }
  }

  if (isDocType(mimeType)) {
    try {
      const result = await parseDOCX(buffer);
      return { ...result, type: 'document', format: 'docx' };
    } catch (err) {
      return { success: false, error: `Failed to parse document: ${err.message}`, type: 'document' };
    }
  }

  if (fileName.endsWith('.doc')) {
    return {
      success: false,
      error: 'Legacy .doc files are not supported. Please convert to .docx or copy-paste the content.',
      type: 'document',
      format: 'doc',
    };
  }

  return { success: false, error: 'Unsupported file type', type: 'unknown' };
}

// ── Spreadsheet preview generator ─────────────────────────────────────

function generateSpreadsheetPreview(headers, rows, delimiter = ',') {
  const displayRows = rows.slice(0, 10);
  const displayHeaders = headers.slice(0, 15);

  const preview = {
    headers: displayHeaders,
    headerCount: headers.length,
    rowCount: rows.length,
    truncated: rows.length > 10,
    hasMoreHeaders: headers.length > 15,
    sampleRows: displayRows.map(row => {
      const obj = {};
      for (const h of displayHeaders) {
        obj[h] = row[h] !== undefined ? String(row[h]).slice(0, 200) : '';
      }
      return obj;
    }),
    delimiter,
    allHeaders: headers,
  };

  return preview;
}

// ── File-to-task column mapping helpers ──────────────────────────────

const COLUMN_ALIASES = {
  title: ['title', 'task', 'task name', 'taskname', 'name', 'description', 'summary', 'subject', 'activity'],
  property: ['property', 'property name', 'propertyname', 'location', 'site', 'hotel', 'building', 'hostel'],
  date: ['date', 'due date', 'duedate', 'scheduled', 'scheduled start', 'scheduledstart', 'start', 'start date', 'when', 'day'],
  assignee: ['assignee', 'assigned to', 'assignedto', 'assigned', 'staff', 'cleaner', 'person', 'responsible', 'owner', 'worker', 'operator'],
  category: ['category', 'type', 'task type', 'tasktype', 'work type', 'job', 'class'],
  description: ['description', 'details', 'notes', 'instructions', 'info', 'comments', 'additional', 'remarks'],
  priority: ['priority', 'urgency', 'importance', 'level', 'severity'],
  room: ['room', 'room number', 'roomnumber', 'room name', 'roomname', 'unit', 'bed'],
  facility: ['facility', 'facility name', 'facilityname', 'bathroom', 'amenity', 'area', 'zone'],
};

export function mapColumnsToTaskFields(headers) {
  const mapping = {};
  const unmatched = [];

  for (const header of headers) {
    const normalized = header.toLowerCase().trim();
    let mapped = false;

    for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
      if (aliases.some(a => normalized === a.toLowerCase() || normalized.includes(a.toLowerCase()))) {
        mapping[field] = header;
        mapped = true;
        break;
      }
    }

    if (!mapped) {
      unmatched.push(header);
    }
  }

  return { mapping, unmatched };
}

// ── Convert file rows to proposed task objects ────────────────────────

export function proposeTasksFromRows(rows, columnMapping, headers) {
  const proposed = [];
  const skipped = [];
  const warnings = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const task = {};

    for (const [field, columnName] of Object.entries(columnMapping)) {
      const value = row[columnName];
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        task[field] = String(value).trim();
      }
    }

    // Require at minimum a title
    if (!task.title) {
      // Try to construct a title from available fields
      const parts = [];
      if (task.room) parts.push(`Room ${task.room}`);
      if (task.facility) parts.push(task.facility);
      if (task.category) parts.push(task.category);
      if (task.description) parts.push(task.description.slice(0, 100));

      if (parts.length > 0) {
        task.title = parts.join(' - ');
      } else {
        skipped.push({ row: i + 2, reason: 'No title or identifiable subject found' });
        continue;
      }
    }

    // Validate and set defaults
    const rowWarnings = [];
    if (task.title && task.title.length > 500) {
      task.title = task.title.slice(0, 497) + '...';
      rowWarnings.push('Title truncated to 500 chars');
    }

    if (task.priority && !['low', 'medium', 'high', 'critical'].includes(task.priority.toLowerCase())) {
      const priorityMap = { urgent: 'high', important: 'high', normal: 'medium', minor: 'low' };
      task.priority = priorityMap[task.priority.toLowerCase()] || 'medium';
      rowWarnings.push(`Priority "${task.priority}" normalized`);
    }

    if (!task.priority) task.priority = 'medium';

    proposed.push({
      ...task,
      sourceRow: i + 2, // 1-indexed + header row
      validationWarnings: rowWarnings,
    });

    if (rowWarnings.length > 0) {
      warnings.push(...rowWarnings.map(w => `Row ${i + 2}: ${w}`));
    }
  }

  return {
    proposed,
    skipped,
    warnings,
    summary: {
      total: rows.length,
      proposed: proposed.length,
      skipped: skipped.length,
      warningCount: warnings.length,
    },
  };
}
