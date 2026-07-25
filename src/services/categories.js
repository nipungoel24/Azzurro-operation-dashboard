import { prisma } from '../lib/prisma';
import { createAuditLog, SOURCES } from './audit';
import { promises as fs } from 'fs';
import path from 'path';
import os from 'os';

const SLUG_MAX_LENGTH = 64;

// ── JSON fallback (used when TaskCategory table does not exist yet) ──

const isVercel = !!process.env.VERCEL || process.env.NODE_ENV === 'production';
const CATEGORIES_PATH = isVercel
  ? path.join(os.tmpdir(), 'azzurro-categories.json')
  : path.join(process.cwd(), 'data', 'categories.json');

const JSON_DEFAULTS = [
  { key: 'bathroom_deep_clean', label: 'Bathroom Deep Clean', icon: 'shower', sortOrder: 10 },
  { key: 'vent_cleaning', label: 'Vent Cleaning', icon: 'air', sortOrder: 20 },
  { key: 'general_cleaning', label: 'General Cleaning', icon: 'cleaning_services', sortOrder: 30 },
  { key: 'night_shift', label: 'Night Shift', icon: 'dark_mode', sortOrder: 40 },
  { key: 'overnight_maintenance', label: 'Overnight Maintenance', icon: 'engineering', sortOrder: 45 },
  { key: 'cockroach_spraying', label: 'Cockroach Spraying', icon: 'pest_control', sortOrder: 50 },
  { key: 'ac_check', label: 'AC Check', icon: 'ac_unit', sortOrder: 60 },
  { key: 'hardware_check', label: 'Hardware Check', icon: 'build', sortOrder: 70 },
  { key: 'supplies', label: 'Supplies', icon: 'inventory_2', sortOrder: 80 },
  { key: 'bed_frame_check', label: 'Bed Frame Check', icon: 'bed', sortOrder: 90 },
  { key: 'curtain_rod_check', label: 'Curtain Rod Check', icon: 'curtains', sortOrder: 100 },
  { key: 'other', label: 'Other', icon: 'more_horiz', sortOrder: 999 },
];

async function ensureDir() {
  const dir = path.dirname(CATEGORIES_PATH);
  await fs.mkdir(dir, { recursive: true });
}

async function readJsonCategories() {
  await ensureDir();
  try {
    const raw = await fs.readFile(CATEGORIES_PATH, 'utf-8');
    const data = JSON.parse(raw);
    if (Array.isArray(data) && data.length > 0) return data;
  } catch {}
  return JSON_DEFAULTS;
}

async function writeJsonCategories(categories) {
  try {
    await ensureDir();
    await fs.writeFile(CATEGORIES_PATH, JSON.stringify(categories, null, 2), 'utf-8');
  } catch {
    // Vercel serverless may not persist writes
  }
}

// ── Neon detection ────────────────────────────────────────────────────

