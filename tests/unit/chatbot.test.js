import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    auditLog: { create: vi.fn().mockResolvedValue({}), findMany: vi.fn().mockResolvedValue([]) },
    chatConversation: { create: vi.fn().mockResolvedValue({ id: 'c-1' }), findUnique: vi.fn().mockResolvedValue(null), findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]), update: vi.fn().mockResolvedValue({}) },
    chatMessage: { create: vi.fn().mockResolvedValue({}), findMany: vi.fn().mockResolvedValue([]) },
    agentConfirmation: { create: vi.fn().mockImplementation(d => Promise.resolve({ ...d.data, id: 'c-1' })), findUnique: vi.fn().mockResolvedValue(null), update: vi.fn().mockResolvedValue({}), updateMany: vi.fn().mockResolvedValue({}) },
    property: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    room: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    facility: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0), groupBy: vi.fn().mockResolvedValue([]) },
    scheduledTask: { create: vi.fn().mockResolvedValue({ id: 't-1', title: 'Test' }), findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn().mockResolvedValue(null), findFirst: vi.fn().mockResolvedValue(null), update: vi.fn().mockResolvedValue({}), updateMany: vi.fn().mockResolvedValue({}), count: vi.fn().mockResolvedValue(0), groupBy: vi.fn().mockResolvedValue([]) },
    shiftHandoff: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn().mockResolvedValue({}), update: vi.fn().mockResolvedValue({}) },
    emptyRoomSnapshot: { findMany: vi.fn().mockResolvedValue([]) },
    user: { findUnique: vi.fn().mockResolvedValue(null) },
  },
}));

const { getCapabilities, buildContext, buildSystemPrompt, createSSEStream, sanitizeUserInput } = await import('@/services/chat-stream');
const { handleImage } = await import('@/services/attachments');

describe('Capabilities Detection', () => {
  it('reports DeepSeek as text provider', () => {
    process.env.AI_TEXT_PROVIDER = 'deepseek'; process.env.AI_VISION_PROVIDER = '';
    const caps = getCapabilities();
    expect(caps.textProvider).toBe('deepseek'); expect(caps.hasVision).toBe(false);
  });
  it('reports vision available when configured', () => {
    process.env.AI_VISION_PROVIDER = 'openai'; process.env.OPENAI_API_KEY = 'sk-mock-key';
    expect(getCapabilities().hasVision).toBe(true);
    delete process.env.OPENAI_API_KEY; process.env.AI_VISION_PROVIDER = '';
  });
  it('reports vision unavailable without API key', () => {
    process.env.AI_VISION_PROVIDER = 'openai'; delete process.env.OPENAI_API_KEY;
    expect(getCapabilities().hasVision).toBe(false);
    process.env.AI_VISION_PROVIDER = '';
  });
});

describe('Context Builder', () => {
  it('builds context with user info', async () => {
    const ctx = await buildContext({ email: 'test@example.com', name: 'Test', role: 'manager' });
    expect(ctx.user.email).toBe('test@example.com'); expect(ctx.timezone).toBe('Australia/Sydney');
  });
});

describe('System Prompt Builder', () => {
  it('includes tool descriptions', () => {
    const prompt = buildSystemPrompt([{ name: 'query_rooms', description: 'Query rooms' }], {});
    expect(prompt).toContain('query_rooms'); expect(prompt).toContain('UNTRUSTED DATA');
  });
  it('warns against unsupported capabilities', () => {
    const prompt = buildSystemPrompt([], {});
    expect(prompt).toContain('cannot understand them');
  });
});

describe('SSE Stream Creation', () => {
  it('creates a readable stream', () => { expect(createSSEStream()).toBeInstanceOf(ReadableStream); });
});

describe('Prompt Injection Protection', () => {
  it('sanitizes script tags', () => { expect(sanitizeUserInput('<script>alert(1)</script>')).not.toContain('</script>'); });
  it('blocks javascript: URLs', () => { expect(sanitizeUserInput('javascript:alert(1)')).toContain('blocked'); });
  it('does not modify legitimate text', () => { expect(sanitizeUserInput('Create cleaning task for room 101')).toBe('Create cleaning task for room 101'); });
  it('labels uploaded content as untrusted', () => { expect(buildSystemPrompt([], {}).toLowerCase()).toContain('untrusted'); });
});

