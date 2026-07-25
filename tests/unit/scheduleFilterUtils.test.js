import { describe, it, expect } from 'vitest';
import { buildExportFilter, applyExportFilter, sanitizeForCell, escapeCSVField } from '../../src/utils/scheduleFilterUtils.js';

const M = [
  { id:'1',title:'A',scheduledStart:'2026-07-24',propertyName:'Central Sydney',category:'general_cleaning',status:'scheduled',shift:'morning',assigneeName:'John' },
  { id:'2',title:'B',scheduledStart:'2026-07-25',propertyName:'Potts Point',category:'bathroom_deep_clean',status:'in_progress',shift:'afternoon',assigneeName:'Brema' },
  { id:'3',title:'C',scheduledStart:'2026-07-24',propertyName:'Surry Hills',category:'vent_cleaning',status:'completed',shift:'morning',assigneeName:'John' },
  { id:'4',title:'D',scheduledStart:null,propertyName:'Olympic Hotel',category:'supplies',status:'scheduled',shift:null,assigneeName:null },
  { id:'5',title:'E',scheduledStart:'2026-07-24',propertyName:'Central Sydney',category:'general_cleaning',status:'cancelled',shift:'morning',assigneeName:'John' },
];

describe('scheduleFilterUtils', () => {
  describe('buildExportFilter', () => {
    it('resolves today', () => { const f = buildExportFilter({ dateMode: 'today' }); expect(f.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/); });
    it('handles range', () => { const f = buildExportFilter({ dateMode: 'range', startDate: '2026-07-24', endDate: '2026-07-26' }); expect(f.startDate).toBe('2026-07-24'); });
  });

  describe('applyExportFilter', () => {
    it('date filter', () => expect(applyExportFilter(M, { dateMode: 'specific', startDate: '2026-07-24' })).toHaveLength(3));
    it('single property', () => expect(applyExportFilter(M, { dateMode: 'all', propertyNames: ['Central Sydney'] })).toHaveLength(2));
    it('multi property', () => expect(applyExportFilter(M, { dateMode: 'all', propertyNames: ['Central Sydney', 'Potts Point'] })).toHaveLength(3));
    it('single category', () => expect(applyExportFilter(M, { dateMode: 'all', categories: ['general_cleaning'] })).toHaveLength(2));
    it('status', () => expect(applyExportFilter(M, { dateMode: 'all', statuses: ['completed'] })).toHaveLength(1));
    it('shift', () => expect(applyExportFilter(M, { dateMode: 'all', shifts: ['afternoon'] })).toHaveLength(1));
    it('exclude completed', () => expect(applyExportFilter(M, { dateMode: 'all', includeCompleted: false }).every(t => t.status !== 'completed')).toBe(true));
    it('exclude cancelled', () => expect(applyExportFilter(M, { dateMode: 'all', includeCancelled: false }).every(t => t.status !== 'cancelled')).toBe(true));
    it('include undated', () => expect(applyExportFilter(M, { dateMode: 'all', includeUndated: true }).some(t => t.scheduledStart === null)).toBe(true));
    it('no match', () => expect(applyExportFilter(M, { dateMode: 'specific', startDate: '2030-01-01' })).toEqual([]));
  });

  describe('sanitize', () => {
    it('= formula', () => expect(sanitizeForCell('=SUM(A1)')).toBe("'=SUM(A1)"));
    it('+ prefix', () => expect(sanitizeForCell('+123')).toBe("'+123"));
    it('@ prefix', () => expect(sanitizeForCell('@formula')).toBe("'@formula"));
    it('null', () => expect(sanitizeForCell(null)).toBe(''));
  });

  describe('csv escape', () => {
    it('comma', () => { const r = escapeCSVField('a,b'); expect(r).toContain('"'); });
    it('quotes', () => { const r = escapeCSVField('say "hi"'); expect(r).toContain('""'); });
    it('formula', () => { const r = escapeCSVField('=SUM(1)'); expect(r).toContain("'=SUM(1)"); });
    it('normal', () => expect(escapeCSVField('text')).toBe('text'));
  });
});
