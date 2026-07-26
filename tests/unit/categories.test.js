import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockPrisma = {
  taskCategory: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(),
  },
  scheduledTask: {
    count: vi.fn(),
  },
  auditLog: {
    create: vi.fn(),
  },
};

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));
vi.mock('@/services/audit', () => ({
  createAuditLog: vi.fn().mockResolvedValue({}),
  SOURCES: { UI: 'ui', CHATBOT: 'chatbot' },
}));

const {
  getCategories,
  getCategoryBySlug,
  addCategory,
  updateCategory,
  archiveCategory,
  restoreCategory,
  deleteCategory,
  StorageUnavailableError,
} = await import('@/services/categories');

const sampleRecord = (overrides = {}) => ({
  id: 'cat-1',
  slug: 'general_cleaning',
  name: 'General Cleaning',
  icon: 'cleaning_services',
  sortOrder: 30,
  isActive: true,
  archivedAt: null,
  createdAt: new Date('2026-01-01'),
  updatedAt: new Date('2026-01-01'),
  color: null,
  description: null,
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('StorageUnavailableError', () => {
  it('has code CATEGORY_STORAGE_UNAVAILABLE', () => {
    const err = new StorageUnavailableError();
    expect(err.code).toBe('CATEGORY_STORAGE_UNAVAILABLE');
  });

  it('has default message', () => {
    const err = new StorageUnavailableError();
    expect(err.message).toBe('Category storage has not been initialized.');
  });

  it('accepts custom message', () => {
    const err = new StorageUnavailableError('Custom message');
    expect(err.message).toBe('Custom message');
  });
});

describe('getCategories', () => {
  it('returns mapped records from Prisma', async () => {
    mockPrisma.taskCategory.findMany.mockResolvedValue([sampleRecord()]);
    const result = await getCategories();
    expect(result).toHaveLength(1);
    expect(result[0].key).toBe('general_cleaning');
    expect(result[0].label).toBe('General Cleaning');
    expect(result[0].isActive).toBe(true);
  });

  it('returns empty array when table has no rows', async () => {
    mockPrisma.taskCategory.findMany.mockResolvedValue([]);
    const result = await getCategories();
    expect(result).toEqual([]);
  });

  it('throws StorageUnavailableError when table is missing', async () => {
    mockPrisma.taskCategory.findMany.mockRejectedValue(Object.assign(new Error('relation "TaskCategory" does not exist'), { code: 'P2021' }));
    await expect(getCategories()).rejects.toThrow(StorageUnavailableError);
  });

  it('throws StorageUnavailableError when database connection fails', async () => {
    mockPrisma.taskCategory.findMany.mockRejectedValue(Object.assign(new Error("Can't reach database server"), { code: 'P1001' }));
    await expect(getCategories()).rejects.toThrow(StorageUnavailableError);
  });

  it('re-throws non-storage errors', async () => {
    mockPrisma.taskCategory.findMany.mockRejectedValue(new Error('Some random error'));
    await expect(getCategories()).rejects.toThrow('Some random error');
  });

  it('excludes archived categories by default', async () => {
    mockPrisma.taskCategory.findMany.mockResolvedValue([sampleRecord()]);
    await getCategories();
    expect(mockPrisma.taskCategory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { archivedAt: null } })
    );
  });

  it('includes archived categories when requested', async () => {
    mockPrisma.taskCategory.findMany.mockResolvedValue([sampleRecord()]);
    await getCategories({ includeArchived: true });
    expect(mockPrisma.taskCategory.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} })
    );
  });
});

describe('getCategoryBySlug', () => {
  it('returns mapped record for found slug', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(sampleRecord());
    const result = await getCategoryBySlug('general_cleaning');
    expect(result.key).toBe('general_cleaning');
  });

  it('returns null for unknown slug', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(null);
    const result = await getCategoryBySlug('nonexistent');
    expect(result).toBeNull();
  });

  it('throws StorageUnavailableError when table missing', async () => {
    mockPrisma.taskCategory.findUnique.mockRejectedValue(Object.assign(new Error('does not exist'), { code: 'P2021' }));
    await expect(getCategoryBySlug('test')).rejects.toThrow(StorageUnavailableError);
  });
});

