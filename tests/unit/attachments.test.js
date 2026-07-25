import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    auditLog: { create: vi.fn().mockResolvedValue({ id: 'x' }), findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn().mockResolvedValue(null) },
    chatConversation: { create: vi.fn().mockResolvedValue({}), findUnique: vi.fn().mockResolvedValue(null), findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), update: vi.fn().mockResolvedValue({}) },
    chatMessage: { create: vi.fn().mockResolvedValue({}), findMany: vi.fn().mockResolvedValue([]) },
    chatAttachment: { create: vi.fn().mockResolvedValue({ id: 'att-1' }), findUnique: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
    agentConfirmation: { create: vi.fn().mockImplementation(d => Promise.resolve({ ...d.data, id: 'c-1' })), findUnique: vi.fn().mockResolvedValue(null), update: vi.fn().mockResolvedValue({}), updateMany: vi.fn().mockResolvedValue({}) },
    property: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0), findUnique: vi.fn().mockResolvedValue(null) },
    room: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    facility: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0), groupBy: vi.fn().mockResolvedValue([]) },
    scheduledTask: { create: vi.fn().mockResolvedValue({ id: 't-1' }), findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn().mockResolvedValue(null), findFirst: vi.fn().mockResolvedValue(null), update: vi.fn().mockResolvedValue({}), updateMany: vi.fn().mockResolvedValue({}), count: vi.fn().mockResolvedValue(0), groupBy: vi.fn().mockResolvedValue([]) },
    shiftHandoff: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}) },
    emptyRoomSnapshot: { findMany: vi.fn().mockResolvedValue([]) },
    user: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));

const { validateFile, sanitizeFilename, parseCSV, parseExcel, parseDOCX, processAttachment, mapColumnsToTaskFields, proposeTasksFromRows } = await import('@/services/attachments');

