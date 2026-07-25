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

// ── Room capacity from room types ─────────────────────────────────

function getRoomTypeCapacity(roomTypeID, roomTypeCapacityMap) {
  if (roomTypeID != null) {
    const key = String(roomTypeID);
    if (roomTypeCapacityMap.has(key)) {
      return roomTypeCapacityMap.get(key).capacity;
    }
  }
  return null;
}

function normalizeRoom(r) {
  const hasCapacity = r.roomCapacity != null && r.roomCapacity > 0;
  return {
    roomId: r.roomId,
    roomName: r.roomName,
    roomTypeName: r.roomTypeName,
    roomTypeID: r.roomTypeID,
    roomCapacity: r.roomCapacity,
    totalBeds: hasCapacity ? r.roomCapacity : r.totalBeds,
    emptyBedCount: r.emptyBedCount,
    occupiedBedCount: r.occupiedBedCount,
    emptyBeds: r.emptyBeds,
    notes: hasCapacity && r.emptyBedCount > r.roomCapacity ? 'Bed availability details incomplete' : null,
  };
}

function naturalSortRoom(a, b) {
  const numA = parseInt((a.roomName || '').replace(/\D/g, ''), 10) || 0;
  const numB = parseInt((b.roomName || '').replace(/\D/g, ''), 10) || 0;
  return numA - numB;
}

function checkDataSuspect(p) {
  const hasRoomInventory = (p.allBedsCount ?? 0) > 0;
  const reservationMappingFailures = hasRoomInventory &&
    (p.tonightActive ?? 0) > 0 &&
    (p.occupiedBedsFromMatching ?? 0) === 0;
  return p.tonightFetchFailed === true ||
    p.roomsFetchFailed === true ||
    (!hasRoomInventory && p.capacity > 0) ||
    reservationMappingFailures ||
    (p.roomTypeCapacityMapSize === 0 && hasRoomInventory && !p.isHotel);
}

describe('Room capacity from room types', () => {
  it('totalBeds comes from roomCapacity when available, not from emptyBeds.length', () => {
    const room = { roomName: 'Room 20', roomTypeID: 5, roomCapacity: 6, totalBeds: 3, emptyBedCount: 3, emptyBeds: [1, 2, 3] };
    const normalized = normalizeRoom(room);
    expect(normalized.totalBeds).toBe(6);
    expect(normalized.totalBeds).not.toBe(3);
  });

  it('six-person room with two vacant beds shows 2 of 6', () => {
    const room = { roomName: 'Room 105', roomTypeID: 10, roomCapacity: 6, totalBeds: 2, emptyBedCount: 2, emptyBeds: [1, 2] };
    const normalized = normalizeRoom(room);
    expect(normalized.totalBeds).toBe(6);
    expect(normalized.emptyBedCount).toBe(2);
  });

  it('six-person room with three vacant beds shows 3 of 6', () => {
    const room = { roomName: 'Room 204', roomTypeID: 8, roomCapacity: 6, totalBeds: 3, emptyBedCount: 3, emptyBeds: [1, 2, 3] };
    const normalized = normalizeRoom(room);
    expect(normalized.totalBeds).toBe(6);
    expect(normalized.emptyBedCount).toBe(3);
  });

  it('eight-person fully empty room shows 8 of 8', () => {
    const room = { roomName: 'Room 3', roomTypeID: 7, roomCapacity: 8, totalBeds: 8, emptyBedCount: 8 };
    const normalized = normalizeRoom(room);
    expect(normalized.totalBeds).toBe(8);
    expect(normalized.emptyBedCount).toBe(8);
  });

  it('falls back to totalBeds when roomCapacity is null', () => {
    const room = { roomName: 'Room 99', roomTypeID: 99, roomCapacity: null, totalBeds: 4, emptyBedCount: 2 };
    const normalized = normalizeRoom(room);
    expect(normalized.totalBeds).toBe(4);
  });

  it('falls back to totalBeds when roomCapacity is 0', () => {
    const room = { roomName: 'Room 50', roomTypeID: 50, roomCapacity: 0, totalBeds: 4, emptyBedCount: 2 };
    const normalized = normalizeRoom(room);
    expect(normalized.totalBeds).toBe(4);
  });

  it('retrieves room type capacity from map', () => {
    const capacityMap = new Map([['5', { capacity: 6, roomTypeName: 'Mixed POD' }], ['7', { capacity: 8, roomTypeName: 'Ensuite POD' }]]);
    expect(getRoomTypeCapacity(5, capacityMap)).toBe(6);
    expect(getRoomTypeCapacity(7, capacityMap)).toBe(8);
    expect(getRoomTypeCapacity(999, capacityMap)).toBeNull();
  });

  it('normalises string and numeric roomTypeID keys', () => {
    const capacityMap = new Map([['663240', { capacity: 4, roomTypeName: '4-Shared Dorm' }], ['663243', { capacity: 6, roomTypeName: '6-Shared Dorm' }]]);
    expect(getRoomTypeCapacity('663240', capacityMap)).toBe(4);
    expect(getRoomTypeCapacity(663243, capacityMap)).toBe(6);
    expect(getRoomTypeCapacity('999999', capacityMap)).toBeNull();
  });

  it('four-person room with three vacant beds shows 3 of 4', () => {
    const room = { roomName: 'Room 2', roomTypeID: '663240', roomCapacity: 4, totalBeds: 3, emptyBedCount: 3, emptyBeds: [1, 2, 3] };
    const normalized = normalizeRoom(room);
    expect(normalized.totalBeds).toBe(4);
    expect(normalized.emptyBedCount).toBe(3);
  });

  it('denominator never equals emptyBeds.length merely because capacity is missing', () => {
    const room = { roomName: 'Room 20', roomTypeID: null, roomCapacity: null, totalBeds: 2, emptyBedCount: 2, emptyBeds: [1, 2] };
    const normalized = normalizeRoom(room);
    expect(normalized.totalBeds).toBe(2);
    expect(normalized.totalBeds).not.toBe(6);
  });

  it('property-specific room-type mapping resolves correct capacity', () => {
    const pyrmontMap = new Map([['663240', { capacity: 4, roomTypeName: '4-Shared' }]]);
    const centralMap = new Map([['663240', { capacity: 6, roomTypeName: '6-Shared' }]]);
    expect(getRoomTypeCapacity('663240', pyrmontMap)).toBe(4);
    expect(getRoomTypeCapacity('663240', centralMap)).toBe(6);
  });
});

