import { prisma } from '../lib/prisma';

export const SOURCES = {
  UI: 'ui',
  CHATBOT: 'chatbot',
  CLOUDBEDS_SYNC: 'cloudbeds_sync',
  SCHEDULER: 'scheduler',
  CRON: 'cron',
  SYSTEM: 'system',
  REVERT: 'revert',
};

export async function createAuditLog({
  entityType = 'task',
  entityId,
  action,
  changedByEmail,
  changedByName = null,
  actorRole = null,
  source = SOURCES.UI,
  summary = null,
  reason = null,
  oldData = null,
  newData = null,
  correlationId = null,
  batchId = null,
  revertedAuditId = null,
}) {
  try {
    await prisma.auditLog.create({
      data: {
        entityType,
        entityId,
        action,
        changedByEmail: changedByEmail || 'system',
        changedByName,
        actorRole,
        source,
        summary,
        reason,
        oldData: oldData ? (typeof oldData === 'string' ? oldData : JSON.stringify(oldData)) : null,
        newData: newData ? (typeof newData === 'string' ? newData : JSON.stringify(newData)) : null,
        correlationId,
        batchId,
        revertedAuditId,
      },
    });
  } catch (err) {
    console.error('[Audit] Failed to create audit log:', err.message);
  }
}

export async function getAuditLogs({
  entityType = null,
  entityId = null,
  entityIds = null,
  changedByEmail = null,
  source = null,
  action = null,
  limit = 100,
  offset = 0,
  startDate = null,
  endDate = null,
}) {
  try {
    const where = {};
    if (entityType) where.entityType = entityType;
    if (entityId) where.entityId = entityId;
    if (entityIds && Array.isArray(entityIds) && entityIds.length > 0) {
      where.entityId = { in: entityIds };
    }
    if (changedByEmail) where.changedByEmail = changedByEmail;
    if (source) where.source = source;
    if (action) where.action = action;
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) where.createdAt.lte = new Date(endDate);
    }

    const logs = await prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      skip: offset,
    });
    return logs;
  } catch (err) {
    console.error('[Audit] Failed to fetch audit logs:', err.message);
    return [];
  }
}

export async function getAuditLogById(id) {
  try {
    return await prisma.auditLog.findUnique({ where: { id } });
  } catch (err) {
    console.error('[Audit] Failed to fetch audit log:', err.message);
    return null;
  }
}

function parseUpdateFromAuditLog(log) {
  try {
    const data = typeof log.newData === 'string' ? JSON.parse(log.newData) : log.newData;
    if (data && data.text) {
      return {
        id: data.id || log.id,
        text: data.text,
        by: data.by || log.changedByName || log.changedByEmail,
        at: data.at || log.createdAt,
      };
    }
  } catch {}
  if (log.summary) {
    return {
      id: log.id,
      text: log.summary,
      by: log.changedByName || log.changedByEmail,
      at: log.createdAt,
    };
  }
  return null;
}

export async function enrichScheduledTasksWithUpdates(tasks) {
  if (!tasks || !tasks.length) return tasks;
  const taskIds = tasks.map((t) => t.id);
  const logs = await getAuditLogs({
    entityType: 'scheduled_task',
    entityIds: taskIds,
    action: 'TASK_UPDATE_ADDED',
    limit: 5000,
  });
  const byTaskId = {};
  for (const log of logs) {
    const update = parseUpdateFromAuditLog(log);
    if (update) {
      if (!byTaskId[log.entityId]) byTaskId[log.entityId] = [];
      byTaskId[log.entityId].push(update);
    }
  }
  return tasks.map((task) => ({
    ...task,
    updates: byTaskId[task.id] || [],
  }));
}
