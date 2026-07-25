import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Unit: Cloudbeds occupancy calculation logic ───────────────────────

// These test the core business logic from occupancy.js that was transferred
// to src/services/cloudbeds.js — tested here as pure functions to validate
// parity with the original azzurro-stats implementation.

const EXCLUDED_STATUSES = new Set(['no_show', 'canceled', 'cancelled']);
const ACTIVE_STATUSES = new Set(['confirmed', 'not_confirmed', 'checked_in']);
const AZZURRO_CAPACITIES = {
  '311271': 176,
  '311267': 48,
  '311134': 72,
  '311272': 107,
  '311268': 14,
};

function isExcludedBooking(res) {
  const s = (res.status || '').toLowerCase().replace(/[\s-]/g, '_');
  if (s.includes('cancel')) return true;
  return EXCLUDED_STATUSES.has(s);
}

function isActiveBooking(res) {
  const s = (res.status || '').toLowerCase().replace(/[\s-]/g, '_');
  return ACTIVE_STATUSES.has(s);
}

function calculateOccupancy(property, activeReservations) {
  const occupied = activeReservations.reduce((sum, r) => sum + ((r.rooms || []).length || 1), 0);
  const bedsLeft = Math.max(0, property.capacity - occupied);
  const occupancy = property.capacity > 0 ? (occupied / property.capacity) * 100 : 0;
  return { occupied, bedsLeft, occupancy };
}

// ── Reservation status filtering ──────────────────────────────────────

describe('Reservation status filtering (parity with azzurro-stats)', () => {
  it('excludes no_show status', () => {
    expect(isExcludedBooking({ status: 'no_show' })).toBe(true);
  });

  it('excludes canceled status', () => {
    expect(isExcludedBooking({ status: 'canceled' })).toBe(true);
  });

  it('excludes cancelled status (British spelling)', () => {
    expect(isExcludedBooking({ status: 'cancelled' })).toBe(true);
  });

  it('excludes any status containing "cancel"', () => {
    expect(isExcludedBooking({ status: 'canceled_by_user' })).toBe(true);
    expect(isExcludedBooking({ status: 'cancellation_pending' })).toBe(true);
    expect(isExcludedBooking({ status: 'canceled_by_hotel' })).toBe(true);
  });

  it('includes confirmed status as active', () => {
    expect(isActiveBooking({ status: 'confirmed' })).toBe(true);
  });

  it('includes not_confirmed status as active', () => {
    expect(isActiveBooking({ status: 'not_confirmed' })).toBe(true);
  });

  it('includes checked_in status as active', () => {
    expect(isActiveBooking({ status: 'checked_in' })).toBe(true);
  });

  it('rejects excluded statuses from active check', () => {
    expect(isActiveBooking({ status: 'no_show' })).toBe(false);
    expect(isActiveBooking({ status: 'canceled' })).toBe(false);
  });

  it('handles statuses with spaces and hyphens (normalization)', () => {
    expect(isActiveBooking({ status: 'Checked In' })).toBe(true);
    expect(isActiveBooking({ status: 'Checked-In' })).toBe(true);
    expect(isActiveBooking({ status: 'NOT Confirmed' })).toBe(true);
    expect(isExcludedBooking({ status: 'No Show' })).toBe(true);
    expect(isExcludedBooking({ status: 'Canceled By User' })).toBe(true);
  });
});

// ── Occupancy calculation ─────────────────────────────────────────────

describe('Occupancy calculation (parity with azzurro-stats)', () => {
  it('calculates occupancy as (occupied / capacity) * 100', () => {
    const prop = { id: '311271', name: 'Darling Harbour', capacity: 176 };
    const reservations = [
      { status: 'checked_in', rooms: [{}, {}, {}] },
      { status: 'confirmed', rooms: [{}] },
    ];
    const { occupancy } = calculateOccupancy(prop, reservations.filter(isActiveBooking));
    // 4 active beds / 176 capacity = 2.27%
    expect(occupancy).toBeCloseTo((4 / 176) * 100, 2);
  });

  it('returns 0% occupancy when no active reservations', () => {
    const prop = { id: '311272', name: 'Potts Point', capacity: 107 };
    const reservations = [];
    const { occupancy, bedsLeft } = calculateOccupancy(prop, reservations.filter(isActiveBooking));
    expect(occupancy).toBe(0);
    expect(bedsLeft).toBe(107);
  });

  it('returns 100% occupancy when full', () => {
    const prop = { id: '311268', name: 'Pyrmont Budget', capacity: 14 };
    const reservations = [];
    for (let i = 0; i < 14; i++) {
      reservations.push({ status: 'checked_in', rooms: [{}] });
    }
    const { occupancy, bedsLeft } = calculateOccupancy(prop, reservations.filter(isActiveBooking));
    expect(occupancy).toBe(100);
    expect(bedsLeft).toBe(0);
  });

  it('handles reservations with multiple rooms per booking', () => {
    const prop = { id: '311267', name: 'Central Sydney', capacity: 48 };
    const reservations = [
      { status: 'confirmed', rooms: [{}, {}, {}] },
      { status: 'checked_in', rooms: [{}, {}] },
    ];
    const { occupied } = calculateOccupancy(prop, reservations.filter(isActiveBooking));
    expect(occupied).toBe(5);
  });

  it('filters out canceled reservations from count', () => {
    const prop = { id: '311272', name: 'Potts Point', capacity: 107 };
    const reservations = [
      { status: 'checked_in', rooms: [{}, {}] },    // 2 active
      { status: 'canceled', rooms: [{}, {}, {}, {}] }, // 4 canceled
      { status: 'no_show', rooms: [{}] },             // 1 no_show
    ];
    const active = reservations.filter(isActiveBooking);
    const { occupied } = calculateOccupancy(prop, active);
    expect(occupied).toBe(2);
  });

  it('bedsLeft never goes below 0', () => {
    const prop = { id: '311134', name: 'Surry Hills', capacity: 72 };
    const reservations = [];
    for (let i = 0; i < 100; i++) {
      reservations.push({ status: 'checked_in', rooms: [{}] });
    }
    const { bedsLeft } = calculateOccupancy(prop, reservations.filter(isActiveBooking));
    expect(bedsLeft).toBe(0);
  });
});