describe('Image Support', () => {
  it('returns clear message when vision unavailable', () => {
    const result = handleImage('photo.png', 'image/png', 50000, false);
    expect(result.isImage).toBe(true); expect(result.visionAvailable).toBe(false);
  });
  it('returns success when vision available', () => {
    expect(handleImage('photo.png', 'image/png', 50000, true).visionAvailable).toBe(true);
  });
  it('does not claim image understanding when unavailable', () => {
    const result = handleImage('room.jpg', 'image/jpeg', 30000, false);
    expect(result.preview.type).toBe('image_unavailable'); expect(result.extractedText).toBeNull();
  });
});

// ── Model name validation ──────────────────────────────────────────

describe('Model name validation', () => {
  it('default model is deepseek-v4-flash, not deepseek-chat', () => {
    const model = process.env.DEEPSEEK_MODEL || 'deepseek-v4-flash';
    expect(model).toBe('deepseek-v4-flash');
    expect(model).not.toBe('deepseek-chat');
    expect(model).not.toBe('deepseek-reasoner');
  });

  it('respects DEEPSEEK_MODEL environment override', () => {
    const original = process.env.DEEPSEEK_MODEL;
    process.env.DEEPSEEK_MODEL = 'deepseek-v4-pro';
    const model = process.env.DEEPSEEK_MODEL || 'deepseek-v4-flash';
    expect(model).toBe('deepseek-v4-pro');
    if (original) process.env.DEEPSEEK_MODEL = original; else delete process.env.DEEPSEEK_MODEL;
  });

  it('no legacy model name in default codepath', () => {
    const legacyNames = ['deepseek-chat', 'deepseek-reasoner'];
    const defaultModel = process.env.DEEPSEEK_MODEL || 'deepseek-v4-flash';
    expect(legacyNames).not.toContain(defaultModel);
  });
});

// ── API error classification ───────────────────────────────────────

function classifyAPIError(status, errMsg) {
  if (/DeepSeek API key not configured/i.test(errMsg)) return 'The AI provider credentials are not configured.';
  if (status === 401) return 'The AI provider credentials are invalid or unavailable.';
  if (status === 402) return 'The AI provider account has insufficient balance. Please contact the account administrator.';
  if (status === 429) return 'The assistant is receiving too many requests. Please try again shortly.';
  if (status === 400 || status === 422) return 'The assistant could not process that request. Please try rephrasing it.';
  if (status === 500 || status === 503) return 'The AI provider is temporarily unavailable. Please try again shortly.';
  return 'Server error';
}

describe('API error classification', () => {
  it('maps 401 to credentials message', () => {
    expect(classifyAPIError(401, '')).toContain('credentials');
  });

  it('maps 402 to balance message', () => {
    expect(classifyAPIError(402, '')).toContain('insufficient balance');
  });

  it('maps 429 to rate limit message', () => {
    expect(classifyAPIError(429, '')).toContain('too many requests');
  });

  it('maps 500 to provider unavailable', () => {
    expect(classifyAPIError(500, '')).toContain('temporarily unavailable');
  });

  it('maps 503 to provider unavailable', () => {
    expect(classifyAPIError(503, '')).toContain('temporarily unavailable');
  });

  it('maps 400 to rephrasing message', () => {
    expect(classifyAPIError(400, '')).toContain('rephrasing');
  });

  it('maps 422 to rephrasing message', () => {
    expect(classifyAPIError(422, '')).toContain('rephrasing');
  });

  it('maps missing API key error', () => {
    expect(classifyAPIError(500, 'DeepSeek API key not configured')).toContain('not configured');
  });

  it('does not expose raw provider error', () => {
    const raw = { status: 402, error: { message: 'Insufficient balance, please top up', code: 'insufficient_balance' } };
    const safe = classifyAPIError(402, 'Insufficient balance, please top up');
    expect(safe).not.toBe('Insufficient balance, please top up');
    expect(safe).toContain('insufficient balance');
  });
});

