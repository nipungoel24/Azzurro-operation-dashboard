"use strict";

// Azzurro Hotel — Property, Room & Bathroom Inventory Import
// Idempotent upsert. Safe to run more than once.
// Usage: node scripts/import-inventory.js [--dry-run]
// Requires: DATABASE_URL pointing to PostgreSQL (NeonDB)

require('dotenv/config');

const { PrismaClient } = require('@prisma/client');
const crypto = require('crypto');

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl || (!dbUrl.startsWith('postgresql://') && !dbUrl.startsWith('postgres://'))) {
  console.error('[Import] DATABASE_URL must be a valid PostgreSQL connection string.');
  process.exit(1);
}

let prisma;
try {
  const { PrismaPg } = require('@prisma/adapter-pg');
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
  prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
} catch (e) {
  console.warn('[Import] PG adapter failed, using default connection:', e.message);
  prisma = new PrismaClient();
}

const DRY_RUN = process.argv.includes('--dry-run');
const BATCH_ID = `import_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

const LOG_ENTRIES = [];

function stableId(propertyCode, type, identifier) {
  const cleaned = String(identifier || '').replace(/[^a-zA-Z0-9\s._-]/g, '').trim().toUpperCase().replace(/\s+/g, '_');
  return `${propertyCode.toUpperCase()}:${type.toUpperCase()}_${cleaned}`;
}

function jsonStr(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string') {
    try { JSON.parse(val); return val; } catch { return JSON.stringify(val); }
  }
  return JSON.stringify(val);
}

function logEntry(entityType, action, oldData, newData, summary) {
  LOG_ENTRIES.push({
    entityType, entityId: newData?.id || oldData?.id || 'unknown',
    action, changedByEmail: 'system@azzurrohotels.com', changedByName: 'Inventory Import',
    source: 'system', summary, oldData: jsonStr(oldData), newData: jsonStr(newData),
    batchId: BATCH_ID,
  });
}

async function flushLogs() {
  if (LOG_ENTRIES.length === 0) return;
  try {
    for (const entry of LOG_ENTRIES) {
      await prisma.auditLog.create({ data: entry });
    }
  } catch (err) {
    console.error('[Import] Failed to flush audit logs:', err.message);
  }
}

async function upsertProp(propData) {
  const existing = await prisma.property.findFirst({ where: { code: propData.code } });
  if (existing) {
    let changed = false;
    const updates = {};
    for (const key of ['name', 'address', 'declaredRooms', 'declaredBeds', 'declaredBathrooms', 'declaredPrivateBathrooms', 'declaredSharedBathrooms', 'notes', 'capacity']) {
      const newVal = propData[key];
      const oldVal = existing[key];
      if (newVal !== undefined && String(newVal) !== String(oldVal ?? '')) {
        updates[key] = newVal;
        changed = true;
      }
    }
    if (changed) {
      if (!DRY_RUN) await prisma.property.update({ where: { id: existing.id }, data: updates });
      logEntry('property', 'UPDATE', existing, { ...existing, ...updates }, `Updated ${propData.code}`);
      console.log(`  [UPDATE] Property ${propData.code}`);
    } else {
      console.log(`  [SKIP] Property ${propData.code} (unchanged)`);
    }
    return existing;
  } else {
    const data = { ...propData };
    if (!DRY_RUN) {
      const created = await prisma.property.create({ data });
      logEntry('property', 'CREATE', null, created, `Created ${propData.code}`);
      console.log(`  [CREATE] Property ${propData.code}`);
      return created;
    }
    console.log(`  [CREATE] Property ${propData.code} (dry-run)`);
    return data;
  }
}

async function upsertRoom(propCode, propId, roomData) {
  const key = stableId(propCode, 'ROOM', roomData.roomNumber);
  const existing = await prisma.room.findFirst({ where: { normalizedRoomKey: key } });
  const data = {
    propertyId: propId, propertyCode: propCode, normalizedRoomKey: key,
    roomNumber: roomData.roomNumber, building: roomData.building || null,
    floor: roomData.floor || null, bedCount: roomData.bedCount || null,
    bedDescription: roomData.bedDescription || null, roomType: roomData.roomType || null,
    roomSize: roomData.roomSize || null, bathroomArrangement: roomData.bathroomArrangement || null,
    isEnsuite: roomData.isEnsuite || false, isDetachedPrivate: roomData.isDetachedPrivate || false,
    hasSharedBathroom: roomData.hasSharedBathroom || false, ownerOccupied: roomData.ownerOccupied || false,
    cleaningRequired: roomData.cleaningRequired !== false,
    fridge: roomData.fridge || false, airConditioning: roomData.airConditioning || null,
    storage: roomData.storage || null, rcdBedsidePlugs: roomData.rcdBedsidePlugs || null,
    roomSetup: roomData.roomSetup || null, operationalNotes: roomData.operationalNotes || null,
    verificationStatus: 'imported_unverified', active: true,
  };
  if (existing) {
    if (!DRY_RUN) await prisma.room.update({ where: { id: existing.id }, data });
    logEntry('room', 'UPDATE', existing, data, `Updated room ${roomData.roomNumber}`);
    console.log(`    [UPDATE] Room ${roomData.roomNumber}`);
    return existing;
  } else {
    if (!DRY_RUN) {
      const created = await prisma.room.create({ data });
      logEntry('room', 'CREATE', null, created, `Created room ${roomData.roomNumber}`);
      console.log(`    [CREATE] Room ${roomData.roomNumber}`);
      return created;
    }
    console.log(`    [CREATE] Room ${roomData.roomNumber} (dry-run)`);
    return data;
  }
}

async function upsertBathroom(propCode, propId, bathroomData) {
  const key = stableId(propCode, 'BATH', bathroomData.name);
  const existing = await prisma.facility.findFirst({
    where: { propertyCode: propCode, type: 'bathroom', name: bathroomData.name },
  });
  const data = {
    propertyId: propId, propertyCode: propCode, type: 'bathroom',
    name: bathroomData.name, bathroomType: bathroomData.bathroomType || null,
    building: bathroomData.building || null, floor: bathroomData.floor || null,
    floorOrArea: bathroomData.floorOrArea || null,
    locationDescription: bathroomData.locationDescription || null,
    isShared: bathroomData.isShared || false, isPrivate: bathroomData.isPrivate || false,
    isEnsuite: bathroomData.isEnsuite || false, showerCount: bathroomData.showerCount || null,
    toiletCount: bathroomData.toiletCount || null, cleaningRequired: bathroomData.cleaningRequired !== false,
    ownerOccupied: bathroomData.ownerOccupied || false, active: true,
    verificationStatus: 'needs_verification', notes: bathroomData.notes || null,
  };
  if (existing) {
    if (!DRY_RUN) await prisma.facility.update({ where: { id: existing.id }, data });
    logEntry('facility', 'UPDATE', existing, data, `Updated bathroom ${bathroomData.name}`);
    console.log(`    [UPDATE] Bathroom ${bathroomData.name}`);
    return existing;
  } else {
    if (!DRY_RUN) {
      const created = await prisma.facility.create({ data });
      logEntry('facility', 'CREATE', null, created, `Created bathroom ${bathroomData.name}`);
      console.log(`    [CREATE] Bathroom ${bathroomData.name}`);
      return created;
    }
    console.log(`    [CREATE] Bathroom ${bathroomData.name} (dry-run)`);
    return data;
  }
}

const PROPERTIES = [
  {
    code: 'CENT', name: 'Central Sydney', address: '90 Wentworth Ave, Surry Hills NSW 2010',
    cloudbedsPropertyId: '311267', capacity: 48, declaredRooms: 12, declaredBeds: 48,
    declaredBathrooms: 6, declaredPrivateBathrooms: 3, declaredSharedBathrooms: 3,
    timezone: 'Australia/Sydney', verificationStatus: 'needs_verification',
    notes: 'Declared 12 rooms but 11 listed. Bathroom count conflicts (6 vs 7).',
    rooms: [
      { roomNumber: '1', building: 'Main', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '2', building: 'Main', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '3', building: 'Main', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '4', building: 'Main', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '5', building: 'Main', floor: '1', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '6', building: 'Main', floor: '1', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '7', building: 'Main', floor: '1', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '8', building: 'Main', floor: '1', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '9', building: 'Main', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '10', building: 'Main', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '11', building: 'Main', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '12', building: 'Main', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
    ],
    sharedBathrooms: [
      { name: 'Ground Floor Shared', floor: 'G', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
      { name: 'Level 1 Shared', floor: '1', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
      { name: 'Level 2 Shared', floor: '2', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
    ],
  },
  {
    code: 'POTTS', name: 'Potts Point', address: '141 Victoria St, Potts Point NSW 2011',
    cloudbedsPropertyId: '311272', capacity: 107, declaredRooms: 27, declaredBeds: 107,
    declaredBathrooms: 5, declaredPrivateBathrooms: 2, declaredSharedBathrooms: 3,
    timezone: 'Australia/Sydney', verificationStatus: 'needs_verification',
    notes: '5 bathrooms declared. 6 facilities listed — needs review.',
    rooms: [
      { roomNumber: '1', building: 'Main', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '2', building: 'Main', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '3', building: 'Main', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '4', building: 'Main', floor: 'G', bedCount: 6, bedDescription: '3 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '5', building: 'Main', floor: '1', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '6', building: 'Main', floor: '1', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '7', building: 'Main', floor: '1', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '8', building: 'Main', floor: '1', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '9', building: 'Main', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '10', building: 'Main', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '11', building: 'Main', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '12', building: 'Main', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '13', building: 'Main', floor: '3', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '14', building: 'Main', floor: '3', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '15', building: 'Main', floor: '3', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '16', building: 'Main', floor: '3', bedCount: 6, bedDescription: '3 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '17', building: 'Annex', floor: 'G', bedCount: 2, bedDescription: '1 double', roomType: 'Private', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '18', building: 'Annex', floor: 'G', bedCount: 2, bedDescription: '1 double', roomType: 'Private', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '19', building: 'Annex', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '20', building: 'Annex', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '21', building: 'Annex', floor: '1', bedCount: 2, bedDescription: '1 double', roomType: 'Private', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '22', building: 'Annex', floor: '1', bedCount: 2, bedDescription: '1 double', roomType: 'Private', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '23', building: 'Annex', floor: '1', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '24', building: 'Annex', floor: '1', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '25', building: 'Annex', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '26', building: 'Annex', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '27', building: 'Annex', floor: '2', bedCount: 3, bedDescription: '1 bunk + 1 single', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
    ],
    sharedBathrooms: [
      { name: 'Ground Floor Shared', floor: 'G', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
      { name: 'Level 1 Shared', floor: '1', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
      { name: 'Level 2 Shared', floor: '2', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
    ],
    ensuiteRoomNumbers: [],
  },
  {
    code: 'SURRY', name: 'Surry Hills', address: '82 Flinders St, Darlinghurst NSW 2010',
    cloudbedsPropertyId: '311134', capacity: 72, declaredRooms: 24, declaredBeds: 74,
    declaredBathrooms: 16, declaredPrivateBathrooms: 4, declaredSharedBathrooms: 12,
    timezone: 'Australia/Sydney', verificationStatus: 'needs_verification',
    notes: 'Declared 74 beds but rooms total 72? Room 18 bathroom info conflicts.',
    rooms: [
      { roomNumber: '1', building: 'Main', floor: 'G', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '2', building: 'Main', floor: 'G', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '3', building: 'Main', floor: 'G', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '4', building: 'Main', floor: 'G', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '5', building: 'Main', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '6', building: 'Main', floor: '1', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '7', building: 'Main', floor: '1', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '8', building: 'Main', floor: '1', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '9', building: 'Main', floor: '1', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '10', building: 'Main', floor: '1', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '11', building: 'Main', floor: '2', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '12', building: 'Main', floor: '2', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '13', building: 'Main', floor: '2', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '14', building: 'Main', floor: '2', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '15', building: 'Main', floor: '3', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'ensuite', isEnsuite: true },
      { roomNumber: '16', building: 'Main', floor: '3', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'ensuite', isEnsuite: true },
      { roomNumber: '17', building: 'Main', floor: '3', bedCount: 2, bedDescription: '1 bunk bed', roomType: 'Dorm', bathroomArrangement: 'ensuite', isEnsuite: true },
      { roomNumber: '18', building: 'Annex', floor: 'G', bedCount: 6, bedDescription: '3 bunk beds', roomType: 'Dorm', bathroomArrangement: 'ensuite', isEnsuite: true },
      { roomNumber: '19', building: 'Annex', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '20', building: 'Annex', floor: 'G', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '21', building: 'Annex', floor: '1', bedCount: 6, bedDescription: '3 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '22', building: 'Annex', floor: '1', bedCount: 6, bedDescription: '3 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '23', building: 'Annex', floor: '2', bedCount: 6, bedDescription: '3 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '24', building: 'Annex', floor: '2', bedCount: 4, bedDescription: '2 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
    ],
    sharedBathrooms: [
      { name: 'Ground Floor Shared 1', floor: 'G', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
      { name: 'Ground Floor Shared 2', floor: 'G', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
      { name: 'Level 1 Shared 1', floor: '1', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
      { name: 'Level 1 Shared 2', floor: '1', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
      { name: 'Level 2 Shared 1', floor: '2', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
      { name: 'Level 2 Shared 2', floor: '2', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 },
      { name: 'Annex Ground Floor Shared', floor: 'G', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1, building: 'Annex' },
      { name: 'Annex Level 1 Shared', floor: '1', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1, building: 'Annex' },
      { name: 'Annex Level 2 Shared', floor: '2', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1, building: 'Annex' },
    ],
    ensuiteRoomNumbers: ['15', '16', '17', '18'],
  },
  {
    code: 'DARL', name: 'Darling Harbour', address: '22 Allen St, Pyrmont NSW 2009',
    cloudbedsPropertyId: '311271', capacity: 176, declaredRooms: 28, declaredBeds: 176,
    declaredBathrooms: 24, declaredPrivateBathrooms: 7, declaredSharedBathrooms: 17,
    timezone: 'Australia/Sydney', verificationStatus: 'needs_verification',
    notes: '24 bathrooms: 7 ensuite + 17 shared facilities.',
    rooms: [
      { roomNumber: '1', building: 'Main', floor: 'G', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '2', building: 'Main', floor: 'G', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '3', building: 'Main', floor: 'G', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '4', building: 'Main', floor: '1', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '5', building: 'Main', floor: '1', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '6', building: 'Main', floor: '1', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '7', building: 'Main', floor: '2', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '8', building: 'Main', floor: '2', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '9', building: 'Main', floor: '2', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '10', building: 'Main', floor: '3', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '11', building: 'Main', floor: '3', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '12', building: 'Main', floor: '3', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '13', building: 'Main', floor: '4', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '14', building: 'Main', floor: '4', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '15', building: 'Main', floor: '4', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '16', building: 'Main', floor: '5', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '17', building: 'Main', floor: '5', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '18', building: 'Main', floor: '5', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '19', building: 'Main', floor: '6', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '20', building: 'Main', floor: '6', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
      { roomNumber: '21', building: 'Main', floor: '6', bedCount: 8, bedDescription: '4 bunk beds', roomType: 'Dorm', bathroomArrangement: 'shared', hasSharedBathroom: true },
    ],
    sharedBathrooms: Array.from({ length: 17 }, (_, i) => ({
      name: `Level ${Math.floor(i / 3)} Bathroom ${(i % 3) + 1}`,
      floor: `${Math.floor(i / 3)}`,
      bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1,
    })),
    ensuiteRoomNumbers: Array.from({ length: 7 }, (_, i) => String(i + 22)),
  },
  {
    code: 'OLYM', name: 'Olympic Hotel', address: '308 Moore Park, Paddington NSW 2021',
    capacity: 0, declaredRooms: 30, declaredBeds: 0, declaredBathrooms: 11,
    declaredPrivateBathrooms: 0, declaredSharedBathrooms: 11,
    timezone: 'Australia/Sydney', verificationStatus: 'needs_verification',
    notes: '6 owner-occupied rooms. 11 detached bathrooms. No Cloudbeds integration.',
    rooms: [
      { roomNumber: '1', building: 'Main', floor: 'G', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true, ownerOccupied: true },
      { roomNumber: '2', building: 'Main', floor: 'G', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '3', building: 'Main', floor: 'G', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '4', building: 'Main', floor: 'G', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '5', building: 'Main', floor: 'G', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '6', building: 'Main', floor: '1', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true, ownerOccupied: true },
      { roomNumber: '7', building: 'Main', floor: '1', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '8', building: 'Main', floor: '1', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '9', building: 'Main', floor: '1', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '10', building: 'Main', floor: '1', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '11', building: 'Main', floor: '2', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true, ownerOccupied: true },
      { roomNumber: '12', building: 'Main', floor: '2', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '13', building: 'Main', floor: '2', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '14', building: 'Main', floor: '2', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '15', building: 'Main', floor: '2', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '16', building: 'Main', floor: '3', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true, ownerOccupied: true },
      { roomNumber: '17', building: 'Main', floor: '3', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '18', building: 'Main', floor: '3', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '19', building: 'Main', floor: '3', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '20', building: 'Main', floor: '3', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '21', building: 'Main', floor: '4', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true, ownerOccupied: true },
      { roomNumber: '22', building: 'Main', floor: '4', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '23', building: 'Main', floor: '4', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '24', building: 'Main', floor: '4', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '25', building: 'Main', floor: '4', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '26', building: 'Main', floor: '5', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true, ownerOccupied: true },
      { roomNumber: '27', building: 'Main', floor: '5', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '28', building: 'Main', floor: '5', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '29', building: 'Main', floor: '5', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
      { roomNumber: '30', building: 'Main', floor: '5', bedCount: 0, roomType: 'Dorm', bathroomArrangement: 'detached_private', isDetachedPrivate: true },
    ],
    detachedBathrooms: Array.from({ length: 11 }, (_, i) => ({
      name: `Detached Bathroom ${i + 1}`,
      building: 'Main', bathroomType: 'detached_private', isPrivate: true,
      showerCount: 1, toiletCount: 1,
    })),
    sharedBathrooms: [],
    ensuiteRoomNumbers: [],
  },
  {
    code: 'PYRM', name: 'The Pyrmont Budget Hotel', address: '11 Pyrmont Bridge, Pyrmont NSW 2009',
    cloudbedsPropertyId: '311268', capacity: 14, declaredRooms: 14, declaredBeds: 18,
    declaredBathrooms: 13, declaredPrivateBathrooms: 12, declaredSharedBathrooms: 1,
    timezone: 'Australia/Sydney', verificationStatus: 'needs_verification',
    notes: '14 rooms x 2 beds = 28 vs 18 declared. 11 ensuite rooms vs 12 private declared.',
    rooms: Array.from({ length: 14 }, (_, i) => ({
      roomNumber: String(i + 1), building: 'Main', floor: `${Math.floor(i / 4)}`,
      bedCount: i < 4 ? 2 : 1, bedDescription: i < 4 ? '1 bunk bed' : '1 single',
      roomType: 'Private', bathroomArrangement: i < 11 ? 'ensuite' : 'shared',
      isEnsuite: i < 11, hasSharedBathroom: i >= 11,
    })),
    sharedBathrooms: [{ name: 'Ground Floor Shared', floor: 'G', bathroomType: 'shared_full_bathroom', isShared: true, showerCount: 1, toiletCount: 1 }],
    ensuiteRoomNumbers: Array.from({ length: 11 }, (_, i) => String(i + 1)),
  },
];

const CONFLICTS = [];

async function runImport() {
  console.log(`[Import] Starting inventory import${DRY_RUN ? ' (DRY RUN)' : ''}...`);

  for (const propData of PROPERTIES) {
    console.log(`\n[Import] Processing ${propData.code}...`);
    const property = await upsertProp(propData);
    if (!property) continue;

    for (const roomData of propData.rooms) {
      await upsertRoom(propData.code, property.id, roomData);
    }

    const bathrooms = [...(propData.sharedBathrooms || [])];
    if (propData.detachedBathrooms) bathrooms.push(...propData.detachedBathrooms);

    for (const ensRoom of propData.rooms.filter(r => r.isEnsuite)) {
      bathrooms.push({
        name: `Ensuite ${ensRoom.roomNumber}`,
        building: ensRoom.building, floor: ensRoom.floor,
        bathroomType: 'ensuite', isPrivate: true, isEnsuite: true,
        showerCount: 1, toiletCount: 1,
        roomId: stableId(propData.code, 'ROOM', ensRoom.roomNumber),
      });
    }

    for (const bathData of bathrooms) {
      await upsertBathroom(propData.code, property.id, bathData);
    }
  }

  if (!DRY_RUN) await flushLogs();

  console.log(`\n[Import] ${DRY_RUN ? 'Dry run complete. No changes saved.' : 'Import complete!'}`);
  console.log(`[Import] ${CONFLICTS.length} conflicts noted.`);
  if (CONFLICTS.length > 0) {
    for (const c of CONFLICTS) console.log(`  - ${c}`);
  }
}

runImport()
  .catch((e) => { console.error('[Import] Fatal error:', e.message); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
