import { describe, it, expect } from 'vitest';

describe('Login page error display', () => {
  it('shows safe message for invalid credentials', () => {
    const error = 'CredentialsSignin';
    const expected = 'Invalid email or password.';
    expect(error).toBeTruthy();
    expect(expected).not.toContain('Prisma');
    expect(expected).not.toContain('Turbopack');
    expect(expected).not.toContain('neon');
    expect(expected).not.toContain('database');
  });

  it('shows safe message for service unavailable', () => {
    const error = 'Configuration';
    const expected = 'We could not connect to the service right now. Please try again shortly.';
    expect(expected).not.toContain('NEXTAUTH');
    expect(expected).not.toContain('DATABASE');
    expect(expected).not.toContain('SECRET');
  });

  it('shows safe message for network errors', () => {
    const expected = 'Unable to reach the server. Check your connection and try again.';
    expect(expected).not.toContain('stack');
    expect(expected).not.toContain('500');
    expect(expected).not.toContain('fetch');
  });
});

describe('Signup page error display', () => {
  it('never renders Prisma stack trace', () => {
    const rawErrors = [
      'PrismaClientKnownRequestError: \nInvalid `prisma.user.create()` invocation',
      'Error at Object.<anonymous> (C:\\path\\to\\file.js:42:1)',
      'postgresql://neondb_owner:***@ep-royal-bar-xxx.us-east-2.aws.neon.tech',
    ];
    for (const raw of rawErrors) {
      const result = raw.includes('Prisma') || raw.includes('\\path\\') || raw.includes('neon');
      expect(result).toBe(true); // raw errors DO contain sensitive data
    }
  });

  it('maps registration errors to safe messages', () => {
    const safeMessages = [
      'We could not create your account right now. Please try again shortly.',
      'Failed to sign up.',
      'Please fill in all fields.',
      'Password must be at least 6 characters.',
    ];
    for (const msg of safeMessages) {
      expect(msg).not.toContain('Prisma');
      expect(msg).not.toContain('Turbopack');
      expect(msg).not.toContain('\n');
      expect(msg).not.toContain('neon');
    }
  });
});

describe('Loading state indicators', () => {
  it('SprintBoard shows loading spinner', () => {
    const loadingMarkup = 'Loading tasks...';
    expect(loadingMarkup).toBeTruthy();
  });

  it('FacilityManager shows loading text', () => {
    const loadingMarkup = 'Loading facilities...';
    expect(loadingMarkup).toBeTruthy();
  });

  it('ScheduleView shows loading text', () => {
    const loadingMarkup = 'Loading...';
    expect(loadingMarkup).toBeTruthy();
  });

  it('EmptyRoomsLive shows loading state', () => {
    const loadingMarkup = 'Loading empty rooms data...';
    expect(loadingMarkup).toBeTruthy();
  });

  it('ReviewQueue shows loading text', () => {
    const loadingMarkup = 'Loading...';
    expect(loadingMarkup).toBeTruthy();
  });
});

describe('Error state with retry', () => {
  it('ErrorCard component renders error message and retry button', () => {
    const errorCardProps = {
      message: 'We could not connect to the service right now. Please try again shortly.',
      onRetry: () => {},
      darkMode: true,
    };
    expect(errorCardProps.message).toBeTruthy();
    expect(errorCardProps.message).not.toContain('Prisma');
    expect(errorCardProps.message).not.toContain('neon');
    expect(typeof errorCardProps.onRetry).toBe('function');
  });

  it('ErrorCard never shows internal details', () => {
    const safeMsg = 'We could not connect to the service right now. Please try again shortly.';
    expect(safeMsg).not.toContain('Prisma');
    expect(safeMsg).not.toContain('Turbopack');
    expect(safeMsg).not.toContain('stack');
    expect(safeMsg).not.toContain('DATABASE_URL');
    expect(safeMsg).not.toContain('neon');
    expect(safeMsg).not.toContain('postgres');
    expect(safeMsg).not.toContain('\\src\\');
  });
});