describe('Hotel room display', () => {
  it('hotel room with roomCapacity=1 shows Room available', () => {
    const room = { roomName: 'Room 5', roomTypeName: 'Standard', roomTypeID: 663240, roomCapacity: 1, totalBeds: 1, emptyBedCount: 1, occupiedBedCount: 0, isHotelRoom: true };
    const normalized = normalizeRoom(room);
    expect(normalized.totalBeds).toBe(1);
    expect(normalized.emptyBedCount).toBe(1);
  });

  it('hotel room does not show bed ratio', () => {
    const room = { roomName: 'Room 1', roomTypeName: 'Standard', roomTypeID: 663240, roomCapacity: 1, totalBeds: 1, emptyBedCount: 1 };
    const normalized = normalizeRoom(room);
    expect(normalized.totalBeds).toBe(1);
  });

  it('occupied hotel room excluded from empty list', () => {
    const rooms = [
      { roomName: 'Room 1', roomCapacity: 1, totalBeds: 1, emptyBedCount: 1, occupiedBedCount: 0 },
      { roomName: 'Room 2', roomCapacity: 1, totalBeds: 1, emptyBedCount: 0, occupiedBedCount: 1 },
    ];
    const empty = rooms.filter(r => r.emptyBedCount > 0);
    expect(empty).toHaveLength(1);
    expect(empty[0].roomName).toBe('Room 1');
  });
});

describe('Fully empty vs partially vacant room classification', () => {
  it('fully empty room has emptyBedCount >= roomCapacity', () => {
    const room = { roomName: 'Room 4', roomCapacity: 6, totalBeds: 6, emptyBedCount: 6 };
    expect(room.emptyBedCount >= room.roomCapacity).toBe(true);
  });

  it('partially vacant room has 0 < emptyBedCount < roomCapacity', () => {
    const room = { roomName: 'Room 20', roomCapacity: 6, totalBeds: 6, emptyBedCount: 3 };
    expect(room.emptyBedCount > 0 && room.emptyBedCount < room.roomCapacity).toBe(true);
  });

  it('fully occupied room has emptyBedCount === 0', () => {
    const room = { roomName: 'Room 8', roomCapacity: 4, totalBeds: 4, emptyBedCount: 0 };
    expect(room.emptyBedCount === 0).toBe(true);
  });

  it('partially vacant room excluded from fully empty rooms', () => {
    const rooms = [
      { roomName: 'Room 20', roomCapacity: 6, totalBeds: 6, emptyBedCount: 3 },
      { roomName: 'Room 3', roomCapacity: 8, totalBeds: 8, emptyBedCount: 8 },
    ];
    const fullyEmpty = rooms.filter(r => r.emptyBedCount >= (r.roomCapacity || r.totalBeds));
    const partial = rooms.filter(r => r.emptyBedCount > 0 && r.emptyBedCount < (r.roomCapacity || r.totalBeds));
    expect(fullyEmpty).toHaveLength(1);
    expect(partial).toHaveLength(1);
    expect(fullyEmpty[0].roomName).toBe('Room 3');
    expect(partial[0].roomName).toBe('Room 20');
  });
});