describe('addCategory', () => {
  it('creates a new category', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(null);
    mockPrisma.taskCategory.findFirst.mockResolvedValue(null);
    mockPrisma.taskCategory.create.mockResolvedValue(sampleRecord());

    const result = await addCategory({ key: 'test_cat', label: 'Test Category' }, { email: 'a@b.com', name: 'Admin' });
    expect(result.key).toBe('general_cleaning');
    expect(mockPrisma.taskCategory.create).toHaveBeenCalledTimes(1);
  });

  it('throws on duplicate slug (non-archived)', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(sampleRecord({ archivedAt: null }));
    await expect(addCategory({ key: 'general_cleaning', label: 'X' }, { email: 'a@b.com' }))
      .rejects.toThrow('already exists');
  });

  it('restores archived category on duplicate slug', async () => {
    const archived = sampleRecord({ archivedAt: new Date(), isActive: false });
    mockPrisma.taskCategory.findUnique.mockResolvedValue(archived);
    mockPrisma.taskCategory.update.mockResolvedValue(sampleRecord());
    const result = await addCategory({ key: 'general_cleaning', label: 'Gen Clean' }, { email: 'a@b.com', name: 'Admin' });
    expect(mockPrisma.taskCategory.update).toHaveBeenCalled();
    expect(result.isActive).toBe(true);
  });
});

describe('updateCategory', () => {
  it('updates category fields', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(sampleRecord());
    mockPrisma.taskCategory.update.mockResolvedValue(sampleRecord({ name: 'Updated' }));
    const result = await updateCategory('general_cleaning', { label: 'Updated' }, { email: 'a@b.com', name: 'Admin' });
    expect(mockPrisma.taskCategory.update).toHaveBeenCalled();
    expect(result).toBeDefined();
  });

  it('throws on missing category', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(null);
    await expect(updateCategory('nonexistent', { label: 'X' }, { email: 'a@b.com' }))
      .rejects.toThrow('not found');
  });
});

describe('archiveCategory', () => {
  it('archives an active category', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(sampleRecord());
    mockPrisma.taskCategory.update.mockResolvedValue(sampleRecord({ archivedAt: new Date(), isActive: false }));
    const result = await archiveCategory('general_cleaning', { email: 'a@b.com', name: 'Admin' });
    expect(result.isActive).toBe(false);
    expect(result.archivedAt).toBeDefined();
  });
});

describe('restoreCategory', () => {
  it('restores an archived category', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(sampleRecord({ archivedAt: new Date() }));
    mockPrisma.taskCategory.update.mockResolvedValue(sampleRecord());
    const result = await restoreCategory('general_cleaning', { email: 'a@b.com', name: 'Admin' });
    expect(result.isActive).toBe(true);
    expect(result.archivedAt).toBeUndefined();
  });
});

describe('deleteCategory', () => {
  it('deletes an unreferenced category', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(sampleRecord());
    mockPrisma.scheduledTask.count.mockResolvedValue(0);
    mockPrisma.taskCategory.delete.mockResolvedValue(sampleRecord());
    const result = await deleteCategory('general_cleaning', { email: 'a@b.com', name: 'Admin' });
    expect(result.success).toBe(true);
  });

  it('rejects delete when tasks reference the category', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(sampleRecord());
    mockPrisma.scheduledTask.count.mockResolvedValue(5);
    await expect(deleteCategory('general_cleaning', { email: 'a@b.com' }))
      .rejects.toThrow('5 scheduled task(s) reference it');
  });

  it('throws on missing category', async () => {
    mockPrisma.taskCategory.findUnique.mockResolvedValue(null);
    await expect(deleteCategory('nonexistent', { email: 'a@b.com' }))
      .rejects.toThrow('not found');
  });
});
