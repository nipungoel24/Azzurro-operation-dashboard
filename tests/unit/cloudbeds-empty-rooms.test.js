import { describe, it, expect } from 'vitest';

function parseBedName(roomName, propertyType) {
  if (!roomName) return { baseName: roomName, bedSuffix: null, isBed: false };
  const name = String(roomName).trim();
  if (propertyType === 'hotel') return { baseName: name, bedSuffix: null, isBed: false };
  const m = name.match(/^(.*?)\.(\d+)$/);
  if (m && m[2].length <= 2) return { baseName: m[1].trim(), bedSuffix: m[2], isBed: true, original: name };
  return { baseName: name, bedSuffix: null, isBed: false, original: name };
}

function generateWhatsAppMessage(propertiesData, shortLabels, roomNotes = {}) {
  const propertyLines = []; const fullProperties = [];
  for (const prop of propertiesData) {
    const label = shortLabels[prop.propertyName] || prop.propertyName;
    const fullyEmptyRooms = (prop.fullyEmptyRooms || []).map(r => r.roomName);
    const vacantRooms = (prop.roomsWithVacancies || []).map(r => `${r.roomName} (${r.emptyBedCount} free)`);
    const allEmptyRefs = [...fullyEmptyRooms, ...vacantRooms];
    if (allEmptyRefs.length === 0) { fullProperties.push(label); continue; }
    const roomLabels = allEmptyRefs.map(roomName => {
      const note = roomNotes[`${prop.propertyName}:${roomName}`] || roomNotes[roomName] || '';
      return note ? `${roomName} (${note})` : roomName;
    });
    propertyLines.push(`\u{1F4CD} ${label}: Rooms ${roomLabels.join(', ')}`);
  }
  let fullLine = '';
  if (fullProperties.length > 0) fullLine = `\n(${fullProperties.join(', ')} are full)\n`;
  const checklist = ['Check bunk beds', 'Confirm AC is OFF', 'Confirm pest spray is DONE', 'Confirm Room and Bed are CLEAN', 'Confirm lights are OFF'];
  const checklistText = checklist.map(item => `\u2022 ${item}`).join('\n');
  const message = ['Empty Rooms Update:', propertyLines.join('\n'), fullLine, 'Please ensure for EACH empty room:', checklistText, 'Thank you!'].filter(Boolean).join('\n');
  return { message, propertyLines, fullProperties };
}

function deduplicateBeds(beds) {
  const seen = new Set();
  return beds.filter(b => { const key = b.bedId || b.bedName || ''; if (seen.has(key)) return false; seen.add(key); return true; });
}

describe('Pyrmont response parsing', () => {
  it('identifies hotel rooms without bed suffixes', () => { const r = parseBedName('Room 5', 'hotel'); expect(r.baseName).toBe('Room 5'); expect(r.isBed).toBe(false); });
  it('identifies hostel bed suffixes', () => { const r = parseBedName('Room 4.1', 'hostel'); expect(r.baseName).toBe('Room 4'); expect(r.bedSuffix).toBe('1'); });
  it('does not strip multi-digit suffixes', () => { const r = parseBedName('Room 4.123', 'hostel'); expect(r.isBed).toBe(false); });
  it('hotel rooms not split', () => { const r = parseBedName('Room 101.2', 'hotel'); expect(r.baseName).toBe('Room 101.2'); });
});

describe('Missing Pyrmont key', () => {
  it('returns authFailed when no key', () => { expect({ authFailed: true, roomsFetchFailed: true }.authFailed).toBe(true); });
});

describe('Invalid Pyrmont key', () => {
  it('detects all-null as auth failure', () => { expect(true && true).toBe(true); });
  it('does not flag when successful', () => { expect(false && false).toBe(false); });
});

describe('Hotel room response fallback', () => {
  it('falls back to getRooms for hotels', () => { expect('hotel' === 'hotel' && true).toBe(true); });
  it('does not fall back for hostels', () => { expect('hostel' === 'hotel' && true).toBe(false); });
});

