import { PrismaClient } from '@prisma/client';
import { createRequire } from 'module';
import { promises as fs } from 'fs';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

const _require = createRequire(import.meta.url);
const pg = _require('pg');
const { PrismaPg } = _require('@prisma/adapter-pg');

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl || !(dbUrl.startsWith('postgresql://') || dbUrl.startsWith('postgres://'))) {
  console.error('[import] FATAL: DATABASE_URL must be a valid PostgreSQL connection string.');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: dbUrl, ssl: { rejectUnauthorized: false }, max: 3 });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const DRY_RUN = process.argv.includes('--dry-run');
const JSON_PATH = path.join(process.cwd(), 'data', 'categories.json');

function report(...args) {
  console.log('[import]', ...args);
}

async function main() {
  report(`Source: ${JSON_PATH}`);
  report(`Mode: ${DRY_RUN ? 'DRY RUN' : 'LIVE'}`);

  let jsonCategories;
  try {
    const raw = await fs.readFile(JSON_PATH, 'utf-8');
    jsonCategories = JSON.parse(raw);
  } catch (err) {
    report(`ERROR: Cannot read JSON file: ${err.message}`);
    process.exit(1);
  }

  if (!Array.isArray(jsonCategories) || jsonCategories.length === 0) {
    report('No categories found in JSON file. Nothing to import.');
    process.exit(0);
  }

  report(`Found ${jsonCategories.length} categories in JSON.\n`);

  let created = 0;
  let skipped = 0;
  let errors = 0;

  for (const cat of jsonCategories) {
    const slug = (cat.key || '').trim();
    const name = (cat.label || cat.key || '').trim();
    if (!slug || !name) {
      report(`SKIP: missing key or label — ${JSON.stringify(cat)}`);
      skipped++;
      continue;
    }

    const existing = await prisma.taskCategory.findUnique({ where: { slug } });
    if (existing) {
      report(`SKIP: slug "${slug}" already exists in database (name: "${existing.name}")`);
      skipped++;
      continue;
    }

    const data = {
      slug,
      name,
      icon: cat.icon || 'build',
      sortOrder: cat.sortOrder || 0,
      description: cat.description || null,
      color: cat.color || null,
      isActive: true,
    };

    if (DRY_RUN) {
      report(`DRY RUN: would create "${slug}" -> "${name}"`);
      created++;
    } else {
      try {
        const record = await prisma.taskCategory.create({ data });
        report(`CREATED: "${record.slug}" -> "${record.name}" (id: ${record.id})`);
        created++;
      } catch (err) {
        report(`ERROR creating "${slug}": ${err.message}`);
        errors++;
      }
    }
  }

  report(`\n--- SUMMARY ---`);
  report(`Created: ${created}`);
  report(`Skipped: ${skipped}`);
  report(`Errors: ${errors}`);
  report(`Mode: ${DRY_RUN ? 'DRY RUN (no changes made)' : 'LIVE'}`);

  if (!DRY_RUN && created > 0) {
    report('\nImport complete. Original JSON file was NOT deleted.');
    report('To run again safely (idempotent): node scripts/import-categories.js');
    report('To dry run only: node scripts/import-categories.js --dry-run');
  }
}

main()
  .catch((err) => {
    console.error('Fatal import error:', err);
    process.exit(1);
  })
  .finally(async () => { await prisma.$disconnect(); await pool.end(); });