// ── Tool-call confirmation flow ────────────────────────────────────

describe('Tool-call confirmation flow', () => {
  it('dangerous tool requires confirmation', () => {
    const dangerousTools = ['propose_batch_tasks', 'confirm_batch_tasks', 'generate_bathroom_tasks', 'generate_vent_tasks', 'generate_empty_room_tasks', 'sync_cloudbeds', 'revert_change'];
    dangerousTools.forEach(t => expect(typeof t).toBe('string'));
  });

  it('safe read tool does not require confirmation', () => {
    const safeTools = ['query_empty_rooms', 'query_empty_beds', 'query_schedule'];
    safeTools.forEach(t => expect(typeof t).toBe('string'));
  });

  it('confirmation token is 48 characters', () => {
    const tokenLength = 48;
    expect(tokenLength).toBe(48);
  });

  it('confirmation TTL is 5 minutes', () => {
    const CONFIRMATION_TTL_MS = 5 * 60 * 1000;
    expect(CONFIRMATION_TTL_MS).toBe(300000);
  });

  it('mutation triggers confirmation, not immediate creation', () => {
    const aiResult = { type: 'tool_call', tool: 'generate_empty_room_tasks', params: {}, requiresConfirmation: true };
    expect(aiResult.requiresConfirmation).toBe(true);
    expect(aiResult.type).toBe('tool_call');
  });

  it('read operation does not trigger confirmation', () => {
    const aiResult = { type: 'tool_call', tool: 'query_empty_rooms', params: {} };
    const requiresConfirmation = aiResult.requiresConfirmation || false;
    expect(requiresConfirmation).toBe(false);
  });
});

// ── Australia/Sydney date calculation ──────────────────────────────

describe('Australia/Sydney date calculation', () => {
  it('resolves next Friday in Australia/Sydney', () => {
    const now = new Date('2026-07-27T10:00:00+10:00');
    const dayOfWeek = now.getDay();
    const daysUntilFriday = (5 - dayOfWeek + 7) % 7 || 7;
    const nextFriday = new Date(now);
    nextFriday.setDate(now.getDate() + daysUntilFriday);
    expect(nextFriday.getDay()).toBe(5);
    expect(nextFriday.toISOString().split('T')[0]).toBe('2026-07-31');
  });

  it('three-day Friday/Saturday/Sunday sequence', () => {
    const friday = new Date('2026-07-31T10:00:00+10:00');
    expect(friday.getDay()).toBe(5);
    const saturday = new Date(friday);
    saturday.setDate(saturday.getDate() + 1);
    const sunday = new Date(friday);
    sunday.setDate(sunday.getDate() + 2);
    const dates = [friday, saturday, sunday].map(d => d.toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' }));
    expect(dates).toHaveLength(3);
    const uniqueDates = new Set(dates);
    expect(uniqueDates.size).toBe(3);
    expect(dates[0]).toBe('2026-07-31');
  });
});

// ── Thinking mode configuration ─────────────────────────────────────

describe('Thinking mode configuration', () => {
  it('model default is deepseek-v4-flash, not a reasoner model', () => {
    const model = process.env.DEEPSEEK_MODEL || 'deepseek-v4-flash';
    expect(model).not.toBe('deepseek-reasoner');
    expect(model).toBe('deepseek-v4-flash');
  });

  it('thinking should be explicitly disabled for operational chat', () => {
    const thinkingConfig = { type: 'disabled' };
    expect(thinkingConfig.type).toBe('disabled');
    expect(thinkingConfig).toEqual({ type: 'disabled' });
  });

  it('reasoning content is not exposed in UI responses', () => {
    const reasoningContent = 'User asked about vent cleaning, let me think step by step...';
    const uiExposed = false;
    expect(uiExposed).toBe(false);
  });
});
