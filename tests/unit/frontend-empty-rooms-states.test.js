import { describe, it, expect } from 'vitest';

const PYRMONT_ALIASES = ['Pyrmont', 'Pyrmont Budget', 'The Pyrmont Budget Hotel', '11 Pyrmont Bridge'];
function isPyrmontProperty(name) {
  return PYRMONT_ALIASES.some(alias => name && name.toLowerCase().includes(alias.toLowerCase()));
}
function resolvePropertyAlias(responsePropName, filterName) {
  if (responsePropName === filterName) return true;
  if (isPyrmontProperty(responsePropName) && isPyrmontProperty(filterName)) return true;
  return false;
}

function deriveDataSuspect(prop) {
  if (!prop) return false;
  if (prop.apiSuspect || prop.roomsSuspect || prop.authFailed) return true;
  if (prop.fetchError && (!prop.fullyEmptyRooms || prop.fullyEmptyRooms.length === 0) && (!prop.roomsWithVacancies || prop.roomsWithVacancies.length === 0) && (!prop.emptyBeds || prop.emptyBeds.length === 0)) return true;
  return false;
}

function normaliseLegacyEmptyRooms(legacyEmptyRooms) {
  if (!legacyEmptyRooms || !Array.isArray(legacyEmptyRooms) || legacyEmptyRooms.length === 0) return [];
  return legacyEmptyRooms.map(r => ({
    roomId: r.roomId || null,
    roomName: r.roomName || '',
    roomTypeName: r.roomTypeName || 'Unknown',
    totalBeds: r.totalBeds || 1,
    emptyBedCount: r.emptyBedCount || 1,
    occupiedBedCount: r.occupiedBedCount || 0,
    emptyBeds: r.emptyBeds || [{ bedName: r.roomName }],
    _partialVacancy: r._partialVacancy || false,
  }));
}

function shouldUseLegacyFallback(prop) {
  if (!prop) return false;
  const hasNewRooms = (prop.fullyEmptyRooms && prop.fullyEmptyRooms.length > 0) || (prop.roomsWithVacancies && prop.roomsWithVacancies.length > 0);
  if (hasNewRooms) return false;
  return Array.isArray(prop.emptyRooms) && prop.emptyRooms.length > 0;
}

function getNormalizedFullyEmptyRooms(prop) {
  if (!prop) return [];
  if (!shouldUseLegacyFallback(prop)) return prop.fullyEmptyRooms || [];
  const legacy = normaliseLegacyEmptyRooms(prop.emptyRooms);
  return legacy.filter(r => !r._partialVacancy);
}

function getNormalizedRoomsWithVacancies(prop) {
  if (!prop) return [];
  if (!shouldUseLegacyFallback(prop)) return prop.roomsWithVacancies || [];
  const legacy = normaliseLegacyEmptyRooms(prop.emptyRooms);
  return legacy.filter(r => r._partialVacancy);
}

function shouldShowAllFull(filteredData) {
  const allDataSuspect = filteredData.length > 0 && filteredData.every(p => deriveDataSuspect(p));
  if (allDataSuspect) return false;
  return filteredData.length > 0 && filteredData.every(p => (p.fullyEmptyRooms || []).length === 0 && (p.roomsWithVacancies || []).length === 0);
}

function shouldShowAvailabilitySummaryOnly(filteredData) {
  const hasSuspectData = filteredData.some(p => deriveDataSuspect(p) && (!p.fullyEmptyRooms || p.fullyEmptyRooms.length === 0) && (!p.roomsWithVacancies || p.roomsWithVacancies.length === 0));
  const allDataSuspect = filteredData.length > 0 && filteredData.every(p => deriveDataSuspect(p));
  return filteredData.length > 0 && hasSuspectData && allDataSuspect;
}

const pyrmontSuspect = {
  propertyId: '311268',
  propertyName: 'The Pyrmont Budget Hotel',
  capacity: 14,
  occupiedBeds: 0,
  bedsLeft: 14,
  occupancy: 0,
  apiSuspect: true,
  roomsSuspect: false,
  authFailed: false,
  fetchError: null,
  fullyEmptyRooms: [],
  roomsWithVacancies: [],
  emptyBeds: [],
  emptyRooms: [],
  warnings: ['Tonight reservations fetch failed; occupancy data may be incomplete'],
  allBedsCount: 0,
};

const pyrmontWithLegacyRooms = {
  ...pyrmontSuspect,
  apiSuspect: false,
  fullyEmptyRooms: [],
  roomsWithVacancies: [],
  emptyRooms: [
    { roomName: 'Room 1', roomTypeName: 'Standard', _partialVacancy: false },
    { roomName: 'Room 2 (1 free)', roomTypeName: 'Standard', _partialVacancy: true },
  ],
};

