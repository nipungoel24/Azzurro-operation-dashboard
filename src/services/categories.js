import { prisma } from '../lib/prisma';
import { createAuditLog, SOURCES } from './audit';

const SLUG_MAX_LENGTH = 64;

export class StorageUnavailableError extends Error {
  constructor(message = 'Category storage has not been initialized.') {
    super(message);
    this.name = 'StorageUnavailableError';
    this.code = 'CATEGORY_STORAGE_UNAVAILABLE';
  }
}

function isStorageError(err) {
  if (err instanceof StorageUnavailableError) return true;
  if (err?.code && ['P2021', 'P1001', 'P1002'].includes(err.code)) return true;
  if (err?.message && /(does not exist|Can.t reach database|Connection.*refused|timeout)/i.test(err.message)) return true;
  return false;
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

export async function getCategories({ includeArchived = false } = {}) {
  try {
    const where = includeArchived ? {} : { archivedAt: null };
    const records = await prisma.taskCategory.findMany({
      where,
      orderBy: { sortOrder: 'asc' },
    });
    return records.map(toResponse);
  } catch (err) {
    if (isStorageError(err)) throw new StorageUnavailableError();
    throw err;
  }
}

export async function getCategoryBySlug(slug) {
  try {
    const record = await prisma.taskCategory.findUnique({ where: { slug } });
    return record ? toResponse(record) : null;
  } catch (err) {
    if (isStorageError(err)) throw new StorageUnavailableError();
    throw err;
  }
}

export async function addCategory({ key, label, icon = 'build', color, description }, actor) {
  const slug = (key || normalizeSlug(label)).substring(0, SLUG_MAX_LENGTH);

  try {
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
  } catch (err) {
    if (isStorageError(err)) throw new StorageUnavailableError();
    throw err;
  }
}

export async function updateCategory(key, updates, actor) {
  try {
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
  } catch (err) {
    if (isStorageError(err)) throw new StorageUnavailableError();
    throw err;
  }
}

export async function archiveCategory(key, actor) {
  try {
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
  } catch (err) {
    if (isStorageError(err)) throw new StorageUnavailableError();
    throw err;
  }
}

export async function restoreCategory(key, actor) {
  try {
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
  } catch (err) {
    if (isStorageError(err)) throw new StorageUnavailableError();
    throw err;
  }
}

export async function deleteCategory(key, actor) {
  try {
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
  } catch (err) {
    if (isStorageError(err)) throw new StorageUnavailableError();
    throw err;
  }
}
