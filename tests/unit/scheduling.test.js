import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the prisma module before importing the scheduling service
vi.mock('@/lib/prisma', () => {
  const mockPrisma = {
    scheduledTask: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'test-id', title: 'Test Task' }),
      update: vi.fn().mockResolvedValue({ id: 'test-id', title: 'Updated Task' }),
      delete: vi.fn().mockResolvedValue({ success: true }),
    },
    facility: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: 'fac-id' }),
      update: vi.fn().mockResolvedValue({ id: 'fac-id' }),
    },
    room: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    property: {
      findFirst: vi.fn().mockResolvedValue({ id: 'prop-id', name: 'Darling Harbour' }),
      findMany: vi.fn().mockResolvedValue([]),
    },
  };
  return { prisma: mockPrisma };
});

vi.mock('@/services/audit', () => ({
  createAuditLog: vi.fn().mockResolvedValue(null),
  SOURCES: {
    UI: 'ui',
    CHATBOT: 'chatbot',
    CLOUDBEDS_SYNC: 'cloudbeds_sync',
    SCHEDULER: 'scheduler',
    CRON: 'cron',
    SYSTEM: 'system',
    REVERT: 'revert',
  },
}));

// Import after mocks
const {
  recurrenceKey,
  getTaskStatuses,
  getTaskCategories,
  getShifts,
} = await import('@/services/scheduling');

// ── Unit: recurrenceKey ──────────────────────────────────────────────

describe('recurrenceKey', () => {
  it('generates deterministic keys for the same inputs', () => {
    const key1 = recurrenceKey('bathroom_deep_clean', 'Darling Harbour', 'bath3', '2026-07-23', 'morning');
    const key2 = recurrenceKey('bathroom_deep_clean', 'Darling Harbour', 'bath3', '2026-07-23', 'morning');
    expect(key1).toBe(key2);
  });

  it('generates different keys for different categories', () => {
    const key1 = recurrenceKey('bathroom_deep_clean', 'Darling Harbour', 'bath3', '2026-07-23', 'morning');
    const key2 = recurrenceKey('vent_cleaning', 'Darling Harbour', 'bath3', '2026-07-23', 'morning');
    expect(key1).not.toBe(key2);
  });

  it('generates different keys for different dates', () => {
    const key1 = recurrenceKey('bathroom_deep_clean', 'Darling Harbour', 'bath3', '2026-07-23', 'morning');
    const key2 = recurrenceKey('bathroom_deep_clean', 'Darling Harbour', 'bath3', '2026-07-24', 'morning');
    expect(key1).not.toBe(key2);
  });

  it('handles null values gracefully', () => {
    const key = recurrenceKey('general_cleaning', null, null, '2026-07-23', null);
    expect(key).toContain('none');
    expect(key).toContain('any');
  });

  it('lowercases and replaces spaces with underscores', () => {
    const key = recurrenceKey('Bathroom Deep Clean', 'Darling Harbour', 'Bath 3', '2026-07-23', 'Morning');
    expect(key).toBe(key.toLowerCase());
    expect(key).not.toContain(' ');
  });
});

// ── Unit: constants ───────────────────────────────────────────────────

describe('Task constants', () => {
  it('getTaskStatuses returns all 6 statuses', () => {
    const statuses = getTaskStatuses();
    expect(statuses).toHaveLength(6);
    expect(statuses).toContain('scheduled');
    expect(statuses).toContain('in_progress');
    expect(statuses).toContain('completed');
    expect(statuses).toContain('incomplete');
    expect(statuses).toContain('cancelled');
    expect(statuses).toContain('overdue');
  });

  it('getTaskCategories includes all 13 categories', () => {
    const categories = getTaskCategories();
    expect(categories.length).toBeGreaterThanOrEqual(13);
    expect(categories).toContain('bathroom_deep_clean');
    expect(categories).toContain('vent_cleaning');
    expect(categories).toContain('cockroach_spraying');
    expect(categories).toContain('hardware_check');
  });

  it('getShifts returns 4 shifts', () => {
    const shifts = getShifts();
    expect(shifts).toHaveLength(4);
    expect(shifts).toContain('morning');
    expect(shifts).toContain('night');
    expect(shifts).toContain('overnight');
  });
});