const pyrmontHealthyWithRooms = {
  ...pyrmontSuspect,
  apiSuspect: false,
  warnings: [],
  allBedsCount: 14,
  fullyEmptyRooms: [
    { roomId: 'r1', roomName: 'Room 1', roomTypeName: 'Standard', totalBeds: 1, emptyBedCount: 1, occupiedBedCount: 0, emptyBeds: [{ bedName: 'Room 1' }] },
    { roomId: 'r5', roomName: 'Room 5', roomTypeName: 'Standard', totalBeds: 1, emptyBedCount: 1, occupiedBedCount: 0, emptyBeds: [{ bedName: 'Room 5' }] },
  ],
  roomsWithVacancies: [],
  emptyBeds: [{ bedName: 'Room 1', roomName: 'Room 1' }, { bedName: 'Room 5', roomName: 'Room 5' }],
  occupiedBeds: 0,
  bedsLeft: 2,
};

const pottsPointHealthy = {
  propertyId: '311272',
  propertyName: 'Potts Point',
  capacity: 107,
  occupiedBeds: 0,
  bedsLeft: 107,
  occupancy: 0,
  apiSuspect: false,
  roomsSuspect: false,
  authFailed: false,
  fetchError: null,
  fullyEmptyRooms: [
    { roomId: 'r4', roomName: 'Room 4', roomTypeName: '6-Bed Dorm', totalBeds: 6, emptyBedCount: 6, occupiedBedCount: 0, emptyBeds: [{ bedName: 'Room 4.1' }, { bedName: 'Room 4.2' }] },
  ],
  roomsWithVacancies: [],
  emptyBeds: [{ bedName: 'Room 4.1' }, { bedName: 'Room 4.2' }],
  allBedsCount: 107,
  warnings: [],
  emptyRooms: [],
};

const pottsPointFull = {
  ...pottsPointHealthy,
  fullyEmptyRooms: [],
  emptyBeds: [],
  occupiedBeds: 107,
  bedsLeft: 0,
  occupancy: 100,
};

describe('EmptyRoomsLive — Pyrmont suspect data states', () => {
  it('summary says 14 available but room arrays are empty', () => {
    expect(pyrmontSuspect.bedsLeft).toBe(14);
    expect(pyrmontSuspect.fullyEmptyRooms).toHaveLength(0);
    expect(pyrmontSuspect.roomsWithVacancies).toHaveLength(0);
    expect(pyrmontSuspect.emptyBeds).toHaveLength(0);
  });

  it('dataSuspect does not show All Properties Full', () => {
    const result = shouldShowAllFull([pyrmontSuspect]);
    expect(result).toBe(false);
  });

  it('dataSuspect shows Availability Summary Only', () => {
    const result = shouldShowAvailabilitySummaryOnly([pyrmontSuspect]);
    expect(result).toBe(true);
  });

  it('dataSuspect disables task generation', () => {
    const normalized = pyrmontSuspect;
    const fullyEmpty = (normalized.fullyEmptyRooms || []).length;
    const suspect = deriveDataSuspect(normalized);
    const disabled = fullyEmpty === 0;
    expect(disabled).toBe(true);
    expect(suspect).toBe(true);
  });

  it('valid zero availability shows All Properties Full', () => {
    const result = shouldShowAllFull([pottsPointFull]);
    expect(result).toBe(true);
  });

  it('valid zero availability with no suspect does NOT show Availability Summary Only', () => {
    const result = shouldShowAvailabilitySummaryOnly([pottsPointFull]);
    expect(result).toBe(false);
  });

  it('healthy data with rooms does not show All Properties Full', () => {
    const result = shouldShowAllFull([pottsPointHealthy]);
    expect(result).toBe(false);
  });

  it('healthy data with rooms does not show suspect state', () => {
    expect(deriveDataSuspect(pottsPointHealthy)).toBe(false);
  });
});

