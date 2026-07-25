import { prisma } from '../lib/prisma';

const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes
const TOKEN_LENGTH = 48;

function generateToken() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let token = '';
  for (let i = 0; i < TOKEN_LENGTH; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return token;
}

/**
 * Create a server-side confirmation record.
 * The returned token is the only reference the client should receive.
 * Action and params are stored server-side and cannot be tampered with.
 */
export async function createConfirmation({
  conversationId,
  user,
  action,
  params,
  summary,
}) {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

  const record = await prisma.agentConfirmation.create({
    data: {
      conversationId,
      userId: user.id || null,
      userEmail: user.email,
      token,
      action,
      params: JSON.stringify(params),
      summary: summary || `Confirm execution of "${action}"`,
      status: 'pending',
      expiresAt,
    },
  });

  return {
    token: record.token,
    id: record.id,
    expiresAt: record.expiresAt.toISOString(),
    summary: record.summary,
  };
}

/**
 * Validate a confirmation request.
 * The client only sends the token. All parameters are read from the stored record.
 */
export async function validateConfirmation(token, user) {
  const record = await prisma.agentConfirmation.findUnique({ where: { token } });

  if (!record) {
    return { valid: false, error: 'Confirmation not found', record: null };
  }

  if (record.status === 'rejected') {
    return { valid: false, error: 'Confirmation was already rejected', record };
  }

  if (record.status === 'executed') {
    return { valid: false, error: 'This confirmation has already been used', record };
  }

  if (record.status === 'expired' || new Date() > new Date(record.expiresAt)) {
    // Mark as expired
    await prisma.agentConfirmation.update({
      where: { id: record.id },
      data: { status: 'expired' },
    }).catch(() => {});
    return { valid: false, error: 'Confirmation has expired', record: { ...record, status: 'expired' } };
  }

  if (record.userEmail !== user.email) {
    return { valid: false, error: 'Confirmation belongs to a different user', record };
  }

  return { valid: true, record };
}

/**
 * Mark a confirmation as approved (pending execution).
 */
export async function approveConfirmation(token, user) {
  const validation = await validateConfirmation(token, user);
  if (!validation.valid) {
    return validation;
  }

  await prisma.agentConfirmation.update({
    where: { id: validation.record.id },
    data: { status: 'approved' },
  });

  return { valid: true, record: { ...validation.record, status: 'approved' } };
}

/**
 * Execute a previously approved confirmation.
 * Re-checks permissions and entity existence.
 */
export async function executeConfirmation(token, user) {
  const validation = await validateConfirmation(token, user);
  if (!validation.valid) {
    return validation;
  }

  const record = validation.record;

  if (record.status !== 'approved') {
    return { valid: false, error: 'Confirmation must be approved before execution', record };
  }

  const { executeTool, getTool } = await import('./tool-registry');

  // Re-check that the tool still exists
  const tool = getTool(record.action);
  if (!tool) {
    return { valid: false, error: `Tool "${record.action}" no longer exists`, record };
  }

  let params;
  try {
    params = JSON.parse(record.params);
  } catch {
    return { valid: false, error: 'Cannot parse stored parameters', record };
  }

  const result = await executeTool(record.action, params, user, record.summary);

  // Mark as executed
  try {
    await prisma.agentConfirmation.update({
      where: { id: record.id },
      data: {
        status: result.success ? 'executed' : 'rejected',
        executedBy: user.email,
        executedAt: new Date(),
      },
    });
  } catch {
    // Best-effort
  }

  return { valid: true, executed: true, result, record };
}

/**
 * Reject a confirmation.
 */
export async function rejectConfirmation(token, user) {
  const validation = await validateConfirmation(token, user);
  if (!validation.valid && validation.error !== 'Confirmation has expired') {
    return validation;
  }

  await prisma.agentConfirmation.update({
    where: { id: validation.record.id },
    data: { status: 'rejected' },
  });

  return { valid: true, rejected: true };
}

/**
 * Clean up expired confirmations.
 */
export async function cleanupExpiredConfirmations() {
  try {
    await prisma.agentConfirmation.updateMany({
      where: {
        status: { in: ['pending', 'approved'] },
        expiresAt: { lt: new Date() },
      },
      data: { status: 'expired' },
    });
  } catch {
    // Best-effort cleanup
  }
}

export { CONFIRMATION_TTL_MS as CONFIRMATION_TTL };