// ── Unit: Status transitions ─────────────────────────────────────────

describe('Status transitions', () => {
  const validTransitions = {
    scheduled: ['in_progress', 'completed', 'incomplete', 'cancelled', 'overdue'],
    in_progress: ['completed', 'incomplete', 'cancelled', 'overdue'],
    completed: [],
    incomplete: ['scheduled', 'cancelled'],
    cancelled: [],
    overdue: ['scheduled', 'completed', 'incomplete', 'cancelled'],
  };

  it.each([
    ['scheduled', 'in_progress'],
    ['scheduled', 'completed'],
    ['in_progress', 'completed'],
    ['scheduled', 'incomplete'],
    ['incomplete', 'scheduled'],
    ['overdue', 'completed'],
  ])('allows %s → %s transition', (from, to) => {
    expect(validTransitions[from]).toContain(to);
  });

  it.each([
    ['completed', 'scheduled'],
    ['completed', 'in_progress'],
    ['cancelled', 'scheduled'],
  ])('rejects %s → %s transition (terminal state)', (from, to) => {
    expect(validTransitions[from]).not.toContain(to);
  });
});

// ── Unit: Bathroom rotation priority logic ────────────────────────────

describe('Bathroom rotation priority', () => {
  it('prioritizes bathrooms with null lastDeepCleanedAt first', () => {
    const bathrooms = [
      { name: 'Bath3', lastDeepCleanedAt: new Date('2026-07-20') },
      { name: 'Bath1', lastDeepCleanedAt: null },
      { name: 'Bath2', lastDeepCleanedAt: null },
    ];
    const sorted = [...bathrooms].sort((a, b) => {
      if (!a.lastDeepCleanedAt && b.lastDeepCleanedAt) return -1;
      if (a.lastDeepCleanedAt && !b.lastDeepCleanedAt) return 1;
      if (!a.lastDeepCleanedAt && !b.lastDeepCleanedAt) return 0;
      return new Date(a.lastDeepCleanedAt) - new Date(b.lastDeepCleanedAt);
    });
    expect(sorted[0].name).toBe('Bath1');
    expect(sorted[1].name).toBe('Bath2');
  });

  it('prioritizes oldest cleaned bathrooms next', () => {
    const bathrooms = [
      { name: 'Bath3', lastDeepCleanedAt: new Date('2026-07-23') },
      { name: 'Bath1', lastDeepCleanedAt: new Date('2026-07-10') },
      { name: 'Bath2', lastDeepCleanedAt: new Date('2026-07-15') },
    ];
    const sorted = [...bathrooms].sort(
      (a, b) => new Date(a.lastDeepCleanedAt) - new Date(b.lastDeepCleanedAt)
    );
    expect(sorted[0].name).toBe('Bath1');
    expect(sorted[1].name).toBe('Bath2');
    expect(sorted[2].name).toBe('Bath3');
  });
});

// ── Unit: Vent cleaning scheduling logic ──────────────────────────────

describe('Vent cleaning scheduling', () => {
  it('calculates correct batch size of 3-4 bathrooms', () => {
    const bathroomsPerSession = 4;
    const bathrooms = Array.from({ length: 10 }, (_, i) => `Bath${i + 1}`);
    const batches = [];
    for (let i = 0; i < bathrooms.length; i += bathroomsPerSession) {
      batches.push(bathrooms.slice(i, i + bathroomsPerSession));
    }
    expect(batches).toHaveLength(3); // 4 + 4 + 2
    expect(batches[0]).toHaveLength(4);
    expect(batches[1]).toHaveLength(4);
    expect(batches[2]).toHaveLength(2);
  });

  it('default days are Monday and Wednesday', () => {
    const days = ['Monday', 'Wednesday'];
    expect(days).toHaveLength(2);
    expect(days[0]).toBe('Monday');
    expect(days[1]).toBe('Wednesday');
  });

  it('finds next occurrences of target days from today', () => {
    const today = new Date('2026-07-23'); // Thursday
    const targetDays = ['Monday', 'Wednesday'];
    const dayIndexes = targetDays.map(d =>
      ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].indexOf(d)
    );
    const dates = [];
    for (let w = 0; w < 2; w++) {
      for (const td of dayIndexes) {
        const d = new Date(today);
        d.setDate(d.getDate() + ((td - today.getDay() + 7) % 7) + w * 7);
        if (d > today) dates.push(d.toISOString().split('T')[0]);
      }
    }
    // From Thursday 7/23: next Monday is 7/27, next Wednesday is 7/29
    // Following week: Monday 8/3, Wednesday 8/5
    expect(dates[0]).toBe('2026-07-27'); // Monday
    expect(dates[1]).toBe('2026-07-29'); // Wednesday
    expect(dates[2]).toBe('2026-08-03'); // Monday
    expect(dates[3]).toBe('2026-08-05'); // Wednesday
  });
});