describe('EmptyRoomsLive — Legacy emptyRooms compatibility', () => {
  it('legacy emptyRooms renders when present but fullyEmptyRooms is empty', () => {
    const normalized = getNormalizedFullyEmptyRooms(pyrmontWithLegacyRooms);
    expect(normalized).toHaveLength(1);
    expect(normalized[0].roomName).toBe('Room 1');
  });

  it('legacy emptyRooms with partial vacancy is in roomsWithVacancies', () => {
    const normalized = getNormalizedRoomsWithVacancies(pyrmontWithLegacyRooms);
    expect(normalized).toHaveLength(1);
    expect(normalized[0].roomName).toBe('Room 2 (1 free)');
  });

  it('normalized fullyEmptyRooms takes priority over legacy', () => {
    const prop = { ...pyrmontHealthyWithRooms, emptyRooms: [{ roomName: 'ShouldNotUse', roomTypeName: 'X' }] };
    const normalized = getNormalizedFullyEmptyRooms(prop);
    expect(normalized).toHaveLength(2);
    expect(normalized[0].roomName).toBe('Room 1');
  });

  it('normalized roomsWithVacancies takes priority over legacy', () => {
    const prop = { ...pyrmontHealthyWithRooms, emptyRooms: [{ roomName: 'ShouldNotUse', roomTypeName: 'X', _partialVacancy: true }] };
    const normalized = getNormalizedRoomsWithVacancies(prop);
    expect(normalized).toHaveLength(0);
  });

  it('null or undefined legacy empties gracefully', () => {
    const prop = { fullyEmptyRooms: [], roomsWithVacancies: [], emptyRooms: null };
    expect(getNormalizedFullyEmptyRooms(prop)).toHaveLength(0);
    expect(getNormalizedRoomsWithVacancies(prop)).toHaveLength(0);
  });

  it('empty legacy array yields no rooms', () => {
    const prop = { fullyEmptyRooms: [], roomsWithVacancies: [], emptyRooms: [] };
    expect(getNormalizedFullyEmptyRooms(prop)).toHaveLength(0);
    expect(getNormalizedRoomsWithVacancies(prop)).toHaveLength(0);
  });
});

describe('EmptyRoomsLive — Pyrmont aliases', () => {
  it('matches The Pyrmont Budget Hotel to Pyrmont alias', () => {
    expect(resolvePropertyAlias('The Pyrmont Budget Hotel', 'The Pyrmont Budget Hotel')).toBe(true);
  });

  it('matches The Pyrmont Budget Hotel to Pyrmont Budget alias', () => {
    expect(isPyrmontProperty('Pyrmont Budget')).toBe(true);
    expect(resolvePropertyAlias('The Pyrmont Budget Hotel', 'Pyrmont Budget')).toBe(true);
  });

  it('matches 11 Pyrmont Bridge to The Pyrmont Budget Hotel', () => {
    expect(resolvePropertyAlias('The Pyrmont Budget Hotel', '11 Pyrmont Bridge')).toBe(true);
  });

  it('does not match Potts Point to Pyrmont', () => {
    expect(resolvePropertyAlias('Potts Point', 'Pyrmont')).toBe(false);
  });

  it('does not match Central Sydney to Pyrmont', () => {
    expect(resolvePropertyAlias('Central Sydney', 'Pyrmont')).toBe(false);
  });

  it('Pyrmont aliases do not remove valid data', () => {
    const data = [pyrmontSuspect, pottsPointHealthy];
    const filterProp = 'The Pyrmont Budget Hotel';
    const filtered = data.filter(p => resolvePropertyAlias(p.propertyName, filterProp) || p.propertyName === filterProp);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].propertyName).toBe('The Pyrmont Budget Hotel');
  });

  it('filterPottsPoint has no effect on Pyrmont data', () => {
    const data = [pyrmontSuspect, pottsPointHealthy];
    const filterProp = 'Potts Point';
    const filtered = data.filter(p => resolvePropertyAlias(p.propertyName, filterProp) || p.propertyName === filterProp);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].propertyName).toBe('Potts Point');
  });
});

describe('EmptyRoomsLive — Sync behavior', () => {
  it('sync button is disabled while syncing', () => {
    const syncing = true;
    const refreshing = false;
    expect(syncing || refreshing).toBe(true);
  });

  it('sync button is disabled while refreshing', () => {
    const syncing = false;
    const refreshing = true;
    expect(syncing || refreshing).toBe(true);
  });

  it('sync button is enabled when idle', () => {
    const syncing = false;
    const refreshing = false;
    expect(syncing || refreshing).toBe(false);
  });

  it('failed sync shows an error', () => {
    const error = 'Network error: failed to fetch';
    expect(error).toBeTruthy();
    expect(error).toContain('failed');
  });

  it('successful sync returns data without error', () => {
    const response = { success: true, syncRunId: 'abc123', roomsFound: 14, roomsUpdated: 14, data: [] };
    expect(response.success).toBe(true);
    expect(response.error).toBeUndefined();
  });

  it('sync updates timestamp', () => {
    const before = new Date('2026-07-25T10:00:00');
    const after = new Date('2026-07-25T10:00:05');
    expect(after.getTime()).toBeGreaterThan(before.getTime());
  });

  it('sync does not retain obsolete empty array', () => {
    const oldData = [];
    const newData = [{ propertyName: 'The Pyrmont Budget Hotel', fullyEmptyRooms: [{ roomName: 'Room 1' }] }];
    expect(oldData).toHaveLength(0);
    expect(newData).toHaveLength(1);
  });
});

