export const dynamic = 'force-dynamic';

import { createRequire } from 'module';
import { PrismaClient } from '@prisma/client';

const _require = createRequire(import.meta.url);
const globalForPrisma = global;

function createClient() {
  const dbUrl = process.env.DATABASE_URL;

  if (!dbUrl) {
    throw new Error('DATABASE_URL is required and must point to NeonDB PostgreSQL.');
  }

  if (!dbUrl.startsWith('postgresql://') && !dbUrl.startsWith('postgres://')) {
    throw new Error('DATABASE_URL must be a PostgreSQL connection string.');
  }

  try {
    const pg = _require('pg');
    const { PrismaPg } = _require('@prisma/adapter-pg');
    const pool = new pg.Pool({
      connectionString: dbUrl,
      ssl: { rejectUnauthorized: false },
      max: 5,
    });
    return new PrismaClient({ adapter: new PrismaPg(pool) });
  } catch (e) {
    console.error('[Prisma] PG adapter failed, falling back to default connection:', e.message);
  }

  return new PrismaClient();
}

export const prisma = globalForPrisma.prisma || createClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
