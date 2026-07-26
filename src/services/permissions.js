const ROLES = ['viewer', 'cleaner', 'manager', 'admin'];

const PERMISSIONS = {
  // ── Read permissions ──────────────────────────────────────────────
  'chat:read': ['viewer', 'cleaner', 'manager', 'admin'],
  'chat:create': ['viewer', 'cleaner', 'manager', 'admin'],
  'tasks:read': ['viewer', 'cleaner', 'manager', 'admin'],
  'tasks:read_own': ['cleaner', 'manager', 'admin'],
  'rooms:read': ['viewer', 'cleaner', 'manager', 'admin'],
  'bathrooms:read': ['viewer', 'cleaner', 'manager', 'admin'],
  'facilities:read': ['viewer', 'cleaner', 'manager', 'admin'],
  'handoffs:read': ['viewer', 'cleaner', 'manager', 'admin'],
  'audit:read': ['manager', 'admin'],
  'schedule:read': ['viewer', 'cleaner', 'manager', 'admin'],
  'operations:summary': ['viewer', 'cleaner', 'manager', 'admin'],
  'uploads:read': ['viewer', 'cleaner', 'manager', 'admin'],

  // ── Write permissions ─────────────────────────────────────────────
  'tasks:create': ['manager', 'admin'],
  'tasks:update': ['cleaner', 'manager', 'admin'],
  'tasks:complete': ['cleaner', 'manager', 'admin'],
  'tasks:reassign': ['manager', 'admin'],
  'tasks:reschedule': ['manager', 'admin'],
  'tasks:batch_create': ['manager', 'admin'],
  'tasks:batch_revert': ['admin'],
  'handoffs:create': ['cleaner', 'manager', 'admin'],
  'handoffs:acknowledge': ['cleaner', 'manager', 'admin'],
  'facilities:create': ['manager', 'admin'],
  'facilities:update': ['manager', 'admin'],
  'revert:execute': ['admin'],

  // ── Elevated permissions ──────────────────────────────────────────
  'chatbot:bulk_generate': ['manager', 'admin'],
  'chatbot:sync_cloudbeds': ['manager', 'admin'],
  'chatbot:create_followup': ['manager', 'admin'],

  // ── Attachment permissions ────────────────────────────────────────
  'attachments:upload': ['viewer', 'cleaner', 'manager', 'admin'],
  'attachments:process': ['viewer', 'cleaner', 'manager', 'admin'],
};

export function getUserRole(user) {
  if (!user) return 'viewer';
  const role = user.role || 'viewer';
  if (role === 'administrator') return 'admin';
  return role;
}

export function hasPermission(user, permission) {
  const role = getUserRole(user);
  const allowed = PERMISSIONS[permission];
  if (!allowed) return false;
  return allowed.includes(role);
}

export function requirePermission(user, permission) {
  if (!hasPermission(user, permission)) {
    throw new Error(`Insufficient permissions: ${permission} requires one of [${PERMISSIONS[permission]?.join(', ') || 'none'}], current role is "${getUserRole(user)}"`);
  }
}

export function isElevatedRole(user) {
  const role = getUserRole(user);
  return role === 'manager' || role === 'admin';
}

export function canMutateBulk(user) {
  return hasPermission(user, 'tasks:batch_create');
}

export function canRevert(user) {
  return hasPermission(user, 'revert:execute');
}

export function canUpdateTask(user, task) {
  if (hasPermission(user, 'tasks:update')) {
    if (getUserRole(user) === 'cleaner' && task.assigneeName) {
      return task.assigneeName === user.name || task.assigneeName === user.email;
    }
    return true;
  }
  return false;
}

export { ROLES, PERMISSIONS };