describe('Attachment Validation', () => {
  it('accepts valid CSV file', () => { expect(validateFile('tasks.csv', 'text/csv', 1024).valid).toBe(true); });
  it('accepts valid XLSX file', () => { expect(validateFile('report.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 50000).valid).toBe(true); });
  it('accepts valid DOCX file', () => { expect(validateFile('notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 20000).valid).toBe(true); });
  it('rejects oversized files', () => { expect(validateFile('big.csv', 'text/csv', 11 * 1024 * 1024).valid).toBe(false); });
  it('rejects zero-byte files', () => { expect(validateFile('empty.csv', 'text/csv', 0).valid).toBe(false); });
  it('rejects executable files', () => { expect(validateFile('virus.exe', 'application/x-msdownload', 100).valid).toBe(false); });
  it('rejects macro-enabled Excel files', () => { expect(validateFile('report.xlsm', 'application/vnd.ms-excel.sheet.macroEnabled.12', 1000).valid).toBe(false); });
  it('rejects unsupported file types', () => { expect(validateFile('test.pdf', 'application/pdf', 1000).valid).toBe(false); });
  it('sanitizes dangerous filenames', () => {
    const s = sanitizeFilename('<script>alert(1)</script>.csv');
    expect(s).not.toContain('<'); expect(s).not.toContain('>'); expect(s).toContain('.csv');
  });
  it('prevents path traversal', () => {
    expect(sanitizeFilename('..\\..\\windows\\system32\\config\\sam')).not.toContain('\\');
    expect(sanitizeFilename('../../../etc/passwd')).not.toContain('..');
  });
  it('limits filename length', () => { expect(sanitizeFilename('a'.repeat(300) + '.csv').length).toBeLessThan(210); });
});

describe('CSV Parsing', () => {
  it('parses comma-separated CSV', async () => {
    const buffer = Buffer.from('Title,Property,Date\nClean Room,Darling Harbour,2026-07-25\nVent Clean,Potts Point,2026-07-26');
    const result = await parseCSV(buffer, 'tasks.csv');
    expect(result.success).toBe(true); expect(result.headers).toEqual(['Title', 'Property', 'Date']); expect(result.count).toBe(2);
  });
  it('detects tab delimiter', async () => {
    const buffer = Buffer.from('Title\tProperty\tDate\nKitchen Clean\tSurry Hills\t2026-07-25');
    const result = await parseCSV(buffer, 'tasks.tsv');
    expect(result.success).toBe(true); expect(result.delimiter).toBe('\t');
  });
  it('detects semicolon delimiter', async () => {
    const buffer = Buffer.from('Title;Property;Date\nBath Clean;Central;2026-07-25');
    const result = await parseCSV(buffer, 'tasks.csv');
    expect(result.success).toBe(true); expect(result.delimiter).toBe(';');
  });
  it('handles empty CSV gracefully', async () => {
    const buffer = Buffer.from('Title,Property,Date\n');
    expect((await parseCSV(buffer, 'empty.csv')).success).toBe(false);
  });
  it('returns preview with sample data', async () => {
    const rows = ['Title,Property,Date']; for (let i = 0; i < 20; i++) rows.push(`Task ${i},Property A,2026-07-${25 + i}`);
    const result = await parseCSV(Buffer.from(rows.join('\n')), 'many.csv');
    expect(result.success).toBe(true); expect(result.count).toBe(20);
  });
  it('truncates large datasets', async () => {
    const rows = ['Title,Property,Date']; for (let i = 0; i < 600; i++) rows.push(`Task ${i},P${i},2026-07-01`);
    const result = await parseCSV(Buffer.from(rows.join('\n')), 'large.csv');
    expect(result.success).toBe(true); expect(result.truncated).toBe(true);
  });
});

describe('XLSX Parsing', () => {
  it('parses single-sheet workbook', async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Title', 'Property', 'Date'], ['Clean', 'Darling', '2026-07-25'], ['Vent', 'Potts', '2026-07-26']]), 'Tasks');
    const result = await parseExcel(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), 'tasks.xlsx');
    expect(result.success).toBe(true); expect(result.headers).toContain('Title'); expect(result.count).toBe(2);
  });
  it('parses multiple sheets', async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Name', 'Count'], ['A', '10']]), 'Sheet1');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Item', 'Qty'], ['X', '5']]), 'Sheet2');
    const result = await parseExcel(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), 'multi.xlsx');
    expect(result.success).toBe(true); expect(result.sheets).toHaveLength(2);
  });
});

describe('DOCX Parsing', () => {
  it('rejects empty buffer', async () => { expect((await parseDOCX(Buffer.from(''))).success).toBe(false); });
  it('rejects legacy .doc with clear message', async () => {
    const result = await processAttachment(Buffer.from([0xD0, 0xCF, 0x11, 0xE0]), 'legacy.doc', 'application/msword', 1024, false);
    expect(result.success).toBe(false);
  });
});

describe('Column Mapping', () => {
  it('maps standard column names', () => {
    const result = mapColumnsToTaskFields(['Task Name', 'Property', 'Due Date', 'Staff', 'Category']);
    expect(result.mapping.title).toBe('Task Name'); expect(result.mapping.property).toBe('Property');
  });
});

describe('Task Proposals from Files', () => {
  it('proposes tasks from valid rows', () => {
    const rows = [{ 'Task Name': 'Clean Bathroom', 'Property': 'Darling Harbour', 'Due Date': '2026-07-25', 'Staff': 'Brema' }];
    const mapping = { title: 'Task Name', property: 'Property', date: 'Due Date', assignee: 'Staff' };
    const result = proposeTasksFromRows(rows, mapping, Object.keys(rows[0]));
    expect(result.summary.proposed).toBe(1); expect(result.summary.skipped).toBe(0);
  });
  it('skips rows without subject', () => {
    const result = proposeTasksFromRows([{ 'Date': '2026-07-25', 'Property': 'X' }], { date: 'Date', property: 'Property' }, ['Date', 'Property']);
    expect(result.summary.proposed).toBe(0);
  });
});