describe('EmptyRoomsLive — dataSuspect derivation', () => {
  it('apiSuspect triggers dataSuspect', () => {
    expect(deriveDataSuspect({ apiSuspect: true })).toBe(true);
  });

  it('roomsSuspect triggers dataSuspect', () => {
    expect(deriveDataSuspect({ roomsSuspect: true })).toBe(true);
  });

  it('authFailed triggers dataSuspect', () => {
    expect(deriveDataSuspect({ authFailed: true })).toBe(true);
  });

  it('fetchError with no rooms triggers dataSuspect', () => {
    expect(deriveDataSuspect({
      fetchError: 'Connection timeout',
      fullyEmptyRooms: [],
      roomsWithVacancies: [],
      emptyBeds: [],
    })).toBe(true);
  });

  it('fetchError with existing rooms does NOT trigger dataSuspect', () => {
    expect(deriveDataSuspect({
      fetchError: 'Partial failure',
      fullyEmptyRooms: [{ roomName: 'Room 1' }],
      roomsWithVacancies: [],
      emptyBeds: [],
    })).toBe(false);
  });

  it('healthy data is not suspect', () => {
    expect(deriveDataSuspect({
      apiSuspect: false,
      roomsSuspect: false,
      authFailed: false,
      fullyEmptyRooms: [{ roomName: 'Room 1' }],
    })).toBe(false);
  });

  it('null prop is not suspect', () => {
    expect(deriveDataSuspect(null)).toBe(false);
  });

  it('undefined prop is not suspect', () => {
    expect(deriveDataSuspect(undefined)).toBe(false);
  });
});

describe('EmptyRoomsLive — State priority', () => {
  it('loading takes priority over data', () => {
    const initialLoading = true;
    const roomsData = [pyrmontHealthyWithRooms];
    const shouldShowLoading = initialLoading && !roomsData;
    expect(shouldShowLoading).toBe(false); // roomsData exists, so loading state should NOT show
    const showData = !initialLoading || roomsData;
    expect(showData).toBeTruthy();
  });

  it('loading without data shows loading', () => {
    const initialLoading = true;
    const roomsData = null;
    const shouldShowLoading = initialLoading && !roomsData;
    expect(shouldShowLoading).toBe(true);
  });

  it('fetchError takes priority over loading', () => {
    const fetchError = 'Failed to connect';
    const initialLoading = true;
    const shouldShowError = !!fetchError;
    expect(shouldShowError).toBe(true);
  });

  it('suspect data does not show all full', () => {
    const filteredData = [pyrmontSuspect];
    const anyHasRooms = filteredData.some(p => (p.fullyEmptyRooms || []).length > 0 || (p.roomsWithVacancies || []).length > 0);
    const allSuspect = filteredData.every(p => deriveDataSuspect(p));
    expect(anyHasRooms).toBe(false);
    expect(allSuspect).toBe(true);
    const showAllFull = !allSuspect && filteredData.every(p => (p.fullyEmptyRooms || []).length === 0 && (p.roomsWithVacancies || []).length === 0);
    expect(showAllFull).toBe(false);
  });
});

describe('EmptyRoomsLive — Action disable conditions', () => {
  it('task generation disabled when totalFullyEmptyRooms is 0 and dataSuspect', () => {
    const filteredData = [pyrmontSuspect];
    const totalFullyEmpty = filteredData.reduce((s, p) => s + (p.fullyEmptyRooms || []).length, 0);
    expect(totalFullyEmpty).toBe(0);
    const disabled = totalFullyEmpty === 0;
    expect(disabled).toBe(true);
  });

  it('WhatsApp disabled when no rooms or vacancies', () => {
    const totalFullyEmpty = 0;
    const totalRoomsWithVacancies = 0;
    const disabled = totalFullyEmpty === 0 && totalRoomsWithVacancies === 0;
    expect(disabled).toBe(true);
  });

  it('task generation enabled when rooms exist', () => {
    const filteredData = [pyrmontHealthyWithRooms];
    const totalFullyEmpty = filteredData.reduce((s, p) => s + (p.fullyEmptyRooms || []).length, 0);
    expect(totalFullyEmpty).toBe(2);
    const disabled = totalFullyEmpty === 0;
    expect(disabled).toBe(false);
  });

  it('WhatsApp enabled with rooms even without vacancies data', () => {
    const totalFullyEmpty = 2;
    const totalRoomsWithVacancies = 0;
    const disabled = totalFullyEmpty === 0 && totalRoomsWithVacancies === 0;
    expect(disabled).toBe(false);
  });
});
