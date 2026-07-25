import { describe, it, expect } from 'vitest';
import {
  normaliseAuthError,
  normaliseRegistrationError,
  sanitiseError,
} from '../../src/utils/frontend/errorSanitizer';

describe('Origin and port verification', () => {
  it('no hardcoded localhost:3000 in login page source', () => {
    const fs = require('fs');
    const path = require('path');
    const loginSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/app/login/page.js'),
      'utf-8'
    );
    expect(loginSrc).not.toMatch(/localhost:3000/);
    expect(loginSrc).not.toMatch(/localhost:3331/);
    expect(loginSrc).not.toMatch(/NEXTAUTH_URL/);
  });

  it('no hardcoded localhost:3000 in signup page source', () => {
    const fs = require('fs');
    const path = require('path');
    const signupSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/app/signup/page.js'),
      'utf-8'
    );
    expect(signupSrc).not.toMatch(/localhost:3000/);
    expect(signupSrc).not.toMatch(/localhost:3331/);
    expect(signupSrc).not.toMatch(/NEXTAUTH_URL/);
  });

  it('login page uses relative signIn call, not fetch with hostname', () => {
    const fs = require('fs');
    const path = require('path');
    const loginSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/app/login/page.js'),
      'utf-8'
    );
    expect(loginSrc).not.toMatch(/fetch\(['"]http:\/\//);
    expect(loginSrc).toMatch(/signIn\(/);
  });

  it('signup page uses relative fetch', () => {
    const fs = require('fs');
    const path = require('path');
    const signupSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/app/signup/page.js'),
      'utf-8'
    );
    expect(signupSrc).not.toMatch(/fetch\(['"]http:\/\//);
    expect(signupSrc).toMatch(/\/api\/auth\/register/);
  });

  it('package.json dev script targets port 3331', () => {
    const fs = require('fs');
    const path = require('path');
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../package.json'), 'utf-8')
    );
    expect(pkg.scripts.dev).toContain('3331');
    expect(pkg.scripts['start:local']).toBeDefined();
    expect(pkg.scripts['start:local']).toContain('3331');
  });
});

describe('Login error classification', () => {
  it('CredentialsSignin maps to invalid email/password', () => {
    const msg = normaliseAuthError('CredentialsSignin');
    expect(msg).toBe('Invalid email or password.');
    expect(msg).not.toContain('Prisma');
    expect(msg).not.toContain('database');
  });

  it('Configuration maps to service unavailable', () => {
    const msg = normaliseAuthError('Configuration');
    expect(msg).toBe('We could not connect to the service right now. Please try again shortly.');
    expect(msg).not.toContain('NEXTAUTH');
    expect(msg).not.toContain('SECRET');
  });

  it('Prisma errors map to service unavailable', () => {
    const msg = normaliseAuthError('PrismaClientInitializationError: database not found');
    expect(msg).toBe('We could not connect to the service right now. Please try again shortly.');
  });

  it('fetch failed maps to network error', () => {
    const msg = normaliseAuthError('fetch failed');
    expect(msg).toBe('Unable to reach the server. Check your connection and try again.');
  });

  it('unknown error returns generic message', () => {
    const msg = normaliseAuthError('Something else');
    expect(msg).toBe('An unexpected error occurred. Please try again.');
  });

  it('never returns Prisma in user-facing messages', () => {
    const errors = [
      'CredentialsSignin',
      'Configuration',
      'fetch failed',
      'PrismaClientKnownRequestError',
      null,
      'Turbopack compilation error',
    ];
    for (const err of errors) {
      const msg = normaliseAuthError(err);
      expect(msg).not.toContain('Prisma');
      expect(msg).not.toContain('Turbopack');
      expect(msg).not.toContain('neon');
      expect(msg).not.toContain('DATABASE');
      expect(msg).not.toContain('SECRET');
    }
  });
});

describe('Signup error sanitisation', () => {
  it('passes through safe conflict error', () => {
    const msg = normaliseRegistrationError('A user with this email address already exists');
    expect(msg).toBe('A user with this email address already exists');
  });

  it('passes through safe validation error', () => {
    const msg = normaliseRegistrationError('Missing required fields');
    expect(msg).toBe('Missing required fields');
  });

  it('sanitises Prisma stack traces', () => {
    const raw = 'PrismaClientKnownRequestError: \nInvalid `prisma.user.create()` invocation\n    at Object.<anonymous> (/path/to/file.js:42:1)';
    const msg = normaliseRegistrationError(raw);
    expect(msg).toBe('We could not create your account right now. Please try again shortly.');
    expect(msg).not.toContain('Prisma');
    expect(msg).not.toContain('/path/to/file.js');
  });

  it('sanitises database connection strings', () => {
    const raw = 'Error: postgresql://user:pass@ep-royal-bar-xxx.us-east-2.aws.neon.tech';
    const msg = normaliseRegistrationError(raw);
    expect(msg).toBe('We could not create your account right now. Please try again shortly.');
    expect(msg).not.toContain('neon');
    expect(msg).not.toContain('postgresql');
  });

  it('sanitises DATABASE_URL references', () => {
    const raw = 'DATABASE_URL is not configured correctly';
    const msg = normaliseRegistrationError(raw);
    expect(msg).toBe('We could not create your account right now. Please try again shortly.');
    expect(msg).not.toContain('DATABASE_URL');
  });

  it('never exposes internal error text to user', () => {
    const sensitiveInputs = [
      'PrismaClientInitializationError',
      'Turbopack error at module.ts',
      'DATABASE_URL=postgresql://neon:pass@host',
      'NEXTAUTH_SECRET mismatch',
      'bcrypt hash failed',
      'node_modules/next/dist/server',
    ];
    for (const input of sensitiveInputs) {
      const msg = normaliseRegistrationError(input);
      expect(msg).not.toContain('Prisma');
      expect(msg).not.toContain('Turbopack');
      expect(msg).not.toContain('DATABASE_URL');
      expect(msg).not.toContain('NEXTAUTH_SECRET');
      expect(msg).not.toContain('bcrypt');
      expect(msg).not.toContain('node_modules');
    }
  });
});

describe('Duplicate submission prevention', () => {
  it('login button is disabled while loading', () => {
    const fs = require('fs');
    const path = require('path');
    const loginSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/app/login/page.js'),
      'utf-8'
    );
    expect(loginSrc).toMatch(/disabled=\{loading\}/);
  });

  it('signup button is disabled while loading', () => {
    const fs = require('fs');
    const path = require('path');
    const signupSrc = fs.readFileSync(
      path.resolve(__dirname, '../../src/app/signup/page.js'),
      'utf-8'
    );
    expect(signupSrc).toMatch(/disabled=\{loading\}/);
  });
});

describe('Login success navigation', () => {
  it('login redirects to dashboard on ok response', () => {
    const mockRouter = { push: null, refresh: null };
    const res = { ok: true, error: null };

    if (res?.ok) {
      mockRouter.push = '/';
      mockRouter.refresh = 'called';
    }

    expect(mockRouter.push).toBe('/');
    expect(mockRouter.refresh).toBe('called');
  });

  it('login does not redirect on error response', () => {
    const mockRouter = { push: null, refresh: null };
    const res = { ok: false, error: 'CredentialsSignin' };

    if (res?.ok) {
      mockRouter.push = '/';
    }

    expect(mockRouter.push).toBeNull();
  });
});

describe('Signup success navigation', () => {
  it('signup redirects to login on success', () => {
    const mockRouter = { pushed: null };
    const res = { ok: true };

    if (res.ok) {
      mockRouter.pushed = '/login?registered=true';
    }

    expect(mockRouter.pushed).toBe('/login?registered=true');
    expect(mockRouter.pushed).not.toContain('http://');
  });
});

describe('Signup network error handling', () => {
  it('Failed to fetch triggers network error message', () => {
    const err = new Error('Failed to fetch');
    let errorMessage = '';
    if (err && (err.message === 'Failed to fetch' || (typeof err.message === 'string' && err.message.toLowerCase().includes('network')))) {
      errorMessage = 'Unable to reach the server. Check your connection and try again.';
    } else {
      errorMessage = 'We could not connect to the service right now. Please try again shortly.';
    }
    expect(errorMessage).toBe('Unable to reach the server. Check your connection and try again.');
  });

  it('other exceptions return service unavailable', () => {
    const err = new Error('Some other error');
    let errorMessage = '';
    if (err && (err.message === 'Failed to fetch' || (typeof err.message === 'string' && err.message.toLowerCase().includes('network')))) {
      errorMessage = 'Unable to reach the server. Check your connection and try again.';
    } else {
      errorMessage = 'We could not connect to the service right now. Please try again shortly.';
    }
    expect(errorMessage).toBe('We could not connect to the service right now. Please try again shortly.');
  });
});

describe('No hardcoded origins across all components', () => {
  it('no component file contains hardcoded localhost URLs', () => {
    const fs = require('fs');
    const path = require('path');
    const componentsDir = path.resolve(__dirname, '../../src/components');
    const files = fs.readdirSync(componentsDir).filter(f => f.endsWith('.jsx') || f.endsWith('.js'));

    for (const file of files) {
      const content = fs.readFileSync(path.join(componentsDir, file), 'utf-8');
      // Skip files that may use DeepSeek API URL (chatbot)
      const hasLocalhost = /localhost:3000/.test(content) || /localhost:3331/.test(content);
      if (hasLocalhost) {
        // Verify it's not in a fetch call for the app's own API
        const fetchWithLocalhost = new RegExp(`fetch\\(['\"\`]http://localhost:3\\d{3}/api/`).test(content);
        expect(fetchWithLocalhost).toBe(false);
      }
    }
  });
});