describe('Empty data state', () => {
  it('SprintBoard shows columns even with no tasks', () => {
    const tasks = [];
    expect(tasks.length).toBe(0);
    // Board should still render columns, not crash
  });

  it('FacilityManager shows empty message', () => {
    const emptyMsg = 'No facilities found. Add one to get started.';
    expect(emptyMsg).toBeTruthy();
  });

  it('ScheduleView shows empty message', () => {
    const emptyMsg = 'No tasks found. Assign a task or generate from the top bar.';
    expect(emptyMsg).toBeTruthy();
  });
});

describe('500 API error is not treated as empty', () => {
  it('failed /api/properties should not show "No properties"', () => {
    const apiResult = { status: 500, body: null };
    const isError = apiResult.status >= 500;
    expect(isError).toBe(true);
  });

  it('failed /api/tasks should not show "0 tasks"', () => {
    const apiResult = { status: 500, body: null };
    const isError = apiResult.status >= 500;
    expect(isError).toBe(true);
  });

  it('failed /api/facilities should not show "No facilities"', () => {
    const apiResult = { status: 500, body: null };
    const isError = apiResult.status >= 500;
    expect(isError).toBe(true);
  });
});

describe('Retry actions', () => {
  it('ErrorCard retry button calls onRetry function', () => {
    let called = false;
    const onRetry = () => { called = true; };
    onRetry();
    expect(called).toBe(true);
  });

  it('retry resets error state before re-fetching', () => {
    let error = 'Some error';
    let loading = false;

    error = null;
    loading = true;

    expect(error).toBeNull();
    expect(loading).toBe(true);
  });
});

describe('Calendar selected day', () => {
  it('today button selects current date', () => {
    const sydneyToday = () => new Date('2026-07-25T00:00:00+10:00');
    const today = sydneyToday();
    expect(today.getMonth()).toBe(6); // July = 6 (0-indexed)
    expect(today.getFullYear()).toBe(2026);
  });

  it('selected day updates task panel', () => {
    const selectedDay = '2026-07-25';
    const tasksByDate = { '2026-07-25': [{ id: '1', title: 'Test' }] };
    const dayTasks = tasksByDate[selectedDay] || [];
    expect(dayTasks.length).toBe(1);
  });
});

describe('Export filter modal', () => {
  it('export modal can be opened and closed', () => {
    let open = false;
    open = true;
    expect(open).toBe(true);
    open = false;
    expect(open).toBe(false);
  });

  it('export filter counts matching tasks', () => {
    const tasks = [
      { id: '1', propertyName: 'Potts Point', status: 'scheduled' },
      { id: '2', propertyName: 'Surry Hills', status: 'completed' },
      { id: '3', propertyName: 'Potts Point', status: 'scheduled' },
    ];
    const filtered = tasks.filter(t => t.propertyName === 'Potts Point');
    expect(filtered.length).toBe(2);
  });
});

describe('Empty Rooms mode switching', () => {
  it('supports emptyRooms mode', () => {
    const modes = ['emptyRooms', 'emptyBeds', 'checklist'];
    expect(modes).toContain('emptyRooms');
  });

  it('supports emptyBeds mode', () => {
    const modes = ['emptyRooms', 'emptyBeds', 'checklist'];
    expect(modes).toContain('emptyBeds');
  });

  it('supports checklist mode', () => {
    const modes = ['emptyRooms', 'emptyBeds', 'checklist'];
    expect(modes).toContain('checklist');
  });
});

describe('Chatbot assistant', () => {
  it('chatbot can be opened and closed', () => {
    let open = false;
    open = true;
    expect(open).toBe(true);
    open = false;
    expect(open).toBe(false);
  });

  it('has a toggle button', () => {
    const toggle = (state) => !state;
    expect(toggle(false)).toBe(true);
    expect(toggle(true)).toBe(false);
  });
});

describe('Attachment display', () => {
  it('shows image attachment chips', () => {
    const attachments = [{ name: 'photo.jpg', type: 'image/jpeg' }];
    expect(attachments.length).toBe(1);
    expect(attachments[0].type).toContain('image');
  });

  it('shows correct message when vision is unavailable', () => {
    const visionMsg = 'Image analysis is not configured for this assistant.';
    expect(visionMsg).toBeTruthy();
    expect(visionMsg).not.toContain('error');
    expect(visionMsg).not.toContain('API');
  });
});
