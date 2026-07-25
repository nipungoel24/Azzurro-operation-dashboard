import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFind = vi.fn(); const mockUpdate = vi.fn(); const mockCreate = vi.fn();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    agentConfirmation: { create: mockCreate, findUnique: mockFind, update: mockUpdate, updateMany: vi.fn().mockResolvedValue({}) },
    auditLog: { create: vi.fn().mockResolvedValue({}) },
    chatConversation: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}), findFirst: vi.fn().mockResolvedValue(null), update: vi.fn().mockResolvedValue({}) },
    chatMessage: { create: vi.fn().mockResolvedValue({}), findMany: vi.fn().mockResolvedValue([]) },
    property: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    room: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    facility: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0), groupBy: vi.fn().mockResolvedValue([]) },
    scheduledTask: { create: vi.fn().mockResolvedValue({ id: 't-1' }), findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn().mockResolvedValue({ id: 't-1' }), findFirst: vi.fn().mockResolvedValue(null), update: vi.fn().mockResolvedValue({}), updateMany: vi.fn().mockResolvedValue({}), count: vi.fn().mockResolvedValue(0), groupBy: vi.fn().mockResolvedValue([]) },
    shiftHandoff: { findMany: vi.fn().mockResolvedValue([]) },
    emptyRoomSnapshot: { findMany: vi.fn().mockResolvedValue([]) },
    user: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));

const { createConfirmation, validateConfirmation, rejectConfirmation } = await import('@/services/confirmations');

const user = { id: 'u-1', email: 'test@example.com', name: 'Test', role: 'manager' };
const future = () => new Date(Date.now() + 60000); const past = () => new Date(Date.now() - 60000);

describe('Confirmations', () => {
  beforeEach(() => { vi.clearAllMocks(); mockCreate.mockImplementation(({ data }) => Promise.resolve({ ...data, id: 'c-1' })); });

  it('creates unique token', async () => {
    const r = await createConfirmation({ conversationId: 'conv-1', user, action: 'create_task', params: { title: 'Test' }, summary: 'Create' });
    expect(r.token).toBeTruthy(); expect(r.token.length).toBeGreaterThan(20);
  });

  it('validates pending confirmation', async () => {
    mockFind.mockResolvedValue({ id: 'c-1', token: 'tok', userEmail: 'test@example.com', status: 'pending', expiresAt: future(), params: '{}', conversationId: 'conv-1' });
    expect((await validateConfirmation('tok', user)).valid).toBe(true);
  });

  it('rejects expired', async () => {
    mockFind.mockResolvedValue({ id: 'c-2', token: 'exp', userEmail: 'test@example.com', status: 'pending', expiresAt: past(), params: '{}', conversationId: 'conv-1' });
    mockUpdate.mockResolvedValue({});
    expect((await validateConfirmation('exp', user)).valid).toBe(false);
  });

  it('rejects already used', async () => {
    mockFind.mockResolvedValue({ id: 'c-3', token: 'used', userEmail: 'test@example.com', status: 'executed', expiresAt: future(), params: '{}', conversationId: 'conv-1' });
    expect((await validateConfirmation('used', user)).valid).toBe(false);
  });

  it('rejects different user', async () => {
    mockFind.mockResolvedValue({ id: 'c-4', token: 'other', userEmail: 'other@test.com', status: 'pending', expiresAt: future(), params: '{}', conversationId: 'conv-1' });
    expect((await validateConfirmation('other', user)).valid).toBe(false);
  });

  it('client does not receive params', async () => {
    const params = { title: 'Secret' };
    mockCreate.mockImplementation(({ data }) => Promise.resolve({ ...data, id: 't-1' }));
    const r = await createConfirmation({ conversationId: 'conv-1', user, action: 'create_task', params, summary: 'X' });
    expect(r).not.toHaveProperty('params');
  });
});