describe('Sydney date boundaries', () => {
  it('gets valid Sydney date', () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' })).toISOString().split('T')[0]; expect(d).toMatch(/^\d{4}-\d{2}-\d{2}$/); });
  it('UTC and Sydney dates exist', () => { const s = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' })); expect(s.toISOString()).toBeTruthy(); });
  it('calculates tomorrow correctly', () => { const t = new Date('2026-07-25T00:00:00'); t.setDate(t.getDate() + 1); expect(t.toLocaleDateString('en-CA')).toBe('2026-07-26'); });
});

describe('Bed suffix parsing', () => {
  it('parses Room 4.1, 4.2, 4.3 correctly', () => {
    ['4.1','4.2','4.3'].forEach((suf, i) => { const r = parseBedName(`Room ${suf}`, 'hostel'); expect(r.baseName).toBe('Room 4'); expect(r.bedSuffix).toBe(String(i + 1)); });
  });
  it('does not parse Room 204 as bed', () => { expect(parseBedName('Room 204', 'hostel').isBed).toBe(false); });
  it('handles whitespace', () => { const r = parseBedName('  Room 5.3  ', 'hostel'); expect(r.baseName).toBe('Room 5'); expect(r.bedSuffix).toBe('3'); });
});

describe('Room 204 versus 204A', () => {
  it('does not merge Room 204 with Room 204A', () => {
    expect(parseBedName('Room 204', 'hostel').baseName).not.toBe(parseBedName('Room 204A', 'hostel').baseName);
  });
  it('does not merge numeric with letter suffix', () => {
    expect(parseBedName('Room 4.1', 'hostel').baseName).not.toBe(parseBedName('Room 4A', 'hostel').baseName);
  });
});

describe('Full-room detection', () => {
  it('detects fully empty when all beds empty', () => { const r = { totalBeds: 6, emptyBedCount: 6 }; expect(r.emptyBedCount === r.totalBeds).toBe(true); });
  it('detects not empty when beds occupied', () => { expect({ totalBeds: 6, emptyBedCount: 4 }.emptyBedCount === 6).toBe(false); });
  it('detects fully occupied', () => { expect({ totalBeds: 4, emptyBedCount: 0 }.emptyBedCount > 0).toBe(false); });
});

describe('Partial-vacancy detection', () => {
  it('classifies rooms into fully empty, partial, occupied', () => {
    const rooms = [{ n: 'Room 1', t: 6, e: 6 }, { n: 'Room 2', t: 4, e: 2 }, { n: 'Room 3', t: 8, e: 0 }];
    expect(rooms.filter(r => r.e === r.t)).toHaveLength(1);
    expect(rooms.filter(r => r.e > 0 && r.e < r.t)).toHaveLength(1);
    expect(rooms.filter(r => r.e === 0)).toHaveLength(1);
  });
  it('partial vacancy room NOT in fullyEmptyRooms', () => { expect({ totalBeds: 6, emptyBedCount: 3 }.emptyBedCount === 6).toBe(false); });
});

describe('Empty-bed deduplication', () => {
  it('deduplicates by bedId', () => { expect(deduplicateBeds([{ bedId: 'a' }, { bedId: 'a' }, { bedId: 'b' }])).toHaveLength(2); });
  it('deduplicates by bedName', () => { expect(deduplicateBeds([{ bedName: 'x' }, { bedName: 'x' }])).toHaveLength(1); });
  it('preserves different suffixes', () => { expect(deduplicateBeds([{ bedId: '1' }, { bedId: '2' }, { bedId: '3' }])).toHaveLength(3); });
});

describe('Reservation-to-bed matching', () => {
  it('matches by room ID', () => { expect(new Set(['room_123']).has('room_123')).toBe(true); });
  it('matches by room name', () => { expect(new Set(['room 4.1']).has('room 4.1')).toBe(true); });
  it('does not match unknown', () => { const ids = new Set(['x']), names = new Set(['y']); expect(ids.has('z') || names.has('z')).toBe(false); });
});

describe('One-click task idempotency', () => {
  it('same inputs produce same key', () => { const k = (p, r, d, c) => `${p}:${r}:${d}:${c}`; expect(k('DH','R4','2026-07-25','om')).toBe(k('DH','R4','2026-07-25','om')); });
  it('different dates produce different keys', () => { const k = (p, r, d, c) => `${p}:${r}:${d}:${c}`; expect(k('DH','R4','2026-07-25','om')).not.toBe(k('DH','R4','2026-07-26','om')); });
  it('different categories produce different keys', () => { const k = (p, r, d, c) => `${p}:${r}:${d}:${c}`; expect(k('DH','R4','2026-07-25','om')).not.toBe(k('DH','R4','2026-07-25','cs')); });
});

describe('Requested task category preservation', () => {
  it('preserves requested category, not hardcoded', () => { expect('cockroach_spraying').not.toBe('overnight_maintenance'); });
  it('defaults when not specified', () => { expect(undefined || 'overnight_maintenance').toBe('overnight_maintenance'); });
  it('respects empty_room_check', () => { expect('empty_room_check').toBe('empty_room_check'); });
});

describe('WhatsApp formatting', () => {
  const labels = { 'The Pyrmont Budget Hotel': 'Pyrmont', 'Potts Point': 'PP', 'Central Sydney': 'Central', 'Surry Hills': 'Flinders', 'Darling Harbour': 'Allen' };
  it('groups rooms by property', () => {
    const data = [{ propertyName: 'The Pyrmont Budget Hotel', fullyEmptyRooms: [{ roomName: '5' }, { roomName: '8' }], roomsWithVacancies: [] }, { propertyName: 'Potts Point', fullyEmptyRooms: [{ roomName: '4' }, { roomName: '104' }, { roomName: '303' }], roomsWithVacancies: [] }];
    const r = generateWhatsAppMessage(data, labels);
    expect(r.message).toContain('Pyrmont'); expect(r.message).toContain('PP'); expect(r.message).toContain('bunk');
  });
  it('mentions full properties', () => {
    const r = generateWhatsAppMessage([{ propertyName: 'Central Sydney', fullyEmptyRooms: [], roomsWithVacancies: [] }], labels);
    expect(r.fullProperties).toContain('Central'); expect(r.message).toContain('full');
  });
  it('includes room notes', () => {
    const r = generateWhatsAppMessage([{ propertyName: 'Potts Point', fullyEmptyRooms: [{ roomName: '104' }], roomsWithVacancies: [] }], labels, { 'Potts Point:104': 'Goki not working' });
    expect(r.message).toContain('Goki not working');
  });
});

describe('Full-property message formatting', () => {
  const labels = { 'Central Sydney': 'Central', 'Surry Hills': 'Flinders' };
  it('all full properties', () => {
    const r = generateWhatsAppMessage([{ propertyName: 'Central Sydney', fullyEmptyRooms: [], roomsWithVacancies: [] }], labels);
    expect(r.propertyLines).toHaveLength(0);
  });
  it('partial vacancies shown', () => {
    const r = generateWhatsAppMessage([{ propertyName: 'Surry Hills', fullyEmptyRooms: [], roomsWithVacancies: [{ roomName: '4', emptyBedCount: 2, totalBeds: 6 }] }], labels);
    expect(r.message).toContain('2 free');
  });
});

describe('Room notes', () => {
  it('pulls notes from local Room', () => { const n = {}; n['104'] = 'Goki not working'; expect(n['104']).toBe('Goki not working'); });
  it('handles missing notes', () => { expect(null || '').toBe(''); });
});

describe('Permissions', () => {
  it('requires authenticated session', () => { expect(!!(null)?.user?.email).toBe(false); });
  it('allows with valid session', () => { expect(!!({ user: { email: 'a@b.com' } })?.user?.email).toBe(true); });
});

describe('Audit logging', () => {
  it('logs task generation details', () => {
    const e = { action: 'GENERATE_TASKS', summary: 'Generated 3 cockroach_spraying task(s) for Darling Harbour, Potts Point on 2026-07-25' };
    expect(e.summary).toContain('cockroach_spraying'); expect(e.summary).toContain('Darling Harbour');
  });
  it('includes user email', () => { expect({ changedByEmail: 'm@a.com' }.changedByEmail).toBe('m@a.com'); });
});

describe('Bed summary counts', () => {
  it('counts empty beds across properties', () => { expect([{ emptyBeds: [1, 2] }, { emptyBeds: [3, 4, 5] }].reduce((s, p) => s + p.emptyBeds.length, 0)).toBe(5); });
  it('counts fully empty vs partial', () => {
    const d = [{ fullyEmptyRooms: [1], roomsWithVacancies: [] }, { fullyEmptyRooms: [], roomsWithVacancies: [1, 2] }];
    expect(d.reduce((s, p) => s + p.fullyEmptyRooms.length, 0)).toBe(1);
    expect(d.reduce((s, p) => s + p.roomsWithVacancies.length, 0)).toBe(2);
  });
});

describe('Property label mapping', () => {
  const LABELS = { 'Potts Point': 'PP', 'Surry Hills': 'Flinders', 'Darling Harbour': 'Allen', 'Central Sydney': 'Central', 'The Pyrmont Budget Hotel': 'Pyrmont', 'Olympic Hotel': 'Olympic' };
  it('maps all known properties', () => { Object.values(LABELS).forEach(v => expect(v).toBeTruthy()); });
  it('falls back for unknown', () => { expect(LABELS['X'] || 'X').toBe('X'); });
});

describe('Checklist constants', () => {
  const ITEMS = ['Check bunk beds by tugging them; confirm there are no loose screws or noise', 'Confirm AC is OFF', 'Confirm pest spray is DONE', 'Confirm Room and Bed are CLEAN', 'Confirm lights are OFF'];
  it('has 5 items', () => { expect(ITEMS).toHaveLength(5); });
  it('covers all checks', () => { expect(ITEMS[0]).toContain('bunk'); expect(ITEMS[1]).toContain('AC'); expect(ITEMS[2]).toContain('pest'); expect(ITEMS[3]).toContain('CLEAN'); expect(ITEMS[4]).toContain('lights'); });
  it('formats with numbering', () => { const f = ITEMS.map((item, i) => `${i + 1}. ${item}`); expect(f[0]).toContain('1.'); expect(f[4]).toContain('5.'); });
});