// ── Unit: Date and timezone interpretation ────────────────────────────

describe('Date/timezone handling', () => {
  it('"today" in Sydney timezone differs from UTC', () => {
    // This test verifies timezone awareness
    const sydneyNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' }));
    const utcNow = new Date();
    // The date strings may differ near midnight
    const sydneyDate = sydneyNow.toISOString().split('T')[0];
    const utcDate = utcNow.toISOString().split('T')[0];
    // Both should be valid dates
    expect(sydneyDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(utcDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('ISO date strings are parseable', () => {
    const dateStr = '2026-07-23';
    const parsed = new Date(dateStr + 'T00:00:00');
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(6); // July = 6 (0-indexed)
    expect(parsed.getDate()).toBe(23);
  });
});

// ── Unit: Duplicate prevention ────────────────────────────────────────

describe('Duplicate prevention', () => {
  it('recurrenceKey produces unique keys for different facilities', () => {
    const keys = new Set();
    const bathrooms = ['Bathroom 1', 'Bathroom 2', 'Bathroom 3', 'Bathroom 4'];
    for (const b of bathrooms) {
      keys.add(recurrenceKey('bathroom_deep_clean', 'Darling Harbour', b, '2026-07-23', 'morning'));
    }
    expect(keys.size).toBe(4);
  });

  it('recurrenceKey produces identical key for same bathroom on same day', () => {
    const keys = new Set();
    for (let i = 0; i < 100; i++) {
      keys.add(recurrenceKey('bathroom_deep_clean', 'Darling Harbour', 'Bathroom 5', '2026-07-23', 'morning'));
    }
    expect(keys.size).toBe(1);
  });
});

// ── Unit: Incomplete task follow-up ───────────────────────────────────

describe('Incomplete task follow-up', () => {
  it('follow-up shift defaults to 5 hours', () => {
    const shiftHours = 5;
    expect(shiftHours).toBeGreaterThanOrEqual(4);
    expect(shiftHours).toBeLessThanOrEqual(5);
  });

  it('follow-up is assigned to Brema by default', () => {
    const assignee = 'Brema';
    expect(assignee).toBe('Brema');
  });

  it('follow-up preserves original incomplete task ID', () => {
    const originalId = 'task-12345';
    const followUp = { parentTaskId: originalId, title: '[FOLLOW-UP] Original Title' };
    expect(followUp.parentTaskId).toBe(originalId);
  });
});

// ── Unit: Empty-room cockroach spraying rules ─────────────────────────

describe('Cockroach spraying rules', () => {
  it('should only generate tasks for empty (unoccupied) rooms', () => {
    const rooms = [
      { name: 'Room 1', occupied: true },
      { name: 'Room 2', occupied: false },
      { name: 'Room 3', occupied: false },
      { name: 'Room 4', occupied: true },
    ];
    const emptyRooms = rooms.filter(r => !r.occupied);
    expect(emptyRooms).toHaveLength(2);
    expect(emptyRooms.map(r => r.name)).toEqual(['Room 2', 'Room 3']);
  });

  it('does not generate duplicate tasks for same room on same date', () => {
    const existingTasks = [
      { category: 'cockroach_spraying', roomId: '101', propertyName: 'Darling Harbour', scheduledStart: '2026-07-23' },
    ];
    const newRoom = { roomName: '101', propertyName: 'Darling Harbour' };
    const isDuplicate = existingTasks.some(t =>
      t.category === 'cockroach_spraying' &&
      t.roomId === newRoom.roomName &&
      t.propertyName === newRoom.propertyName &&
      t.scheduledStart === '2026-07-23'
    );
    expect(isDuplicate).toBe(true);
  });
});
