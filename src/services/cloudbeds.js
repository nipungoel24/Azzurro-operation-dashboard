import { createAuditLog, SOURCES } from './audit';
import { prisma } from '@/lib/prisma';

const CB_BASE = 'https://api.cloudbeds.com/api/v1.3/';
const CACHE_TTL_MS = 5 * 60 * 1000;

const roomCache = {
  data: null,
  timestamp: 0,
};

export function getCachedEmptyRooms() {
  if (roomCache.data && (Date.now() - roomCache.timestamp) < CACHE_TTL_MS) {
    return { data: roomCache.data, cached: true, age: Date.now() - roomCache.timestamp };
  }
  return null;
}

export function invalidateRoomCache() {
  roomCache.data = null;
  roomCache.timestamp = 0;
}

const AZZURRO_CAPACITIES = {
  '311271': 176,
  '311267': 48,
  '311134': 72,
  '311272': 107,
  '311268': 14,
};

const CB_PROPERTIES = [
  { id: '311271', name: 'Darling Harbour', capacity: 176, propertyType: 'hostel' },
  { id: '311267', name: 'Central Sydney', capacity: 48, propertyType: 'hostel' },
  { id: '311134', name: 'Surry Hills', capacity: 72, propertyType: 'hostel' },
  { id: '311272', name: 'Potts Point', capacity: 107, propertyType: 'hostel' },
  { id: '311268', name: 'The Pyrmont Budget Hotel', capacity: 14, propertyType: 'hotel' },
];

const CB_ENV_KEY_MAP = {
  '311271': 'CB_KEY_DARLING',
  '311267': 'CB_KEY_CENTRAL',
  '311134': 'CB_KEY_SURRY',
  '311272': 'CB_KEY_POTTS',
  '311268': 'CB_KEY_PYRMONT',
};

const PROPERTY_SHORT_LABELS = {
  'Potts Point': 'PP',
  'Surry Hills': 'Flinders',
  'Darling Harbour': 'Allen',
  'Central Sydney': 'Central',
  'The Pyrmont Budget Hotel': 'Pyrmont',
  'Olympic Hotel': 'Olympic',
};

function getApiKey(propId) {
  return process.env[CB_ENV_KEY_MAP[propId]] || null;
}

const EXCLUDED_STATUSES = new Set(['no_show', 'canceled', 'cancelled']);
const ACTIVE_STATUSES = new Set(['confirmed', 'not_confirmed', 'checked_in']);
const EXPLICIT_PRIVATE_ROOM_TYPE_IDS = new Set([663240, 663243]);

function isExcludedBooking(res) {
  const s = (res.status || '').toLowerCase().replace(/[\s-]/g, '_');
  if (s.includes('cancel')) return true;
  return EXCLUDED_STATUSES.has(s);
}

export function isActiveBooking(res) {
  const s = (res.status || '').toLowerCase().replace(/[\s-]/g, '_');
  return ACTIVE_STATUSES.has(s);
}

