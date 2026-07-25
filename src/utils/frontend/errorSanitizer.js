const SENSITIVE_PATTERNS = [
  /prisma\w*:/i,
  /prisma\w*error/i,
  /prisma\./i,
  /prisma\w+\./i,
  /\.prisma/i,
  /prisma/i,
  /migration\s/i,
  /Turbopack/i,
  /webpack/i,
  /at\s+\S+\s+\((\S+:\d+:\d+)\)/g,
  /neondb\.tech/i,
  /neon\./i,
  /postgres\w*:\/\//i,
  /DATABASE_URL/i,
  /NEXTAUTH/i,
  /SECRET/i,
  /bcrypt/i,
  /crypt\(/i,
  /root:\w+/i,
  /at\s+\S+\n/g,
  /node_modules/i,
];

export function sanitiseError(raw) {
  if (!raw || typeof raw !== 'string') return false;
  return SENSITIVE_PATTERNS.some((p) => p.test(raw));
}

export function normaliseAuthError(err) {
  if (!err) return 'An unexpected error occurred.';
  if (err === 'CredentialsSignin') return 'Invalid email or password.';
  if (err === 'Configuration') return 'We could not connect to the service right now. Please try again shortly.';
  if (typeof err === 'string' && sanitiseError(err)) {
    return 'We could not connect to the service right now. Please try again shortly.';
  }
  if (err === 'fetch failed' || (typeof err === 'string' && err.toLowerCase().includes('network'))) {
    return 'Unable to reach the server. Check your connection and try again.';
  }
  return 'An unexpected error occurred. Please try again.';
}

export function normaliseRegistrationError(rawError) {
  if (!rawError) return 'An unexpected error occurred.';
  const msg = typeof rawError === 'string' ? rawError : (rawError.message || String(rawError));

  if (sanitiseError(msg)) {
    return 'We could not create your account right now. Please try again shortly.';
  }

  if (msg.length < 300 && !msg.includes('\n')) {
    return msg;
  }

  return 'We could not create your account right now. Please try again shortly.';
}

export function normaliseApiError(error, defaultMsg = 'An error occurred. Please try again.') {
  if (!error) return defaultMsg;
  const msg = typeof error === 'string' ? error : (error.message || String(error));

  if (sanitiseError(msg)) {
    return 'We could not connect to the service right now. Please try again shortly.';
  }

  if (msg.toLowerCase().includes('network') || msg === 'Failed to fetch') {
    return 'Unable to reach the server. Check your connection and try again.';
  }

  if (msg.length > 200 || msg.includes('\\n') || msg.includes('    at ')) {
    return defaultMsg;
  }

  return defaultMsg;
}

export function isSensitiveContent(text) {
  return sanitiseError(text);
}
