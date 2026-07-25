import { describe, it, expect } from 'vitest';

const { hasPermission, requirePermission, canMutateBulk, canRevert, getUserRole } = await import('@/services/permissions');

describe('Role-Based Permissions', () => {
  it('viewer can read but not mutate', () => {
    const v = { role: 'viewer', email: 'v@test.com' };
    expect(hasPermission(v, 'chat:read')).toBe(true); expect(hasPermission(v, 'tasks:create')).toBe(false);
  });
  it('cleaner can update own tasks', () => {
    const c = { role: 'cleaner', email: 'c@test.com' };
    expect(hasPermission(c, 'tasks:update')).toBe(true); expect(hasPermission(c, 'tasks:reassign')).toBe(false);
  });
  it('manager can schedule and reassign', () => {
    const m = { role: 'manager', email: 'm@test.com' };
    expect(hasPermission(m, 'tasks:create')).toBe(true); expect(hasPermission(m, 'tasks:batch_create')).toBe(true); expect(hasPermission(m, 'revert:execute')).toBe(false);
  });
  it('admin has full permissions', () => {
    const a = { role: 'admin', email: 'a@test.com' };
    expect(hasPermission(a, 'revert:execute')).toBe(true); expect(hasPermission(a, 'chatbot:bulk_generate')).toBe(true);
  });
  it('throws for missing permission', () => {
    expect(() => requirePermission({ role: 'viewer' }, 'tasks:create')).toThrow('Insufficient permissions');
  });
  it('getUserRole returns default for null', () => {
    expect(getUserRole(null)).toBe('viewer'); expect(getUserRole({ role: 'admin' })).toBe('admin');
  });
});
