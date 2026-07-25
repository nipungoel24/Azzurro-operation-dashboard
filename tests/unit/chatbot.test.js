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
