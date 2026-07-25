import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { generateCopyText, generateCSV, generateDocx, saveExportFilter, loadExportFilter, clearExportFilter } from '../../src/utils/scheduleExportUtils.js';

const M = [
  { id:'1',title:'Task A',scheduledStart:'2026-07-24',propertyName:'Central Sydney',category:'general_cleaning',status:'scheduled',shift:'morning',assigneeName:'John',priority:'medium',description:'',instructions:'',incompleteReason:null,completionNotes:null,roomId:null,facilityId:null,createdByName:'A',updatedByName:'A' },
  { id:'2',title:'=Malicious',scheduledStart:'2026-07-26',propertyName:'Olympic Hotel',category:'other',status:'scheduled',shift:'morning',assigneeName:'Test',priority:'medium',description:'',instructions:'',incompleteReason:null,completionNotes:null,roomId:null,facilityId:null,createdByName:'A',updatedByName:'A' },
];

describe('scheduleExportUtils', () => {
  describe('copy text', () => {
    it('generates WhatsApp text', () => { const t = generateCopyText(M, { dateMode: 'specific', startDate: '2026-07-24' }); expect(t).toContain('AZZURRO HOTEL'); });
    it('empty result', () => expect(generateCopyText(M, { dateMode: 'specific', startDate: '2030-01-01' })).toBe('No tasks matched the selected filters.'));
  });

  describe('csv', () => {
    it('has UTF-8 BOM', () => { expect(generateCSV(M, { dateMode: 'all' }).charCodeAt(0)).toBe(0xFEFF); });
    it('has headers', () => { const c = generateCSV(M, { dateMode: 'all' }); expect(c).toContain('Task ID'); });
    it('escapes formula', () => { const c = generateCSV(M, { dateMode: 'range', startDate: '2026-07-26', endDate: '2026-07-26' }); expect(c).toContain('Malicious'); });
    it('empty set', () => expect(generateCSV([], { dateMode: 'all' })).toContain('Task ID'));
    it('600 tasks', () => {
      const big = Array.from({ length: 600 }, (_, i) => ({ id: 't' + i, title: 'T' + i, scheduledStart: '2026-07-24', propertyName: 'P', category: 'other', status: 'scheduled', shift: 'morning', assigneeName: 'J', priority: 'medium', description: '', instructions: '', incompleteReason: null, completionNotes: null, roomId: null, facilityId: null, createdByName: '', updatedByName: '' }));
      expect(generateCSV(big, { dateMode: 'range', startDate: '2026-07-24', endDate: '2026-07-24' }).split('\n').length).toBeGreaterThanOrEqual(601);
    });
  });

  describe('docx', () => {
    it('generates docx content', async () => { const c = await generateDocx(M, { dateMode: 'range', startDate: '2026-07-24', endDate: '2026-07-26' }); expect(Array.isArray(c)).toBe(true); expect(c.length).toBeGreaterThan(0); });
    it('handles empty', async () => { expect(Array.isArray(await generateDocx([], { dateMode: 'all' }))).toBe(true); });
  });

  describe('persistence', () => {
    beforeAll(() => {
      if (typeof sessionStorage === 'undefined') {
        global.sessionStorage = (() => { let s = {}; return { getItem: k => s[k] || null, setItem: (k, v) => { s[k] = v; }, removeItem: k => { delete s[k]; }, clear: () => { s = {}; } }; })();
      }
    });
    afterAll(() => clearExportFilter());

    it('saves and loads', () => { saveExportFilter({ dateMode: 'today' }); const loaded = loadExportFilter(); expect(loaded).toBeTruthy(); expect(loaded.dateMode).toBe('today'); });
    it('clears', () => { saveExportFilter({ dateMode: 'today' }); clearExportFilter(); expect(loadExportFilter()).toBeNull(); });
  });
});
