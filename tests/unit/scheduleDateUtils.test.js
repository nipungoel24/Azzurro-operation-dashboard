import { describe, it, expect } from 'vitest';
import { sydneyTodayStr, toSydneyDate, sydneyFormatted, firstOfMonth, tomorrowStr, sevenDaysFromNow, weekStartEnd, sydneyISO } from '../../src/utils/scheduleDateUtils.js';

describe('scheduleDateUtils', () => {
  it('sydneyTodayStr returns valid ISO', () => { expect(sydneyTodayStr()).toMatch(/^\d{4}-\d{2}-\d{2}$/); });
  it('toSydneyDate handles valid', () => { expect(toSydneyDate('2026-07-24')).toBe('2026-07-24'); });
  it('toSydneyDate null for empty', () => { expect(toSydneyDate('')).toBeNull(); });
  it('sydneyFormatted readable', () => { expect(sydneyFormatted('2026-07-24')).toMatch(/Jul/); });
  it('firstOfMonth valid', () => { expect(firstOfMonth()).toMatch(/^\d{4}-\d{2}-01$/); });
  it('tomorrowStr valid', () => { expect(tomorrowStr()).toMatch(/^\d{4}-\d{2}-\d{2}$/); });
  it('sevenDaysFromNow valid', () => { expect(sevenDaysFromNow()).toMatch(/^\d{4}-\d{2}-\d{2}$/); });
  it('weekStartEnd valid', () => { const r = weekStartEnd(); expect(r.start).toMatch(/^\d{4}-\d{2}-\d{2}$/); });
  it('sydneyISO works', () => { expect(sydneyISO(new Date('2026-07-24T00:00:00Z'))).toBe('2026-07-24'); });
});
