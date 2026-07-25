import { describe, it, expect } from 'vitest';
import {
  sanitiseError,
  normaliseAuthError,
  normaliseRegistrationError,
  normaliseApiError,
  isSensitiveContent,
} from '../../src/utils/frontend/errorSanitizer';

describe('sanitiseError', () => {
  it('detects Prisma errors', () => {
    expect(sanitiseError('PrismaClientKnownRequestError')).toBe(true);
    expect(sanitiseError('Invalid `prisma.user.create()` invocation')).toBe(true);
    expect(sanitiseError('Error in prisma.$queryRaw')).toBe(true);
  });

  it('detects Turbopack/Webpack stack traces', () => {
    expect(sanitiseError('Turbopack module: something')).toBe(true);
    expect(sanitiseError('at webpack config')).toBe(true);
  });

  it('detects file-system paths', () => {
    expect(sanitiseError('at Object.<anonymous> (C:\\path\\to\\file.js:123:45)')).toBe(true);
  });

  it('detects database hostnames and connection strings', () => {
    expect(sanitiseError('Connection to neondb.tech failed')).toBe(true);
    expect(sanitiseError('postgresql://user:pass@host/db')).toBe(true);
  });

  it('detects secrets and passwords', () => {
    expect(sanitiseError('DATABASE_URL is invalid')).toBe(true);
    expect(sanitiseError('NEXTAUTH_SECRET mismatch')).toBe(true);
  });

  it('returns false for safe messages', () => {
    expect(sanitiseError('Invalid email or password.')).toBe(false);
    expect(sanitiseError('Failed to sign up.')).toBe(false);
    expect(sanitiseError(null)).toBe(false);
    expect(sanitiseError('')).toBe(false);
    expect(sanitiseError(undefined)).toBe(false);
    expect(sanitiseError(123)).toBe(false);
  });
});

describe('normaliseAuthError', () => {
  it('maps CredentialsSignin to invalid credentials', () => {
    expect(normaliseAuthError('CredentialsSignin')).toBe('Invalid email or password.');
  });

  it('maps Configuration to service unavailable', () => {
    expect(normaliseAuthError('Configuration')).toBe('We could not connect to the service right now. Please try again shortly.');
  });

  it('maps Prisma stack traces to service unavailable', () => {
    expect(normaliseAuthError('PrismaClientInitializationError: Can\'t reach database server at `neondb.tech`')).toBe('We could not connect to the service right now. Please try again shortly.');
  });

  it('maps network errors', () => {
    expect(normaliseAuthError('fetch failed')).toBe('Unable to reach the server. Check your connection and try again.');
  });

  it('returns generic for unknown errors', () => {
    expect(normaliseAuthError('unknown')).toBe('An unexpected error occurred. Please try again.');
    expect(normaliseAuthError(null)).toBe('An unexpected error occurred.');
  });
});

describe('normaliseRegistrationError', () => {
  it('maps Prisma errors to safe message', () => {
    const rawError = 'Prisma error: Unique constraint failed on the fields: (`email`)';
    expect(normaliseRegistrationError(rawError)).toBe('We could not create your account right now. Please try again shortly.');
  });

  it('maps database connection errors to safe message', () => {
    const rawError = 'Error: Can\'t reach database server at `ep-royal-bar-xxx.us-east-2.aws.neon.tech`';
    expect(normaliseRegistrationError(rawError)).toBe('We could not create your account right now. Please try again shortly.');
  });

  it('maps stack traces to safe message', () => {
    const rawError = 'Error at Object.<anonymous> (C:\\Users\\path\\to\\file.js:42:1)\n    at Module._compile (node:internal)';
    expect(normaliseRegistrationError(rawError)).toBe('We could not create your account right now. Please try again shortly.');
  });

  it('passes through safe API messages', () => {
    expect(normaliseRegistrationError('A user with this email address already exists'))
      .toBe('A user with this email address already exists');
    expect(normaliseRegistrationError('Missing required fields'))
      .toBe('Missing required fields');
    expect(normaliseRegistrationError('Invalid email address format'))
      .toBe('Invalid email address format');
    expect(normaliseRegistrationError('Password must be at least 6 characters long'))
      .toBe('Password must be at least 6 characters long');
  });

  it('returns generic for null/undefined', () => {
    expect(normaliseRegistrationError(null)).toBe('An unexpected error occurred.');
    expect(normaliseRegistrationError('')).toBe('An unexpected error occurred.');
  });
});

describe('normaliseApiError', () => {
  it('maps sensitive content to safe message', () => {
    expect(normaliseApiError('prisma migration failed')).toBe('We could not connect to the service right now. Please try again shortly.');
  });

  it('maps network errors', () => {
    expect(normaliseApiError('Failed to fetch')).toBe('Unable to reach the server. Check your connection and try again.');
    expect(normaliseApiError('Network error')).toBe('Unable to reach the server. Check your connection and try again.');
  });

  it('truncates long messages', () => {
    const longMsg = 'x'.repeat(300);
    expect(normaliseApiError(longMsg, 'Default error.')).toBe('Default error.');
  });

  it('returns default message for short unknown errors', () => {
    expect(normaliseApiError('short error', 'Default error.')).toBe('Default error.');
  });

  it('handles null gracefully', () => {
    expect(normaliseApiError(null, 'Default error.')).toBe('Default error.');
  });
});

describe('isSensitiveContent', () => {
  it('returns true for Prisma content', () => {
    expect(isSensitiveContent('prisma:query')).toBe(true);
  });

  it('returns false for safe content', () => {
    expect(isSensitiveContent('Invalid credentials.')).toBe(false);
  });
});