async function cbFetch(path, params, apiKey, label) {
  const BACKOFF_MS = [0, 2000, 5000];
  const url = new URL(`${CB_BASE}${path}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    });
  }

  let lastErr;
  let lastStatus = 0;
  for (let attempt = 0; attempt < BACKOFF_MS.length; attempt++) {
    if (BACKOFF_MS[attempt] > 0) {
      await new Promise(r => setTimeout(r, BACKOFF_MS[attempt]));
    }
    try {
      const resp = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(45000),
      });
      lastStatus = resp.status;
      if (resp.ok) {
        const data = await resp.json();
        return data;
      }
      if (resp.status === 401 || resp.status === 403) {
        console.error(`[${label}] Auth failed (${resp.status})`);
        return null;
      }
      lastErr = new Error(`status=${resp.status}`);
    } catch (err) {
      lastErr = err;
      lastStatus = 0;
    }
    if (attempt < BACKOFF_MS.length - 1) {
      console.warn(`[${label}] attempt ${attempt + 1} failed (${lastErr?.message}) — retrying`);
    }
  }
  console.error(`[${label}] gave up after ${BACKOFF_MS.length} attempts, last status=${lastStatus}: ${lastErr?.message}`);
  return null;
}

async function cbFetchTonightReservations(propId, apiKey, todayStr) {
  const tomorrow = new Date(todayStr + 'T00:00:00');
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toLocaleDateString('en-CA');

  const farFuture = new Date(todayStr + 'T00:00:00');
  farFuture.setDate(farFuture.getDate() + 365);
  const farFutureStr = farFuture.toLocaleDateString('en-CA');

  const BACKOFF_MS = [0, 2000, 5000];
  const PAGE_SIZES = [100, 100, 50];
  const MAX_ATTEMPTS = BACKOFF_MS.length;

  let all = [], page = 1, fetchFailed = false, fetchErrorDetail = null;
  while (true) {
    let data, lastErr, lastStatus = 0;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      if (BACKOFF_MS[attempt] > 0) await new Promise(r => setTimeout(r, BACKOFF_MS[attempt]));
      try {
        const url = new URL(`${CB_BASE}getReservations`);
        url.searchParams.set('propertyID', propId);
        url.searchParams.set('checkInTo', todayStr);
        url.searchParams.set('checkOutFrom', tomorrowStr);
        url.searchParams.set('checkOutTo', farFutureStr);
        url.searchParams.set('pageSize', String(PAGE_SIZES[attempt]));
        url.searchParams.set('pageNumber', String(page));

        const resp = await fetch(url.toString(), {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(45000),
        });
        lastStatus = resp.status;
        const d = await resp.json();
        if (resp.ok && (d.success === true || d.success === undefined || Array.isArray(d.data))) {
          data = d;
          break;
        }
        if (resp.status === 401 || resp.status === 403) {
          fetchErrorDetail = `Auth failed (${resp.status})`;
          data = null;
          break;
        }
        lastErr = new Error(`bad response status=${resp.status} success=${d.success}`);
        data = null;
      } catch (err) {
        lastErr = err;
        lastStatus = 0;
        data = null;
      }
    }
    if (!data) {
      fetchFailed = true;
      if (!fetchErrorDetail) {
        fetchErrorDetail = lastStatus === 401 || lastStatus === 403
          ? `Auth failed (${lastStatus})`
          : lastErr ? `Request failed: ${lastErr.message}` : 'Empty response';
      }
      break;
    }
    const items = data.data || [];
    if (!items.length) break;
    all.push(...items);
    if (all.length >= (data.total || 0)) break;
    page++;
  }
  return { reservations: all, fetchFailed, fetchErrorDetail };
}

async function cbFetchAllUnassigned(propId, apiKey) {
  let allRooms = [], totalUnassigned = 0, page = 1, fetchFailed = false, errorDetail = null;
  const MAX_PAGES = 20;
  while (page <= MAX_PAGES) {
    const data = await cbFetch('getRoomsUnassigned', { propertyID: propId, pageNumber: page, pageSize: 100 }, apiKey, `Unassigned ${propId} page ${page}`);
    if (!data) { fetchFailed = true; errorDetail = 'API returned null/empty response'; break; }

    let dataList = [];
    if (Array.isArray(data.data)) {
      dataList = data.data;
    } else if (data.data && typeof data.data === 'object' && Array.isArray(data.data.rooms)) {
      dataList = [{ rooms: data.data.rooms, roomTypeName: data.data.roomTypeName, roomTypeID: data.data.roomTypeID }];
    } else if (data.data && typeof data.data === 'object' && data.data.roomName) {
      dataList = [{ rooms: [data.data] }];
    }

    const total = typeof data.total === 'number' ? data.total : (typeof data.count === 'number' ? data.count : allRooms.length);

    if (page === 1) totalUnassigned = total;

    if (!dataList.length) {
      if (total > 0 && page === 1) {
        errorDetail = `API total=${total} but page 1 returned no items`;
        fetchFailed = true;
      }
      break;
    }

    const newRooms = dataList.flatMap(item => {
      const rooms = Array.isArray(item.rooms) ? item.rooms : (item.roomName ? [item] : []);
      return rooms.map(r => ({
        ...r,
        roomTypeName: item.roomTypeName || r.roomTypeName || 'Unknown',
        roomTypeID: item.roomTypeID || r.roomTypeID || null,
      }));
    });

    if (!newRooms.length) break;
    allRooms.push(...newRooms);

    if (total > 0 && allRooms.length >= total) break;
    page++;
  }
  if (page > MAX_PAGES) {
    errorDetail = `Exceeded max pages (${MAX_PAGES})`;
  }
  return { allRooms, totalUnassigned, fetchFailed, errorDetail };
}

async function cbFetchAllRooms(propId, apiKey) {
  let allRooms = [], page = 1, fetchFailed = false;
  const MAX_PAGES = 10;
  while (page <= MAX_PAGES) {
    const data = await cbFetch('getRooms', { propertyID: propId, pageNumber: page, pageSize: 100 }, apiKey, `Rooms ${propId} page ${page}`);
    if (!data) { fetchFailed = true; break; }

    const dataList = Array.isArray(data.data) ? data.data : [];
    if (!dataList.length) break;

    allRooms.push(...dataList.map(r => ({
      ...r,
      roomTypeName: r.roomTypeName || 'Unknown',
      roomTypeID: r.roomTypeID || null,
      roomBlocked: r.roomBlocked || false,
    })));

    if (dataList.length < 100) break;
    page++;
  }
  return { allRooms, fetchFailed };
}

async function cbFetchRoomTypeCapacityMap(propId, apiKey) {
  const { allRooms, fetchFailed } = await cbFetchAllRooms(propId, apiKey);
  const capacityMap = new Map();
  const roomIdToType = new Map();

  if (fetchFailed || allRooms.length === 0) {
    return { capacityMap, roomIdToType, fetchFailed };
  }

  for (const room of allRooms) {
    const rtId = room.roomTypeID;
    const rtKey = rtId != null ? String(rtId) : null;
    if (rtKey && !capacityMap.has(rtKey)) {
      const capacity = room.totalBeds != null ? Number(room.totalBeds) : null;
      if (capacity != null && capacity > 0) {
        capacityMap.set(rtKey, { capacity, roomTypeName: room.roomTypeName || 'Unknown' });
      }
    }
    if (room.roomID) {
      roomIdToType.set(String(room.roomID), {
        roomTypeID: room.roomTypeID,
        roomTypeName: room.roomTypeName || 'Unknown',
        capacity: room.totalBeds != null ? Number(room.totalBeds) : null,
      });
    }
  }

  return { capacityMap, roomIdToType, fetchFailed };
}

async function cbFetchReservationsSimple(propId, apiKey, checkInFrom, checkInTo) {
  let all = [], page = 1;
  while (true) {
    const data = await cbFetch('getReservations', { propertyID: propId, checkInFrom, checkInTo, pageSize: 100, pageNumber: page }, apiKey, `ReservationsSimple ${propId} page ${page}`);
    if (!data || !data.success) break;
    const items = data.data || [];
    if (!items.length) break;
    all.push(...items);
    if (all.length >= (data.total || 0)) break;
    page++;
  }
  return all;
}

async function cbFetchDetailedReservations(propId, apiKey, resultsFrom, resultsTo) {
  let all = [], page = 1;
  while (true) {
    const data = await cbFetch('getReservationsWithRateDetails', { propertyID: propId, resultsFrom, resultsTo, pageSize: 100, pageNumber: page }, apiKey, `DetailedReservations ${propId} page ${page}`);
    if (!data) break;
    const items = data?.data || [];
    if (!items.length) break;
    all.push(...items);
    if (items.length < 100) break;
    page++;
  }
  return all;
}

async function cbFetchProperty(prop, dateStr) {
  const apiKey = getApiKey(prop.id);
  if (!apiKey) {
    return {
      ...prop,
      dashboard: {},
      dashboardRaw: null,
      allRooms: [],
      totalUnassigned: 0,
      roomsFetchFailed: true,
      roomsErrorDetail: `No API key configured for property ${prop.name} (${prop.id}). Set ${CB_ENV_KEY_MAP[prop.id] || 'API key'} in environment.`,
      reservations: [],
      simpleReservations: [],
      tonightReservations: [],
      tonightFetchFailed: true,
      authFailed: true,
      roomTypeCapacityMap: new Map(),
      roomIdToType: new Map(),
    };
  }

  const todayStr = dateStr;
  const futureDate = new Date(todayStr + 'T00:00:00');
  futureDate.setDate(futureDate.getDate() + 60);
  const futureDateStr = futureDate.toLocaleDateString('en-CA');
  const ext30 = new Date(todayStr + 'T00:00:00');
  ext30.setDate(ext30.getDate() - 30);
  const ext30Str = ext30.toLocaleDateString('en-CA');

  try {
    const [dashData, roomsData, resResp, simpleRes, tonightRes, roomTypeData] = await Promise.all([
      cbFetch('getDashboard', { propertyID: prop.id, date: todayStr }, apiKey, `Dashboard ${prop.id}`),
      cbFetchAllUnassigned(prop.id, apiKey),
      cbFetchDetailedReservations(prop.id, apiKey, `${todayStr} 00:00:00`, `${todayStr} 23:59:59`),
      cbFetchReservationsSimple(prop.id, apiKey, ext30Str, futureDateStr),
      cbFetchTonightReservations(prop.id, apiKey, todayStr),
      cbFetchRoomTypeCapacityMap(prop.id, apiKey),
    ]);

    let allRoomsData = roomsData;
    if (prop.propertyType === 'hotel' && (roomsData.fetchFailed || allRoomsData.allRooms.length === 0)) {
      const hotelRooms = await cbFetchAllRooms(prop.id, apiKey);
      if (hotelRooms.allRooms.length > 0) {
        allRoomsData = {
          allRooms: hotelRooms.allRooms,
          totalUnassigned: hotelRooms.allRooms.length,
          fetchFailed: hotelRooms.fetchFailed,
          errorDetail: null,
        };
      }
    }

    const allRequestsNull = !dashData && allRoomsData.allRooms.length === 0 && resResp.length === 0 && simpleRes.length === 0 && tonightRes.reservations.length === 0;
    const authFailed = allRequestsNull && allRoomsData.fetchFailed;

    return {
      ...prop,
      dashboard: dashData?.data || {},
      dashboardRaw: dashData || null,
      allRooms: allRoomsData.allRooms,
      totalUnassigned: allRoomsData.totalUnassigned,
      roomsFetchFailed: allRoomsData.fetchFailed,
      roomsErrorDetail: allRoomsData.errorDetail || (allRequestsNull ? `All API endpoints returned empty — check API key for property ${prop.name}` : null),
      reservations: resResp || [],
      simpleReservations: simpleRes,
      tonightReservations: tonightRes.reservations,
      tonightFetchFailed: tonightRes.fetchFailed,
      tonightFetchErrorDetail: tonightRes.fetchErrorDetail || null,
      authFailed: authFailed,
      roomTypeCapacityMap: roomTypeData.capacityMap,
      roomIdToType: roomTypeData.roomIdToType,
      roomTypeFetchFailed: roomTypeData.fetchFailed,
    };
  } catch (err) {
    console.error(`[Cloudbeds] Fetch failed for ${prop.name}:`, err.message);
    return {
      ...prop,
      dashboard: {},
      dashboardRaw: null,
      allRooms: [],
      totalUnassigned: 0,
      roomsFetchFailed: true,
      roomsErrorDetail: `Unexpected error: ${err.message}`,
      reservations: [],
      simpleReservations: [],
      tonightReservations: [],
      tonightFetchFailed: true,
      authFailed: false,
      fetchError: err.message,
      roomTypeCapacityMap: new Map(),
      roomIdToType: new Map(),
    };
  }
}

function parseBedName(roomName, propertyType) {
  if (!roomName) return { baseName: roomName, bedSuffix: null, isBed: false };
  const name = String(roomName).trim();

  if (propertyType === 'hotel') {
    return { baseName: name, bedSuffix: null, isBed: false };
  }

  const m = name.match(/^(.*?)\.(\d+)$/);
  if (m && m[2].length <= 2) {
    return { baseName: m[1].trim(), bedSuffix: m[2], isBed: true, original: name };
  }

  return { baseName: name, bedSuffix: null, isBed: false, original: name };
}

function normalizeRoomId(room) {
  if (!room) return null;
  return String(room.roomID || room.roomId || room.id || room.roomName || '').toLowerCase();
}

function normalizeRoomName(room) {
  if (!room) return '';
  return String(room.roomName || room.roomNumber || '').trim().toLowerCase();
}

function buildReservationRoomMatchMap(tonightReservations) {
  const occupiedRoomNames = new Set();
  const occupiedRoomIds = new Set();

  for (const res of (tonightReservations || [])) {
    if (!isActiveBooking(res)) continue;
    for (const r of (res.rooms || [])) {
      const name = normalizeRoomName(r);
      const id = normalizeRoomId(r);
      if (name) occupiedRoomNames.add(name);
      if (id && id !== 'undefined' && id !== 'null') occupiedRoomIds.add(id);
    }
  }
  return { occupiedRoomNames, occupiedRoomIds };
}

function isBedOccupied(bedItem, occupiedNames, occupiedIds) {
  const bedName = normalizeRoomName(bedItem);
  const bedId = normalizeRoomId(bedItem);

  if (bedId && occupiedIds.has(bedId)) return true;
  if (bedName && occupiedNames.has(bedName)) return true;

  const parsed = parseBedName(bedItem.roomName, null);
  if (parsed.baseName && occupiedNames.has(parsed.baseName.toLowerCase())) return true;

  return false;
}

function getRoomTypeCapacity(roomTypeID, roomTypeCapacityMap) {
  if (roomTypeID != null) {
    const key = String(roomTypeID);
    if (roomTypeCapacityMap.has(key)) {
      return roomTypeCapacityMap.get(key).capacity;
    }
  }
  return null;
}

function getRoomTypeName(roomTypeID, roomTypeCapacityMap) {
  if (roomTypeID != null) {
    const key = String(roomTypeID);
    if (roomTypeCapacityMap.has(key)) {
      return roomTypeCapacityMap.get(key).roomTypeName;
    }
  }
  return null;
}

async function buildLocalRoomCapacityMap() {
  try {
    const [allProperties, allRooms] = await Promise.all([
      prisma.property.findMany({ where: { active: true }, select: { id: true, cloudbedsPropertyId: true } }),
      prisma.room.findMany({ where: { active: true, bedCount: { not: null } }, select: { propertyId: true, cloudbedsRoomId: true, roomNumber: true, bedCount: true } }),
    ]);

    const propertyIdToCloudbedsId = new Map();
    for (const prop of allProperties) {
      if (prop.cloudbedsPropertyId) {
        propertyIdToCloudbedsId.set(prop.id, prop.cloudbedsPropertyId);
      }
    }

    const byCloudbedsRoomId = new Map();
    const byPropAndRoomName = new Map();

    for (const room of allRooms) {
      const cbPropId = propertyIdToCloudbedsId.get(room.propertyId);
      if (room.cloudbedsRoomId) {
        byCloudbedsRoomId.set(String(room.cloudbedsRoomId).toLowerCase(), room.bedCount);
      }
      if (room.roomNumber && cbPropId) {
        byPropAndRoomName.set(`${cbPropId}::${room.roomNumber.toLowerCase()}`, room.bedCount);
      }
    }

    return { byCloudbedsRoomId, byPropAndRoomName };
  } catch (err) {
    console.warn('[Cloudbeds] Local room inventory lookup failed:', err.message);
    return { byCloudbedsRoomId: new Map(), byPropAndRoomName: new Map() };
  }
}

function parseCapacityFromRoomTypeName(roomTypeName) {
  if (!roomTypeName) return null;
  const name = String(roomTypeName).trim();

  const bedMatch = name.match(/(\d+)\s*-?\s*bed/i);
  if (bedMatch) {
    const cap = parseInt(bedMatch[1], 10);
    if (cap > 0) return cap;
  }

  const personMatch = name.match(/(\d+)\s*-?\s*person/i);
  if (personMatch) {
    const cap = parseInt(personMatch[1], 10);
    if (cap > 0) return cap;
  }

  const shareMatch = name.match(/(\d+)\s*-?\s*share/i);
  if (shareMatch) {
    const cap = parseInt(shareMatch[1], 10);
    if (cap > 0) return cap;
  }

  if (/\b(private|single|twin|double|queen|king|studio|suite)\b/i.test(name)) {
    return 1;
  }

  return null;
}

function getLocalRoomCapacity(room, localRoomMap, cloudbedsPropId) {
  if (!localRoomMap || !room) return null;

  for (const bed of room.allBeds || []) {
    if (bed.bedId) {
      const key = String(bed.bedId).toLowerCase();
      if (localRoomMap.byCloudbedsRoomId && localRoomMap.byCloudbedsRoomId.has(key)) {
        return localRoomMap.byCloudbedsRoomId.get(key);
      }
    }
  }

  const key = `${cloudbedsPropId}::${(room.roomName || '').toLowerCase()}`;
  if (localRoomMap.byPropAndRoomName && localRoomMap.byPropAndRoomName.has(key)) {
    return localRoomMap.byPropAndRoomName.get(key);
  }

  return null;
}

async function cbProcessProperty(p, dateStr, localRoomMap = null) {
  const isHotelMode = p.propertyType === 'hotel';
  const warnings = [];
  const roomTypeCapacityMap = p.roomTypeCapacityMap || new Map();

  const allBeds = [];
  let testRoomsCount = 0, privateRoomsCount = 0, blockedBeds = 0;

  for (const r of (p.allRooms || [])) {
    const rName = String(r.roomName || '');
    const rtName = r.roomTypeName || 'Other';
    const rtId = Number(r.roomTypeID);
    const isBlocked = r.roomBlocked === true;

    if (!isBlocked && (rName.toUpperCase().includes('TEST') || rtName.toUpperCase().includes('TEST'))) {
      testRoomsCount++;
      continue;
    }

    const isExplicitPrivate = EXPLICIT_PRIVATE_ROOM_TYPE_IDS.has(rtId);
    if (!isHotelMode && !isBlocked && (isExplicitPrivate || (rtName.toUpperCase().includes('PRIVATE') && !rtName.toUpperCase().includes('DOUBLE')))) {
      privateRoomsCount++;
      continue;
    }

    if (isBlocked) {
      blockedBeds++;
      continue;
    }

    const parsed = parseBedName(rName, p.propertyType);

    allBeds.push({
      bedId: r.roomID || null,
      bedName: rName,
      externalRoomId: r.roomID ? String(r.roomID) : null,
      roomTypeName: rtName,
      roomTypeID: rtId || null,
      baseName: parsed.baseName,
      bedSuffix: parsed.bedSuffix,
      isBed: parsed.isBed,
      isBlocked: false,
      raw: r,
    });
  }

  const { occupiedRoomNames, occupiedRoomIds } = buildReservationRoomMatchMap(p.tonightReservations);

  for (const bed of allBeds) {
    bed.occupied = isBedOccupied(
      { roomName: bed.bedName, roomID: bed.bedId },
      occupiedRoomNames,
      occupiedRoomIds
    );
    if (!bed.occupied && bed.baseName !== bed.bedName) {
      const baseOccupied = occupiedRoomNames.has(bed.baseName.toLowerCase());
      if (baseOccupied) bed.occupied = true;
    }
  }

  const roomMap = new Map();

  for (const bed of allBeds) {
    const key = `${bed.baseName}::${bed.roomTypeName}`;
    if (!roomMap.has(key)) {
      roomMap.set(key, {
        roomName: bed.baseName,
        roomTypeName: bed.roomTypeName,
        roomTypeID: bed.roomTypeID,
        totalBeds: 0,
        roomCapacity: null,
        emptyBedCount: 0,
        occupiedBedCount: 0,
        emptyBeds: [],
        occupiedBeds: [],
        allBeds: [],
        isHotelRoom: isHotelMode,
      });
    }
    const room = roomMap.get(key);
    room.totalBeds++;
    room.allBeds.push(bed);
    if (bed.occupied) {
      room.occupiedBedCount++;
      room.occupiedBeds.push({
        bedId: bed.bedId,
        bedName: bed.bedName,
        externalRoomId: bed.externalRoomId,
      });
    } else {
      room.emptyBedCount++;
      room.emptyBeds.push({
        bedId: bed.bedId,
        bedName: bed.bedName,
        externalRoomId: bed.externalRoomId,
      });
    }
  }

  for (const [, room] of roomMap) {
    const rtCapacity = getRoomTypeCapacity(room.roomTypeID, roomTypeCapacityMap);
    if (rtCapacity != null && rtCapacity > 0) {
      room.roomCapacity = rtCapacity;
      room.capacitySource = 'physical_room';
    } else if (room.isHotelRoom) {
      room.roomCapacity = 1;
      room.capacitySource = 'physical_room';
    } else {
      const localCapacity = getLocalRoomCapacity(room, localRoomMap, p.id);
      if (localCapacity != null && localCapacity > 0) {
        room.roomCapacity = localCapacity;
        room.capacitySource = 'trusted_inventory';
      } else {
        const parsedCapacity = parseCapacityFromRoomTypeName(room.roomTypeName);
        if (parsedCapacity != null) {
          room.roomCapacity = parsedCapacity;
          room.capacitySource = 'room_type_label';
        } else {
          room.capacitySource = 'unknown';
        }
      }
    }

    room.suspect = room.roomCapacity != null && room.roomCapacity > 0 && room.emptyBedCount > room.roomCapacity;
  }

  const fullyEmptyRooms = [];
  const roomsWithVacancies = [];

  for (const [, room] of roomMap) {
    room.roomId = room.allBeds[0]?.bedId || null;

    const hasCapacity = room.roomCapacity != null && room.roomCapacity > 0;

    if (hasCapacity) {
      if (room.emptyBedCount >= room.roomCapacity) {
        fullyEmptyRooms.push(room);
      } else if (room.emptyBedCount > 0) {
        roomsWithVacancies.push(room);
      }
    } else {
      room.suspect = true;
      if (room.emptyBedCount > 0) {
        roomsWithVacancies.push(room);
      }
    }
  }

  const flatEmptyBeds = [];
  for (const room of fullyEmptyRooms) {
    for (const bed of room.emptyBeds) {
      flatEmptyBeds.push({
        ...bed,
        roomName: room.roomName,
        roomTypeName: room.roomTypeName,
      });
    }
  }
  for (const room of roomsWithVacancies) {
    for (const bed of room.emptyBeds) {
      flatEmptyBeds.push({
        ...bed,
        roomName: room.roomName,
        roomTypeName: room.roomTypeName,
      });
    }
  }

  if (p.roomsFetchFailed && allBeds.length === 0) {
    warnings.push('Room-fetch failed; empty-room data may be incomplete');
  }
  if (p.tonightFetchFailed) {
    const detail = p.tonightFetchErrorDetail || 'Tonight reservations fetch failed; occupancy data may be incomplete';
    warnings.push(detail);
  }
  if (allBeds.length === 0 && !isHotelMode && p.totalUnassigned > 0) {
    warnings.push(`API reported ${p.totalUnassigned} unassigned beds but no bed-level data was returned`);
  }

  const tonightActive = (p.tonightReservations || []).filter(r => isActiveBooking(r));
  const occupiedFromTonight = tonightActive.reduce((sum, r) => sum + ((r.rooms || []).length || 1), 0);

  const dashOccupied = p.dashboard?.occupiedBeds != null ? Number(p.dashboard.occupiedBeds) : null;
  const dashTotal = p.dashboard?.capacity != null ? Number(p.dashboard.capacity) : null;
  const effectiveOccupied = occupiedFromTonight > 0 ? occupiedFromTonight : (dashOccupied || 0);
  const effectiveCapacity = p.capacity > 0 ? p.capacity : (dashTotal || p.capacity);

  const apiSuspect = p.tonightFetchFailed === true ||
    (effectiveOccupied === 0 && (p.totalUnassigned ?? 0) > 0 && effectiveCapacity > 0);
  const roomsSuspect = p.roomsFetchFailed === true;

  const hasRoomInventory = allBeds.length > 0;
  const hasRoomTypeData = roomTypeCapacityMap.size > 0;
  const reservationMappingFailures = allBeds.length > 0 &&
    tonightActive.length > 0 &&
    occupiedFromTonight > 0 &&
    allBeds.every(b => !b.occupied);

  const dataSuspect = p.authFailed === true ||
    p.tonightFetchFailed === true ||
    p.roomsFetchFailed === true ||
    (!hasRoomInventory && effectiveCapacity > 0) ||
    reservationMappingFailures ||
    (roomTypeCapacityMap.size === 0 && allBeds.length > 0 && !isHotelMode);

  const bedsLeft = p.tonightFetchFailed ? null : Math.max(0, effectiveCapacity - effectiveOccupied);
  const occupancy = (!p.tonightFetchFailed && effectiveCapacity > 0)
    ? (effectiveOccupied / effectiveCapacity) * 100
    : null;

  const availableBeds = allBeds.filter(b => !b.occupied).length;
  const occupiedBedsFromMatching = allBeds.filter(b => b.occupied).length;

  const summary = {
    capacity: effectiveCapacity,
    dashboardOccupied: dashOccupied,
    dashboardAvailable: dashTotal != null && dashOccupied != null ? (dashTotal - dashOccupied) : null,
  };

  const legacyEmptyRooms = fullyEmptyRooms.map(r => ({
    roomName: r.roomName,
    roomTypeName: r.roomTypeName,
  }));
  for (const r of roomsWithVacancies) {
    const capacityStr = r.roomCapacity != null ? ` (${r.emptyBedCount} of ${r.roomCapacity} available)` : ` (${r.emptyBedCount} bed(s) available)`;
    legacyEmptyRooms.push({
      roomName: `${r.roomName}${capacityStr}`,
      roomTypeName: r.roomTypeName,
      _partialVacancy: true,
    });
  }

  const availableRoomTypes = {};
  for (const [, room] of roomMap) {
    const type = room.roomTypeName || 'Other';
    availableRoomTypes[type] = (availableRoomTypes[type] || 0) + 1;
  }

  let roomSummary = null;
  if (isHotelMode && allBeds.length > 0) {
    const dash = p.dashboard;
    const parts = [];
    if (dash.occupiedRooms != null) parts.push(`${dash.occupiedRooms} occupied`);
    if (dash.availableRooms != null) parts.push(`${dash.availableRooms} available`);
    if (dash.totalRooms != null) parts.push(`${dash.totalRooms} total rooms`);
    if (dash.occupiedBeds != null) parts.push(`${dash.occupiedBeds} occupied beds`);
    if (dash.availableBeds != null) parts.push(`${dash.availableBeds} beds available`);
    if (parts.length > 0) roomSummary = `Hotel occupancy summary | ${parts.join(' | ')}`;
  } else if (allBeds.length === 0 && isHotelMode && p.dashboard) {
    const dash = p.dashboard;
    const summaryLines = [];
    if (dash.occupiedRooms != null) summaryLines.push(`${dash.occupiedRooms} occupied`);
    if (dash.availableRooms != null) summaryLines.push(`${dash.availableRooms} available`);
    if (dash.totalRooms != null) summaryLines.push(`${dash.totalRooms} total rooms`);
    if (dash.occupiedBeds != null) summaryLines.push(`${dash.occupiedBeds} occupied beds`);
    if (dash.availableBeds != null) summaryLines.push(`${dash.availableBeds} beds available`);
    if (summaryLines.length > 0) roomSummary = `Hotel occupancy summary | ${summaryLines.join(' | ')}`;
  }

  const normalizeRoom = (r) => ({
    roomId: r.roomId,
    roomName: r.roomName,
    roomTypeName: r.roomTypeName,
    roomTypeID: r.roomTypeID,
    roomCapacity: r.roomCapacity,
    capacitySource: r.capacitySource || 'unknown',
    totalBeds: r.roomCapacity != null ? r.roomCapacity : r.totalBeds,
    emptyBedCount: r.emptyBedCount,
    occupiedBedCount: r.occupiedBedCount,
    emptyBeds: r.emptyBeds,
    suspect: r.suspect || false,
    notes: r.suspect
      ? `Bed availability may exceed verified room capacity (${r.emptyBedCount} empty vs ${r.roomCapacity} capacity)`
      : (r.roomCapacity != null && r.emptyBedCount > r.roomCapacity ? 'Bed availability details incomplete' : null),
  });

  return {
    id: p.id,
    name: p.name,
    capacity: effectiveCapacity,
    propertyType: p.propertyType || 'hostel',
    occupancy,
    bedsLeft,
    bedsVacant: p.roomsFetchFailed ? null : (p.totalUnassigned - blockedBeds - testRoomsCount - privateRoomsCount),
    apiSuspect,
    roomsSuspect,
    dataSuspect,
    authFailed: p.authFailed || false,
    fetchError: p.fetchError || p.roomsErrorDetail || null,

    summary,

    emptyRooms: legacyEmptyRooms,

    fullyEmptyRooms: fullyEmptyRooms.map(normalizeRoom),
    roomsWithVacancies: roomsWithVacancies.map(normalizeRoom),
    emptyBeds: flatEmptyBeds,
    allBedsCount: allBeds.length,
    occupiedBedsFromMatching,
    availableBedsFromMatching: availableBeds,

    warnings,
    blockedBedsCount: blockedBeds,
    testRoomsCount,
    privateRoomsCount,
    availableRoomTypes,
    availableRoomDetails: availableRoomTypes,
    dashboardRaw: p.dashboardRaw || null,
    roomSummary,
    roomTypeCapacityMapSize: roomTypeCapacityMap.size,
  };
}

export async function fetchOccupancyData(dateStr) {
  const results = [];
  const localRoomMap = await buildLocalRoomCapacityMap();
  for (const prop of CB_PROPERTIES) {
    await new Promise(r => setTimeout(r, 400));
    try {
      const fetched = await Promise.race([
        cbFetchProperty(prop, dateStr),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 60000)),
      ]);
      const processed = await cbProcessProperty(fetched, dateStr, localRoomMap);
      results.push(processed);
    } catch (err) {
      console.error(`[Cloudbeds] Error processing ${prop.name}:`, err.message);
      results.push({
        id: prop.id, name: prop.name, capacity: prop.capacity,
        propertyType: prop.propertyType || 'hostel',
        occupancy: null, bedsLeft: null, bedsVacant: null,
        apiSuspect: true, roomsSuspect: true, dataSuspect: true, authFailed: false,
        fetchError: `Request timeout or error: ${err.message}`,
        emptyRooms: [], fullyEmptyRooms: [], roomsWithVacancies: [], emptyBeds: [],
        allBedsCount: 0, occupiedBedsFromMatching: 0, availableBedsFromMatching: 0,
        blockedBedsCount: 0, testRoomsCount: 0, privateRoomsCount: 0,
        availableRoomTypes: {}, availableRoomDetails: {},
        warnings: [err.message],
        dashboardRaw: null, roomSummary: null, summary: null,
        roomTypeCapacityMapSize: 0,
      });
    }
  }
  return results;
}

export async function fetchEmptyRooms(dateStr, forceRefresh = false) {
  if (!forceRefresh) {
    const cached = getCachedEmptyRooms();
    if (cached) return cached.data;
  }

  const occupancyData = await fetchOccupancyData(dateStr);
  const result = occupancyData.map(p => ({
    propertyId: p.id,
    propertyName: p.name,
    capacity: p.capacity,
    propertyType: p.propertyType || 'hostel',
    occupiedBeds: p.bedsLeft != null ? (p.capacity - p.bedsLeft) : 0,
    bedsLeft: p.bedsLeft,
    occupancy: p.occupancy,
    apiSuspect: p.apiSuspect,
    roomsSuspect: p.roomsSuspect,
    dataSuspect: p.dataSuspect,
    authFailed: p.authFailed,
    fetchError: p.fetchError || null,

    emptyRooms: p.emptyRooms.map(r => ({
      roomName: r.roomName,
      roomTypeName: r.roomTypeName,
      _partialVacancy: r._partialVacancy || false,
    })),

    fullyEmptyRooms: p.fullyEmptyRooms,
    roomsWithVacancies: p.roomsWithVacancies,
    emptyBeds: p.emptyBeds,
    allBedsCount: p.allBedsCount,
    availableBedsFromMatching: p.availableBedsFromMatching,

    bedSummary: {
      totalBeds: p.allBedsCount,
      emptyBeds: p.emptyBeds.length,
      occupiedBeds: p.occupiedBedsFromMatching || 0,
      fullyEmptyRoomsCount: p.fullyEmptyRooms.length,
      roomsWithVacanciesCount: p.roomsWithVacancies.length,
    },

    summary: p.summary || null,

    sourceDetails: {
      roomsEndpoint: 'getRoomsUnassigned (fallback getRooms)',
      reservationsEndpoint: 'getReservations (tonight)',
      fetchedAt: new Date().toISOString(),
    },

    availableRoomTypes: p.availableRoomTypes,
    dashboardRaw: p.dashboardRaw || null,
    roomSummary: p.roomSummary || null,
    warnings: p.warnings || [],
  }));

  roomCache.data = result;
  roomCache.timestamp = Date.now();
  return result;
}

export { CB_PROPERTIES, CB_ENV_KEY_MAP, getApiKey, PROPERTY_SHORT_LABELS, parseBedName };