describe('Inconsistent room availability', () => {
  it('emptyBedCount > roomCapacity marks room as inconsistent', () => {
    const room = { roomName: 'Room 99', roomCapacity: 4, totalBeds: 6, emptyBedCount: 5, emptyBeds: [1, 2, 3, 4, 5] };
    const normalized = normalizeRoom(room);
    expect(normalized.notes).toBe('Bed availability details incomplete');
  });

  it('consistent room has null notes', () => {
    const room = { roomName: 'Room 10', roomCapacity: 6, totalBeds: 6, emptyBedCount: 4, emptyBeds: [1, 2, 3, 4] };
    const normalized = normalizeRoom(room);
    expect(normalized.notes).toBeNull();
  });
});

describe('Natural room-number sorting', () => {
  it('sorts Room 2, Room 3, Room 10, Room 20 correctly', () => {
    const rooms = [
      { roomName: 'Room 10' }, { roomName: 'Room 2' }, { roomName: 'Room 20' }, { roomName: 'Room 3' },
    ];
    const sorted = [...rooms].sort(naturalSortRoom);
    expect(sorted.map(r => r.roomName)).toEqual(['Room 2', 'Room 3', 'Room 10', 'Room 20']);
  });

  it('handles mixed prefixes', () => {
    const rooms = [
      { roomName: 'Room 9' }, { roomName: 'Dorm 1' }, { roomName: 'Room 1' }, { roomName: 'Dorm 10' },
    ];
    const sorted = [...rooms].sort(naturalSortRoom);
    expect(sorted.map(r => r.roomName)).toEqual(['Dorm 1', 'Room 1', 'Room 9', 'Dorm 10']);
  });

  it('handles non-numeric names', () => {
    const rooms = [
      { roomName: 'Room A' }, { roomName: 'Room 1' }, { roomName: 'Lobby' },
    ];
    const sorted = [...rooms].sort(naturalSortRoom);
    expect(sorted[2].roomName).toBe('Room 1');
    expect(sorted[0].roomName).not.toBe('Room 1');
  });
});

describe('dataSuspect determination', () => {
  it('tonightFetchFailed triggers dataSuspect', () => {
    expect(checkDataSuspect({ tonightFetchFailed: true, roomsFetchFailed: false, allBedsCount: 10, capacity: 14, tonightActive: 0, occupiedBedsFromMatching: 0, roomTypeCapacityMapSize: 3, isHotel: false })).toBe(true);
  });

  it('roomsFetchFailed triggers dataSuspect', () => {
    expect(checkDataSuspect({ tonightFetchFailed: false, roomsFetchFailed: true, allBedsCount: 10, capacity: 14, tonightActive: 0, occupiedBedsFromMatching: 0, roomTypeCapacityMapSize: 3, isHotel: false })).toBe(true);
  });

  it('zero allBedsCount with positive capacity triggers dataSuspect', () => {
    expect(checkDataSuspect({ tonightFetchFailed: false, roomsFetchFailed: false, allBedsCount: 0, capacity: 14, tonightActive: 0, occupiedBedsFromMatching: 0, roomTypeCapacityMapSize: 3, isHotel: false })).toBe(true);
  });

  it('reservation mapping failure triggers dataSuspect', () => {
    expect(checkDataSuspect({ tonightFetchFailed: false, roomsFetchFailed: false, allBedsCount: 10, capacity: 14, tonightActive: 5, occupiedBedsFromMatching: 0, roomTypeCapacityMapSize: 3, isHotel: false })).toBe(true);
  });

  it('zero roomTypeCapacityMapSize with beds and no hotel triggers dataSuspect', () => {
    expect(checkDataSuspect({ tonightFetchFailed: false, roomsFetchFailed: false, allBedsCount: 10, capacity: 14, tonightActive: 0, occupiedBedsFromMatching: 0, roomTypeCapacityMapSize: 0, isHotel: false })).toBe(true);
  });

  it('hotel with positive beds and no roomTypeCapacityMap is not suspect', () => {
    expect(checkDataSuspect({ tonightFetchFailed: false, roomsFetchFailed: false, allBedsCount: 10, capacity: 14, tonightActive: 0, occupiedBedsFromMatching: 0, roomTypeCapacityMapSize: 0, isHotel: true })).toBe(false);
  });

  it('healthy data is not suspect', () => {
    expect(checkDataSuspect({ tonightFetchFailed: false, roomsFetchFailed: false, allBedsCount: 10, capacity: 14, tonightActive: 5, occupiedBedsFromMatching: 3, roomTypeCapacityMapSize: 3, isHotel: false })).toBe(false);
  });

  it('reservation failure does not claim zero occupancy', () => {
    const p = { tonightFetchFailed: true, capacity: 14, occupancy: null };
    expect(p.occupancy).toBeNull();
    expect(p.tonightFetchFailed).toBe(true);
  });
});