let _neonAvailable = null;
async function isNeonAvailable() {
  if (_neonAvailable !== null) return _neonAvailable;
  try {
    await Promise.race([
      prisma.taskCategory.count(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
    ]);
    _neonAvailable = true;
  } catch {
    _neonAvailable = false;
  }
  return _neonAvailable;
}

function normalizeSlug(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .substring(0, SLUG_MAX_LENGTH);
}

function toResponse(record) {
  return {
    key: record.slug,
    label: record.name,
    icon: record.icon || 'build',
    sortOrder: record.sortOrder || 0,
    color: record.color || undefined,
    description: record.description || undefined,
    isActive: record.isActive,
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : undefined,
  };
}

async function seedFromJson() {
  const jsonCats = await readJsonCategories();
  for (const cat of jsonCats) {
    const slug = (cat.key || '').trim();
    if (!slug) continue;
    const existing = await prisma.taskCategory.findUnique({ where: { slug } });
    if (existing) continue;
    await prisma.taskCategory.create({
      data: {
        slug,
        name: cat.label || cat.key,
        icon: cat.icon || 'build',
        sortOrder: cat.sortOrder || 0,
        isActive: true,
      },
    });
  }
}

export async function getCategories({ includeArchived = false } = {}) {
  if (await isNeonAvailable()) {
    const where = includeArchived ? {} : { archivedAt: null };
    const records = await prisma.taskCategory.findMany({
      where,
      orderBy: { sortOrder: 'asc' },
    });
    if (records.length > 0) return records.map(toResponse);
    // Table exists but empty — seed from JSON
    await seedFromJson();
    const seeded = await prisma.taskCategory.findMany({
      where,
      orderBy: { sortOrder: 'asc' },
    });
    return seeded.map(toResponse);
  }
  // Fallback to JSON
  const cats = await readJsonCategories();
  return cats.map(c => ({ ...c, isActive: c.isActive !== false, key: c.key, label: c.label }));
}

export async function getCategoryBySlug(slug) {
  if (await isNeonAvailable()) {
    const record = await prisma.taskCategory.findUnique({ where: { slug } });
    return record ? toResponse(record) : null;
  }
  const cats = await readJsonCategories();
  const found = cats.find(c => c.key === slug);
  return found ? { ...found, isActive: true } : null;
}

export async function addCategory({ key, label, icon = 'build', color, description }, actor) {
  const slug = (key || normalizeSlug(label)).substring(0, SLUG_MAX_LENGTH);

  if (await isNeonAvailable()) {
    const existing = await prisma.taskCategory.findUnique({ where: { slug } });
    if (existing) {
      if (existing.archivedAt) {
        const restored = await prisma.taskCategory.update({
          where: { slug },
          data: { archivedAt: null, isActive: true, name: label, icon: icon || 'build', color, description },
        });
        if (actor && typeof actor.email === 'string') {
          await createAuditLog({
            entityType: 'category', entityId: restored.id, action: 'restore',
            changedByEmail: actor.email, changedByName: actor.name,
            source: SOURCES.UI, summary: `Restored category "${label}"`,
            newData: { slug: restored.slug, name: restored.name },
          });
        }
        return toResponse(restored);
      }
      throw new Error(`Category "${slug}" already exists`);
    }

    const maxRecord = await prisma.taskCategory.findFirst({
      orderBy: { sortOrder: 'desc' },
      select: { sortOrder: true },
    });
    const nextOrder = (maxRecord?.sortOrder || 0) + 1;

    const record = await prisma.taskCategory.create({
      data: {
        slug, name: label, icon: icon || 'build', sortOrder: nextOrder,
        color, description, isActive: true,
      },
    });

    if (actor && typeof actor.email === 'string') {
      await createAuditLog({
        entityType: 'category', entityId: record.id, action: 'create',
        changedByEmail: actor.email, changedByName: actor.name,
        source: SOURCES.UI, summary: `Created category "${label}"`,
        newData: { slug, name: label },
      });
    }
    return toResponse(record);
  }

  // JSON fallback
  const cats = await readJsonCategories();
  if (cats.find(c => c.key === slug)) throw new Error(`Category "${slug}" already exists`);
  const maxOrder = cats.reduce((max, c) => Math.max(max, c.sortOrder || 0), 0);
  const newCat = { key: slug, label, icon: icon || 'build', sortOrder: maxOrder + 1 };
  cats.push(newCat);
  await writeJsonCategories(cats);
  return { ...newCat, isActive: true };
}

export async function updateCategory(key, updates, actor) {
  if (await isNeonAvailable()) {
    const record = await prisma.taskCategory.findUnique({ where: { slug: key } });
    if (!record) throw new Error(`Category "${key}" not found`);

    const data = {};
    if (updates.label !== undefined) data.name = updates.label;
    if (updates.icon !== undefined) data.icon = updates.icon;
    if (updates.sortOrder !== undefined) data.sortOrder = updates.sortOrder;
    if (updates.description !== undefined) data.description = updates.description;
    if (updates.color !== undefined) data.color = updates.color;
    if (updates.isActive !== undefined) data.isActive = updates.isActive;

    const updated = await prisma.taskCategory.update({ where: { slug: key }, data });

    if (actor && typeof actor.email === 'string') {
      await createAuditLog({
        entityType: 'category', entityId: updated.id, action: 'update',
        changedByEmail: actor.email, changedByName: actor.name,
        source: SOURCES.UI, summary: `Updated category "${updated.name}"`,
        oldData: { name: record.name, key: record.slug },
        newData: { name: updated.name, key: updated.slug },
      });
    }
    return toResponse(updated);
  }

  // JSON fallback
  const cats = await readJsonCategories();
  const idx = cats.findIndex(c => c.key === key);
  if (idx === -1) throw new Error(`Category "${key}" not found`);
  cats[idx] = { ...cats[idx], ...updates, key };
  await writeJsonCategories(cats);
  return { ...cats[idx], isActive: true };
}

export async function archiveCategory(key, actor) {
  if (await isNeonAvailable()) {
    const record = await prisma.taskCategory.findUnique({ where: { slug: key } });
    if (!record) throw new Error(`Category "${key}" not found`);
    const updated = await prisma.taskCategory.update({
      where: { slug: key },
      data: { archivedAt: new Date(), isActive: false },
    });
    if (actor && typeof actor.email === 'string') {
      await createAuditLog({
        entityType: 'category', entityId: updated.id, action: 'archive',
        changedByEmail: actor.email, changedByName: actor.name,
        source: SOURCES.UI, summary: `Archived category "${updated.name}"`,
        oldData: { name: record.name, key: record.slug },
      });
    }
    return toResponse(updated);
  }
  // JSON fallback: soft-delete by removing from active list
  return updateCategory(key, { isActive: false, archivedAt: new Date() }, actor);
}

export async function restoreCategory(key, actor) {
  if (await isNeonAvailable()) {
    const record = await prisma.taskCategory.findUnique({ where: { slug: key } });
    if (!record) throw new Error(`Category "${key}" not found`);
    const updated = await prisma.taskCategory.update({
      where: { slug: key },
      data: { archivedAt: null, isActive: true },
    });
    if (actor && typeof actor.email === 'string') {
      await createAuditLog({
        entityType: 'category', entityId: updated.id, action: 'restore',
        changedByEmail: actor.email, changedByName: actor.name,
        source: SOURCES.UI, summary: `Restored category "${updated.name}"`,
      });
    }
    return toResponse(updated);
  }
  return updateCategory(key, { isActive: true, archivedAt: null }, actor);
}

export async function deleteCategory(key, actor) {
  if (await isNeonAvailable()) {
    const record = await prisma.taskCategory.findUnique({ where: { slug: key } });
    if (!record) throw new Error(`Category "${key}" not found`);
    const refCount = await prisma.scheduledTask.count({ where: { category: key } });
    if (refCount > 0) {
      throw new Error(`Cannot delete category "${record.name}" — ${refCount} scheduled task(s) reference it. Archive it instead.`);
    }
    await prisma.taskCategory.delete({ where: { slug: key } });
    if (actor && typeof actor.email === 'string') {
      await createAuditLog({
        entityType: 'category', entityId: record.id, action: 'delete',
        changedByEmail: actor.email, changedByName: actor.name,
        source: SOURCES.UI, summary: `Permanently deleted category "${record.name}"`,
        oldData: { name: record.name, key: record.slug },
      });
    }
    return { success: true };
  }

  // JSON fallback
  const cats = await readJsonCategories();
  const filtered = cats.filter(c => c.key !== key);
  await writeJsonCategories(filtered);
  return { success: true };
}