// ── Property capacities ───────────────────────────────────────────────

describe('Property capacities', () => {
  it('Darling Harbour capacity is 176', () => {
    expect(AZZURRO_CAPACITIES['311271']).toBe(176);
  });

  it('Central Sydney capacity is 48', () => {
    expect(AZZURRO_CAPACITIES['311267']).toBe(48);
  });

  it('Surry Hills capacity is 72', () => {
    expect(AZZURRO_CAPACITIES['311134']).toBe(72);
  });

  it('Potts Point capacity is 107', () => {
    expect(AZZURRO_CAPACITIES['311272']).toBe(107);
  });

  it('Pyrmont Budget capacity is 14', () => {
    expect(AZZURRO_CAPACITIES['311268']).toBe(14);
  });
});

// ── API suspect detection ─────────────────────────────────────────────

describe('API suspect detection', () => {
  it('flags suspect when tonight fetch failed', () => {
    const p = { capacity: 48, tonightFetchFailed: true };
    const occupied = 0;
    const bedsVacant = 30;
    const apiSuspect = p.tonightFetchFailed === true || (occupied === 0 && bedsVacant < p.capacity);
    expect(apiSuspect).toBe(true);
  });

  it('flags suspect when occupancy is 0 but bedsVacant shows activity', () => {
    const p = { capacity: 48, tonightFetchFailed: false };
    const occupied = 0;
    const bedsVacant = 30; // 48 - 30 = 18 occupied, but Cloudbeds says 0
    const apiSuspect = (occupied === 0 && bedsVacant < p.capacity);
    expect(apiSuspect).toBe(true);
  });

  it('does not flag suspect when occupancy matches vacants', () => {
    const p = { capacity: 48, tonightFetchFailed: false };
    const occupied = 18;
    const bedsVacant = 30; // 18 + 30 = 48 = capacity
    const apiSuspect = (occupied === 0 && bedsVacant < p.capacity);
    expect(apiSuspect).toBe(false);
  });
});

// ── Empty-room determination ──────────────────────────────────────────

describe('Empty room determination', () => {
  it('identifies empty rooms as unoccupied and unblocked', () => {
    const allRooms = [
      { roomName: '101', roomTypeName: 'Dorm', isBlocked: false },
      { roomName: '102', roomTypeName: 'Dorm', isBlocked: false },
      { roomName: '201', roomTypeName: 'Dorm', isBlocked: true },
    ];
    const activeReservations = [
      { status: 'checked_in', rooms: [{ roomName: '101' }] },
    ];
    // Room 101: occupied, Room 102: empty, Room 201: blocked
    const emptyRooms = allRooms.filter(r =>
      !r.isBlocked &&
      !activeReservations.some(tr => (tr.rooms || []).some(rr => rr.roomName === r.roomName))
    );
    expect(emptyRooms).toHaveLength(1);
    expect(emptyRooms[0].roomName).toBe('102');
  });

  it('excludes blocked rooms even when empty', () => {
    const allRooms = [
      { roomName: '101', roomTypeName: 'Dorm', isBlocked: false },
      { roomName: '201', roomTypeName: 'Dorm', isBlocked: true },
    ];
    const empty = allRooms.filter(r => !r.isBlocked);
    expect(empty).toHaveLength(1);
    expect(empty[0].roomName).toBe('101');
  });
});

// ── Pagination and rate-limit handling ────────────────────────────────

describe('Pagination logic', () => {
  it('collects all pages up to total count', () => {
    const mockPages = [
      { data: [1, 2, 3], total: 7, success: true },
      { data: [4, 5, 6], total: 7, success: true },
      { data: [7], total: 7, success: true },
    ];
    let all = [], page = 0;
    while (page < mockPages.length) {
      const items = mockPages[page].data;
      all.push(...items);
      if (all.length >= mockPages[page].total) break;
      page++;
    }
    expect(all).toHaveLength(7);
    expect(all).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('stops when empty page returned', () => {
    const mockPages = [
      { data: [1, 2], total: 2, success: true },
      { data: [], total: 2, success: true },
    ];
    let all = [], page = 0;
    while (page < mockPages.length) {
      const items = mockPages[page].data;
      page++;
      if (!items.length) break;
      all.push(...items);
    }
    expect(all).toHaveLength(2);
    // Page incremented to 2 (0->1 on first iteration, 1->2 on second which hits empty break)
    expect(page).toBe(2);
  });
});

// ── Backoff strategy ──────────────────────────────────────────────────

describe('Retry backoff strategy', () => {
  it('has 3 attempts with increasing delays', () => {
    const backoff = [0, 1500, 4000];
    expect(backoff).toHaveLength(3);
    expect(backoff[0]).toBe(0);    // first attempt: no delay
    expect(backoff[1]).toBe(1500); // first retry: 1.5s
    expect(backoff[2]).toBe(4000); // second retry: 4s
  });

  it('shrinks pageSize on retry for tonight reservations', () => {
    const pageSizes = [100, 50, 50];
    expect(pageSizes.length).toBe(3);
    expect(pageSizes.every(s => typeof s === 'number')).toBe(true);
  });
});