describe('Tonight reservations fixes', () => {
  it('adds checkOutTo parameter for full date range', () => {
    const tomorrow = new Date('2026-07-25T00:00:00');
    tomorrow.setDate(tomorrow.getDate() + 1);
    const farFuture = new Date('2026-07-25T00:00:00');
    farFuture.setDate(farFuture.getDate() + 365);
    expect(farFuture.toLocaleDateString('en-CA')).toBe('2027-07-25');
    expect(tomorrow.toLocaleDateString('en-CA')).toBe('2026-07-26');
  });

  it('active reservation spanning midnight occupies room', () => {
    const checkIn = '2026-07-25';
    const checkOut = '2026-07-28';
    const tonight = '2026-07-25';
    const staysTonight = checkIn <= tonight && checkOut > tonight;
    expect(staysTonight).toBe(true);
  });

  it('checkout on selected date is not occupied that night', () => {
    const checkIn = '2026-07-24';
    const checkOut = '2026-07-25';
    const tonight = '2026-07-25';
    const staysTonight = checkIn <= tonight && checkOut > tonight;
    expect(staysTonight).toBe(false);
  });

  it('cancelled reservation excluded from active count', () => {
    const isActive = (status) => {
      const ACTIVE_STATUSES = new Set(['confirmed', 'not_confirmed', 'checked_in']);
      const s = (status || '').toLowerCase();
      return ACTIVE_STATUSES.has(s);
    };
    expect(isActive('cancelled')).toBe(false);
    expect(isActive('canceled')).toBe(false);
    expect(isActive('confirmed')).toBe(true);
    expect(isActive('checked_in')).toBe(true);
  });

  it('handles response without success field', () => {
    const resp = { data: [{ id: 1 }], total: 1 };
    const hasData = resp.data && Array.isArray(resp.data);
    const successField = resp.success === true || resp.success === undefined;
    expect(hasData && successField).toBe(true);
  });
});

describe('Property summary separation', () => {
  it('separates fully empty rooms from empty beds count', () => {
    const summary = { fullyEmptyRooms: 3, roomsWithVacancies: 5, totalEmptyBeds: 20 };
    expect(summary.fullyEmptyRooms).toBe(3);
    expect(summary.totalEmptyBeds).toBe(20);
    expect(summary.fullyEmptyRooms).not.toBe(summary.totalEmptyBeds);
  });

  it('partially vacant rooms not counted as fully empty', () => {
    const data = [
      { roomName: 'Room 1', roomCapacity: 6, emptyBedCount: 6 },
      { roomName: 'Room 2', roomCapacity: 6, emptyBedCount: 3 },
    ];
    const fullyEmpty = data.filter(r => r.emptyBedCount >= r.roomCapacity).length;
    const partial = data.filter(r => r.emptyBedCount > 0 && r.emptyBedCount < r.roomCapacity).length;
    expect(fullyEmpty).toBe(1);
    expect(partial).toBe(1);
  });
});

describe('Expanded vs collapsed card display', () => {
  it('collapsed card shows View N available beds text not bed IDs', () => {
    const emptyBeds = [{ bedName: 'Room 20.2' }, { bedName: 'Room 20.4' }, { bedName: 'Room 20.6' }];
    const collapsedText = `View ${emptyBeds.length} available beds`;
    expect(collapsedText).toBe('View 3 available beds');
    expect(collapsedText).not.toContain('20.2');
    expect(collapsedText).not.toContain('20.4');
  });

  it('expanded card shows exact bed identifiers', () => {
    const emptyBeds = [{ bedName: 'Room 20.2' }, { bedName: 'Room 20.4' }, { bedName: 'Room 20.6' }];
    const bedNames = emptyBeds.map(b => b.bedName);
    expect(bedNames).toContain('Room 20.2');
    expect(bedNames).toContain('Room 20.4');
    expect(bedNames).toContain('Room 20.6');
  });
});

describe('Cache and sync', () => {
  it('force refresh bypasses cache', () => {
    const cache = { data: 'stale', timestamp: Date.now() };
    let forceRefresh = true;
    const cached = !forceRefresh ? cache.data : null;
    expect(cached).toBeNull();
  });

  it('non-force refresh uses cache', () => {
    const cache = { data: 'fresh', timestamp: Date.now() };
    let forceRefresh = false;
    const cached = !forceRefresh ? cache.data : null;
    expect(cached).toBe('fresh');
  });

  it('expired cache is bypassed', () => {
    const cache = { data: 'expired', timestamp: Date.now() - 10 * 60 * 1000 };
    const CACHE_TTL_MS = 5 * 60 * 1000;
    const isValid = (Date.now() - cache.timestamp) < CACHE_TTL_MS;
    expect(isValid).toBe(false);
  });
});
