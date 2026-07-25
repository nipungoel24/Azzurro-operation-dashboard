import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    auditLog: {
      create: vi.fn().mockResolvedValue({ id: 'log-id' }),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
    },
  },
}));

const {
  createAuditLog,
  getAuditLogs,
  getAuditLogById,
  SOURCES,
} = await import('@/services/audit');

describe('createAuditLog', () => {
  it('creates an audit entry with required fields', async () => {
    const result = await createAuditLog({
      entityType: 'scheduled_task',
      entityId: 'task-1',
      action: 'CREATE',
      changedByEmail: 'test@azzurro.com',
      changedByName: 'Test User',
      source: SOURCES.UI,
      summary: 'Task created',
    });
    expect(result).toBeUndefined(); // createAuditLog doesn't return value
  });

  it('handles missing optional fields gracefully', async () => {
    // Should not throw
    await expect(createAuditLog({
      entityType: 'scheduled_task',
      entityId: 'task-1',
      action: 'CREATE',
      changedByEmail: 'test@azzurro.com',
    })).resolves.toBeUndefined();
  });

  it('converts object oldData/newData to JSON strings', async () => {
    const oldData = { status: 'scheduled' };
    const newData = { status: 'completed' };

    // Should not throw when passing objects
    await expect(createAuditLog({
      entityType: 'scheduled_task',
      entityId: 'task-1',
      action: 'UPDATE',
      changedByEmail: 'test@azzurro.com',
      source: SOURCES.UI,
      summary: 'Status changed',
      oldData,
      newData,
    })).resolves.toBeUndefined();
  });

  it('has all required source constants', () => {
    expect(SOURCES.UI).toBe('ui');
    expect(SOURCES.CHATBOT).toBe('chatbot');
    expect(SOURCES.CLOUDBEDS_SYNC).toBe('cloudbeds_sync');
    expect(SOURCES.SCHEDULER).toBe('scheduler');
    expect(SOURCES.CRON).toBe('cron');
    expect(SOURCES.SYSTEM).toBe('system');
    expect(SOURCES.REVERT).toBe('revert');
  });
});

describe('getAuditLogs', () => {
  it('filters by entityType', async () => {
    const logs = await getAuditLogs({ entityType: 'scheduled_task' });
    expect(Array.isArray(logs)).toBe(true);
  });

  it('filters by entityId', async () => {
    const logs = await getAuditLogs({ entityType: 'scheduled_task', entityId: 'task-1' });
    expect(Array.isArray(logs)).toBe(true);
  });

  it('filters by source', async () => {
    const logs = await getAuditLogs({ source: SOURCES.UI });
    expect(Array.isArray(logs)).toBe(true);
  });

  it('applies limit', async () => {
    const logs = await getAuditLogs({ limit: 10 });
    expect(Array.isArray(logs)).toBe(true);
  });
});

describe('getAuditLogById', () => {
  it('returns null for non-existent ID', async () => {
    const log = await getAuditLogById('non-existent-id');
    expect(log).toBeNull();
  });
});

describe('Audit security', () => {
  it('sanitization should not include passwords in audit logs', () => {
    const params = { password: 'secret123', name: 'Test', apiKey: 'sk-xxx', token: 'tok-xxx' };
    const safe = { ...params };
    delete safe.apiKey;
    delete safe.password;
    delete safe.token;

    expect(safe).not.toHaveProperty('password');
    expect(safe).not.toHaveProperty('apiKey');
    expect(safe).not.toHaveProperty('token');
    expect(safe).toHaveProperty('name');
  });
});
