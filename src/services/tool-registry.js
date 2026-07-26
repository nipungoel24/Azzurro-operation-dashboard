import { z } from 'zod';
import { hasPermission, requirePermission } from './permissions';

/**
 * Controlled agent tool registry.
 *
 * Every tool has:
 *  - name: unique identifier
 *  - description: what it does (for the LLM)
 *  - schema: Zod schema for parameter validation
 *  - permission: required permission key
 *  - dangerous: whether it requires explicit confirmation
 *  - handler: async function(user, params) => { result, message }
 *
 * The LLM must never be given:
 *  - raw SQL queries
 *  - shell commands
 *  - arbitrary JS execution
 *  - unrestricted HTTP requests
 *  - filesystem operations
 */

const TOOLS = {};

export function registerTool(config) {
  if (TOOLS[config.name]) {
    throw new Error(`Tool "${config.name}" already registered`);
  }
  TOOLS[config.name] = config;
  return config;
}

export function getTool(name) {
  return TOOLS[name] || null;
}

export function getToolNames() {
  return Object.keys(TOOLS);
}

export function getToolSchemasForLLM() {
  return Object.values(TOOLS).map(t => ({
    name: t.name,
    description: t.description,
  }));
}

export async function executeTool(name, params, user, summaryMessage = null) {
  const tool = getTool(name);
  if (!tool) {
    return { success: false, error: `Unknown tool: ${name}` };
  }

  requirePermission(user, tool.permission);

  // Validate params
  if (tool.schema) {
    try {
      tool.schema.parse(params || {});
    } catch (err) {
      const messages = err.issues?.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') || err.message;
      return { success: false, error: `Parameter validation failed: ${messages}` };
    }
  }

  try {
    const result = await tool.handler(user, params, summaryMessage);
    return { success: true, ...result };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export function isDangerousTool(name) {
  const tool = getTool(name);
  return tool?.dangerous === true;
}

// ═══════════════════════════════════════════════════════════════════════
// Register all tools
// ═══════════════════════════════════════════════════════════════════════

// ── Read tools ────────────────────────────────────────────────────────

registerTool({
  name: 'query_properties',
  description: 'Query hotel properties. Params: {name (optional)}',
  schema: z.object({ name: z.string().optional() }),
  permission: 'tasks:read',
  dangerous: false,
  async handler(user, params) {
    const { prisma } = await import('@/lib/prisma');
    const where = {};
    if (params.name) where.name = { contains: params.name };
    const properties = await prisma.property.findMany({ where, orderBy: { name: 'asc' } });
    return { message: `Found ${properties.length} properties.`, result: { properties, count: properties.length } };
  },
});

registerTool({
  name: 'query_rooms',
  description: 'Query rooms. Params: {propertyCode (optional), verificationStatus (optional)}',
  schema: z.object({
    propertyCode: z.string().optional(),
    verificationStatus: z.string().optional(),
  }),
  permission: 'rooms:read',
  dangerous: false,
  async handler(user, params) {
    const { prisma } = await import('@/lib/prisma');
    const where = {};
    if (params.propertyCode) where.propertyCode = params.propertyCode;
    if (params.verificationStatus) where.verificationStatus = params.verificationStatus;
    const rooms = await prisma.room.findMany({ where, orderBy: [{ propertyCode: 'asc' }, { roomNumber: 'asc' }], take: 200 });
    return { message: `Found ${rooms.length} rooms.`, result: { rooms, count: rooms.length } };
  },
});

registerTool({
  name: 'query_bathrooms',
  description: 'Query bathroom inventory. Params: {propertyCode (optional), bathroomType (optional)}',
  schema: z.object({
    propertyCode: z.string().optional(),
    bathroomType: z.string().optional(),
  }),
  permission: 'bathrooms:read',
  dangerous: false,
  async handler(user, params) {
    const { prisma } = await import('@/lib/prisma');
    const where = { type: 'bathroom' };
    if (params.propertyCode) where.propertyCode = params.propertyCode;
    if (params.bathroomType) where.bathroomType = params.bathroomType;
    const bathrooms = await prisma.facility.findMany({ where, orderBy: [{ propertyCode: 'asc' }, { name: 'asc' }] });
    return { message: `Found ${bathrooms.length} bathrooms.`, result: { bathrooms, count: bathrooms.length } };
  },
});

registerTool({
  name: 'query_facilities',
  description: 'Query facilities. Params: {propertyId (optional), type (optional)}',
  schema: z.object({
    propertyId: z.string().optional(),
    type: z.string().optional(),
  }),
  permission: 'facilities:read',
  dangerous: false,
  async handler(user, params) {
    const { getFacilities } = await import('./facilities');
    const facilities = await getFacilities({ propertyId: params.propertyId || null, type: params.type || null });
    return { message: `Found ${facilities.length} facilities.`, result: { facilities, count: facilities.length } };
  },
});

registerTool({
  name: 'query_empty_rooms',
  description: 'Get current empty rooms. Params: {propertyName (optional)}',
  schema: z.object({ propertyName: z.string().optional() }),
  permission: 'rooms:read',
  dangerous: false,
  async handler(user, params) {
    const { fetchEmptyRooms } = await import('./cloudbeds');
    const today = new Date().toISOString().split('T')[0];
    let result = await fetchEmptyRooms(today);
    if (params.propertyName) result = result.filter(r => r.propertyName === params.propertyName);
    const total = result.reduce((s, p) => s + (p.emptyRooms?.length || 0), 0);
    const compact = result.map(p => ({
      propertyName: p.propertyName,
      capacity: p.capacity,
      occupiedBeds: p.occupiedBeds,
      bedsLeft: p.bedsLeft,
      occupancy: p.occupancy,
      emptyRooms: (p.emptyRooms || []).map(r => ({
        roomName: r.roomName,
        roomTypeName: r.roomTypeName,
        roomCapacity: r.roomCapacity,
        emptyBedCount: r.emptyBedCount,
        totalBeds: r.totalBeds,
      })),
      fullyEmptyRooms: (p.fullyEmptyRooms || []).map(r => ({
        roomName: r.roomName,
        roomTypeName: r.roomTypeName,
        roomCapacity: r.roomCapacity,
        emptyBedCount: r.emptyBedCount,
      })),
      roomsWithVacancies: (p.roomsWithVacancies || []).map(r => ({
        roomName: r.roomName,
        roomTypeName: r.roomTypeName,
        roomCapacity: r.roomCapacity,
        emptyBedCount: r.emptyBedCount,
        totalBeds: r.totalBeds,
      })),
    }));
    return { message: `Found ${total} empty rooms across ${result.length} properties.`, result: { properties: compact, totalRooms: total } };
  },
});

registerTool({
  name: 'query_empty_beds',
  description: 'Query empty beds. Params: {propertyName (optional)}',
  schema: z.object({ propertyName: z.string().optional() }),
  permission: 'rooms:read',
  dangerous: false,
  async handler(user, params) {
    const { fetchEmptyRooms } = await import('./cloudbeds');
    const today = new Date().toISOString().split('T')[0];
    let result = await fetchEmptyRooms(today);
    if (params.propertyName) result = result.filter(r => r.propertyName === params.propertyName);
    const totalBeds = result.reduce((s, p) => s + (p.emptyRooms?.reduce((bs, r) => bs + (r.availableBeds || 0), 0) || 0), 0);
    return { message: `Found ${totalBeds} empty beds.`, result: { properties: result, totalBeds } };
  },
});

registerTool({
  name: 'query_schedule',
  description: 'Get scheduled tasks. Params: {propertyName (optional), status (optional), assigneeName (optional), date (optional), category (optional), limit (optional)}',
  schema: z.object({
    propertyName: z.string().optional(),
    status: z.string().optional(),
    assigneeName: z.string().optional(),
    date: z.string().optional(),
    category: z.string().optional(),
    limit: z.number().int().positive().max(500).optional(),
  }),
  permission: 'schedule:read',
  dangerous: false,
  async handler(user, params) {
    const { getScheduledTasks } = await import('./scheduling');
    const tasks = await getScheduledTasks({
      propertyName: params.propertyName,
      status: params.status,
      assigneeName: params.assigneeName,
      category: params.category,
      startDate: params.date || null,
      limit: params.limit || 50,
    });
    return { message: `Found ${tasks.length} tasks.`, result: { tasks, count: tasks.length } };
  },
});

registerTool({
  name: 'query_overdue_tasks',
  description: 'Get overdue tasks. Params: {propertyName (optional)}',
  schema: z.object({ propertyName: z.string().optional() }),
  permission: 'schedule:read',
  dangerous: false,
  async handler(user, params) {
    const { prisma } = await import('@/lib/prisma');
    const where = { status: 'overdue' };
    if (params.propertyName) where.propertyName = params.propertyName;
    const tasks = await prisma.scheduledTask.findMany({ where, orderBy: { scheduledStart: 'asc' } });
    return { message: `Found ${tasks.length} overdue tasks.`, result: { tasks, count: tasks.length } };
  },
});

registerTool({
  name: 'query_incomplete_tasks',
  description: 'Get tasks marked incomplete. Params: {propertyName (optional), date (optional), assigneeName (optional)}',
  schema: z.object({
    propertyName: z.string().optional(),
    date: z.string().optional(),
    assigneeName: z.string().optional(),
  }),
  permission: 'schedule:read',
  dangerous: false,
  async handler(user, params) {
    const { prisma } = await import('@/lib/prisma');
    const where = { status: 'incomplete' };
    if (params.propertyName) where.propertyName = params.propertyName;
    if (params.assigneeName) where.assigneeName = params.assigneeName;
    if (params.date) where.scheduledStart = params.date;
    const tasks = await prisma.scheduledTask.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 100 });
    return { message: `Found ${tasks.length} incomplete tasks.`, result: { tasks, count: tasks.length } };
  },
});

registerTool({
  name: 'query_handoffs',
  description: 'Get shift handoffs. Params: {propertyName (optional), shiftTo (optional), acknowledged (optional)}',
  schema: z.object({
    propertyName: z.string().optional(),
    shiftTo: z.string().optional(),
    acknowledged: z.boolean().optional(),
  }),
  permission: 'handoffs:read',
  dangerous: false,
  async handler(user, params) {
    const { getHandoffs } = await import('./handoffs');
    const handoffs = await getHandoffs({
      propertyName: params.propertyName || null,
      shiftTo: params.shiftTo || null,
      acknowledged: params.acknowledged != null ? params.acknowledged : null,
    });
    return { message: `Found ${handoffs.length} handoffs.`, result: { handoffs, count: handoffs.length } };
  },
});

registerTool({
  name: 'query_history',
  description: 'Query audit/activity history. Params: {entityType (optional), entityId (optional), limit (optional)}',
  schema: z.object({
    entityType: z.string().optional(),
    entityId: z.string().optional(),
    limit: z.number().int().positive().max(500).optional(),
  }),
  permission: 'audit:read',
  dangerous: false,
  async handler(user, params) {
    const { getAuditLogs } = await import('./audit');
    const logs = await getAuditLogs({
      entityType: params.entityType || null,
      entityId: params.entityId || null,
      limit: params.limit || 50,
    });
    return { message: `Found ${logs.length} audit entries.`, result: { logs, count: logs.length } };
  },
});

registerTool({
  name: 'query_operations_summary',
  description: 'Get operational summary across properties.',
  schema: z.object({}),
  permission: 'operations:summary',
  dangerous: false,
  async handler(user) {
    const { prisma } = await import('@/lib/prisma');
    const [tasks, properties, bathrooms, incomplete, overdue, completed] = await Promise.all([
      prisma.scheduledTask.count(),
      prisma.property.count(),
      prisma.facility.count({ where: { type: 'bathroom' } }),
      prisma.scheduledTask.count({ where: { status: 'incomplete' } }),
      prisma.scheduledTask.count({ where: { status: 'overdue' } }),
      prisma.scheduledTask.count({ where: { status: 'completed' } }),
    ]);
    return {
      message: `Operations summary: ${tasks} total tasks, ${properties} properties, ${bathrooms} bathrooms.`,
      result: { totalTasks: tasks, properties, bathrooms, incomplete, overdue, completed },
    };
  },
});

registerTool({
  name: 'read_uploaded_file',
  description: 'Read an uploaded structured file. Params: {attachmentId}',
  schema: z.object({ attachmentId: z.string().min(1) }),
  permission: 'uploads:read',
  dangerous: false,
  async handler(user, params) {
    const { prisma } = await import('@/lib/prisma');
    const attachment = await prisma.chatAttachment.findUnique({ where: { id: params.attachmentId } });
    if (!attachment) throw new Error('Attachment not found');
    if (attachment.status !== 'processed') throw new Error('Attachment is not ready for reading');
    return {
      message: `File "${attachment.originalName}" (${attachment.mimeType}) loaded.`,
      result: {
        fileName: attachment.originalName,
        mimeType: attachment.mimeType,
        extractedText: attachment.extractedText?.slice(0, 10000) || null,
        extractedMeta: attachment.extractedMeta ? JSON.parse(attachment.extractedMeta) : null,
      },
    };
  },
});

registerTool({
  name: 'preview_file_tasks',
  description: 'Preview proposed tasks from an uploaded structured file. Params: {attachmentId}',
  schema: z.object({ attachmentId: z.string().min(1) }),
  permission: 'uploads:read',
  dangerous: false,
  async handler(user, params) {
    const { prisma } = await import('@/lib/prisma');
    const attachment = await prisma.chatAttachment.findUnique({ where: { id: params.attachmentId } });
    if (!attachment) throw new Error('Attachment not found');
    if (attachment.status !== 'processed') throw new Error('Attachment is not ready');
    if (!attachment.extractedText) throw new Error('No extractable content');
    return {
      message: 'File preview is available. Use the detailed preview to understand the content.',
      result: {
        attachmentId: attachment.id,
        fileName: attachment.originalName,
        preview: attachment.previewData ? JSON.parse(attachment.previewData) : null,
      },
    };
  },
});

// ── Mutation tools ────────────────────────────────────────────────────

registerTool({
  name: 'create_task',
  description: 'Create a scheduled task. Params: {title, category (optional), propertyName (optional), assigneeName (optional), scheduledStart (optional), shift (optional), description (optional), priority (optional)}',
  schema: z.object({
    title: z.string().min(1).max(500),
    category: z.string().optional(),
    propertyName: z.string().optional(),
    assigneeName: z.string().optional(),
    scheduledStart: z.string().optional(),
    shift: z.string().optional(),
    description: z.string().optional(),
    priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  }),
  permission: 'tasks:create',
  dangerous: false,
  async handler(user, params) {
    const { createScheduledTask } = await import('./scheduling');
    const task = await createScheduledTask({
      ...params,
      generatedSource: 'chatbot',
    }, { email: user.email, name: user.name || user.email });
    return { message: `Task "${task.title}" created.`, result: { task } };
  },
});

registerTool({
  name: 'propose_batch_tasks',
  description: 'Propose a batch of tasks from an uploaded file. Params: {attachmentId, columnMapping (JSON mapping of file columns to task fields)}',
  schema: z.object({
    attachmentId: z.string().min(1),
    columnMapping: z.record(z.string()).optional(),
  }),
  permission: 'tasks:batch_create',
  dangerous: true,
  async handler(user, params) {
    const { prisma } = await import('@/lib/prisma');
    const { proposeTasksFromRows } = await import('./attachments');

    const attachment = await prisma.chatAttachment.findUnique({ where: { id: params.attachmentId } });
    if (!attachment) throw new Error('Attachment not found');
    if (attachment.status !== 'processed') throw new Error('Attachment is not ready');

    let rows = [];
    let headers = [];
    try {
      const meta = attachment.extractedMeta ? JSON.parse(attachment.extractedMeta) : {};
      headers = meta.headers || [];
      if (attachment.extractedText) {
        rows = JSON.parse(attachment.extractedText);
      }
    } catch {
      throw new Error('Could not read attachment content for task proposal');
    }

    if (!rows.length) throw new Error('No data rows found');

    // Use provided mapping or auto-detect
    let columnMapping = params.columnMapping || {};
    if (!Object.keys(columnMapping).length) {
      const { mapColumnsToTaskFields } = await import('./attachments');
      const mappingResult = mapColumnsToTaskFields(headers);
      columnMapping = mappingResult.mapping;
    }

    const proposal = proposeTasksFromRows(rows, columnMapping, headers);

    return {
      message: `Proposed ${proposal.summary.proposed} tasks from ${proposal.summary.total} rows (${proposal.summary.skipped} skipped).`,
      result: {
        proposed: proposal.proposed.slice(0, 50),
        summary: proposal.summary,
        warnings: proposal.warnings,
        skipped: proposal.skipped.slice(0, 20),
        columnMapping,
        attachmentId: params.attachmentId,
      },
      requiresConfirmation: true,
      confirmSummary: `Create ${proposal.summary.proposed} tasks from file?`,
    };
  },
});

registerTool({
  name: 'confirm_batch_tasks',
  description: 'Confirm and execute a batch of proposed tasks. Params: {attachmentId, tasks (array of task objects)}',
  schema: z.object({
    attachmentId: z.string().min(1),
    tasks: z.array(z.object({
      title: z.string().min(1).max(500),
      category: z.string().optional(),
      propertyName: z.string().optional(),
      assigneeName: z.string().optional(),
      scheduledStart: z.string().optional(),
      shift: z.string().optional(),
      description: z.string().optional(),
      priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
      roomId: z.string().optional(),
      facilityId: z.string().optional(),
    })).min(1).max(200),
  }),
  permission: 'tasks:batch_create',
  dangerous: true,
  async handler(user, params) {
    const { createScheduledTask } = await import('./scheduling');
    const { createAuditLog, SOURCES } = await import('./audit');
    const batchId = `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    const results = [];
    for (const taskData of params.tasks) {
      try {
        const task = await createScheduledTask({
          ...taskData,
          generatedSource: 'chatbot_batch',
          priority: taskData.priority || 'medium',
        }, { email: user.email, name: user.name || user.email });
        results.push({ status: 'success', id: task.id, title: task.title });
      } catch (err) {
        results.push({ status: 'failed', title: taskData.title, error: err.message });
      }
    }

    await createAuditLog({
      entityType: 'batch', entityId: batchId, action: 'BATCH_CREATE',
      changedByEmail: user.email, changedByName: user.name || user.email,
      source: SOURCES.CHATBOT, summary: `Batch created ${results.filter(r => r.status === 'success').length}/${results.length} tasks from file ${params.attachmentId}`,
      batchId, newData: JSON.stringify(results),
    });

    const succeeded = results.filter(r => r.status === 'success').length;
    const failed = results.filter(r => r.status === 'failed').length;
    return {
      message: `Batch complete: ${succeeded} created, ${failed} failed.`,
      result: { results, batchId, succeeded, failed },
    };
  },
});

registerTool({
  name: 'update_task',
  description: 'Update a task. Params: {id, status (optional), assigneeName (optional), scheduledStart (optional), notes (optional)}',
  schema: z.object({
    id: z.string().min(1),
    status: z.string().optional(),
    assigneeName: z.string().optional(),
    scheduledStart: z.string().optional(),
    notes: z.string().optional(),
  }),
  permission: 'tasks:update',
  dangerous: false,
  async handler(user, params) {
    const { updateScheduledTask } = await import('./scheduling');
    const task = await updateScheduledTask(params.id, {
      status: params.status || undefined,
      assigneeName: params.assigneeName || undefined,
      scheduledStart: params.scheduledStart || undefined,
    }, { email: user.email, name: user.name || user.email });
    return { message: 'Task updated successfully.', result: { task } };
  },
});

registerTool({
  name: 'complete_task',
  description: 'Mark task complete. Params: {id, completionNotes (optional)}',
  schema: z.object({
    id: z.string().min(1),
    completionNotes: z.string().optional(),
  }),
  permission: 'tasks:complete',
  dangerous: false,
  async handler(user, params) {
    const { markTaskComplete } = await import('./scheduling');
    const task = await markTaskComplete(params.id, params.completionNotes || null, {
      email: user.email, name: user.name || user.email,
    });
    return { message: 'Task marked as completed.', result: { task } };
  },
});

registerTool({
  name: 'mark_incomplete',
  description: 'Mark task incomplete. Params: {id, reason (optional)}',
  schema: z.object({
    id: z.string().min(1),
    reason: z.string().optional(),
  }),
  permission: 'tasks:update',
  dangerous: false,
  async handler(user, params) {
    const { markTaskIncomplete } = await import('./scheduling');
    const task = await markTaskIncomplete(params.id, params.reason || null, {
      email: user.email, name: user.name || user.email,
    });
    return { message: 'Task marked as incomplete.', result: { task } };
  },
});

registerTool({
  name: 'reassign_task',
  description: 'Reassign a task. Params: {id, assigneeName}',
  schema: z.object({
    id: z.string().min(1),
    assigneeName: z.string().min(1),
  }),
  permission: 'tasks:reassign',
  dangerous: false,
  async handler(user, params) {
    const { reassignTask } = await import('./scheduling');
    const task = await reassignTask(params.id, params.assigneeName, {
      email: user.email, name: user.name || user.email,
    });
    return { message: `Task reassigned to ${params.assigneeName}.`, result: { task } };
  },
});

registerTool({
  name: 'reschedule_task',
  description: 'Reschedule a task. Params: {id, scheduledStart (optional), shift (optional)}',
  schema: z.object({
    id: z.string().min(1),
    scheduledStart: z.string().optional(),
    shift: z.string().optional(),
  }),
  permission: 'tasks:reschedule',
  dangerous: false,
  async handler(user, params) {
    const { updateScheduledTask } = await import('./scheduling');
    const task = await updateScheduledTask(params.id, {
      scheduledStart: params.scheduledStart || null,
      shift: params.shift || null,
    }, { email: user.email, name: user.name || user.email });
    return { message: 'Task rescheduled.', result: { task } };
  },
});

registerTool({
  name: 'create_handoff',
  description: 'Create a shift handoff. Params: {propertyName (optional), shiftFrom (optional), shiftTo (optional), notes (optional), taskIds (optional)}',
  schema: z.object({
    propertyName: z.string().optional(),
    shiftFrom: z.string().optional(),
    shiftTo: z.string().optional(),
    notes: z.string().optional(),
    taskIds: z.array(z.string()).optional(),
  }),
  permission: 'handoffs:create',
  dangerous: false,
  async handler(user, params) {
    const { createHandoff } = await import('./handoffs');
    const handoff = await createHandoff(params, { email: user.email, name: user.name || user.email });
    return { message: `Handoff created: ${params.shiftFrom || '?'} -> ${params.shiftTo || '?'}.`, result: { handoff } };
  },
});

registerTool({
  name: 'acknowledge_handoff',
  description: 'Acknowledge a shift handoff. Params: {id}',
  schema: z.object({ id: z.string().min(1) }),
  permission: 'handoffs:acknowledge',
  dangerous: false,
  async handler(user, params) {
    const { acknowledgeHandoff } = await import('./handoffs');
    await acknowledgeHandoff(params.id, { email: user.email, name: user.name || user.email });
    return { message: 'Handoff acknowledged.', result: {} };
  },
});

registerTool({
  name: 'create_follow_up',
  description: 'Create a follow-up shift for incomplete task. Params: {taskId, assignedTo (optional), shiftHours (optional)}',
  schema: z.object({
    taskId: z.string().min(1),
    assignedTo: z.string().optional(),
    shiftHours: z.number().positive().optional(),
    followUpDate: z.string().optional(),
  }),
  permission: 'chatbot:create_followup',
  dangerous: false,
  async handler(user, params) {
    const { createFollowUpShift } = await import('./scheduling');
    const result = await createFollowUpShift(params.taskId,
      { email: user.email, name: user.name || user.email },
      { assignedTo: params.assignedTo || 'Brema', shiftHours: params.shiftHours || 5, followUpDate: params.followUpDate || null }
    );
    return { message: `Follow-up shift created for ${params.assignedTo || 'Brema'}.`, result };
  },
});

registerTool({
  name: 'generate_bathroom_tasks',
  description: 'Generate bathroom deep clean rotation tasks. Params: {propertyCode (optional), dateStr (optional), bathroomsPerCleaner (optional)}',
  schema: z.object({
    propertyCode: z.string().optional(),
    dateStr: z.string().optional(),
    bathroomsPerCleaner: z.number().int().positive().optional(),
  }),
  permission: 'chatbot:bulk_generate',
  dangerous: true,
  async handler(user, params) {
    const { generateBathroomDeepCleanTasks } = await import('./scheduling');
    const output = await generateBathroomDeepCleanTasks(
      { email: user.email, name: user.name || user.email },
      { propertyCode: params.propertyCode || null, dateStr: params.dateStr || null, bathroomsPerCleaner: params.bathroomsPerCleaner || 1 }
    );
    return {
      message: `Generated ${output.tasks?.length || 0} bathroom deep clean tasks${output.skippedEnsuite ? ` (${output.skippedEnsuite} ensuite skipped)` : ''}.`,
      result: output,
    };
  },
});

registerTool({
  name: 'generate_vent_tasks',
  description: 'Generate vent cleaning schedule. Params: {propertyCode (optional), daysOfWeek (optional), bathroomsPerSession (optional)}',
  schema: z.object({
    propertyCode: z.string().optional(),
    daysOfWeek: z.array(z.string()).optional(),
    bathroomsPerSession: z.number().int().positive().optional(),
    weeksAhead: z.number().int().positive().optional(),
  }),
  permission: 'chatbot:bulk_generate',
  dangerous: true,
  async handler(user, params) {
    const { generateVentCleaningTasks } = await import('./scheduling');
    const tasks = await generateVentCleaningTasks(
      { email: user.email, name: user.name || user.email },
      { propertyCode: params.propertyCode || null, daysOfWeek: params.daysOfWeek || ['Monday', 'Wednesday'], bathroomsPerSession: params.bathroomsPerSession || 4, weeksAhead: params.weeksAhead || 2 }
    );
    return { message: `Generated ${tasks.length} vent cleaning tasks.`, result: { tasks, count: tasks.length } };
  },
});

registerTool({
  name: 'generate_empty_room_tasks',
  description: 'Create tasks from empty rooms. Params: {propertyName (optional), taskCategory (optional)}',
  schema: z.object({
    propertyName: z.string().optional(),
    taskCategory: z.string().optional(),
  }),
  permission: 'chatbot:bulk_generate',
  dangerous: true,
  async handler(user, params) {
    const { fetchEmptyRooms } = await import('./cloudbeds');
    const { createScheduledTask } = await import('./scheduling');
    const today = new Date().toISOString().split('T')[0];
    const rooms = await fetchEmptyRooms(today);
    const propertyRooms = params.propertyName
      ? rooms.filter(r => r.propertyName === params.propertyName)
      : rooms;
    const tasks = [];
    for (const prop of propertyRooms) {
      for (const room of prop.emptyRooms || []) {
        const task = await createScheduledTask({
          title: `[Auto] ${params.taskCategory === 'cockroach_spraying' ? 'Cockroach Spray' : 'Room Check'}: ${room.roomName} at ${prop.propertyName}`,
          category: params.taskCategory || 'other',
          propertyName: prop.propertyName,
          roomId: room.roomName,
          scheduledStart: today,
          shift: 'night',
          priority: 'medium',
          generatedSource: 'chatbot',
        }, { email: user.email, name: user.name || user.email });
        tasks.push(task);
      }
    }
    return { message: `Created ${tasks.length} tasks from empty rooms.`, result: { tasks, count: tasks.length } };
  },
});

registerTool({
  name: 'sync_cloudbeds',
  description: 'Trigger authorized Cloudbeds empty room sync.',
  schema: z.object({}),
  permission: 'chatbot:sync_cloudbeds',
  dangerous: true,
  async handler(user) {
    const { fetchEmptyRooms } = await import('./cloudbeds');
    const today = new Date().toISOString().split('T')[0];
    const result = await fetchEmptyRooms(today);
    const total = result.reduce((s, p) => s + p.emptyRooms.length, 0);
    return { message: `Sync complete. ${total} empty rooms found across ${result.length} properties.`, result: { synced: true, count: total } };
  },
});

registerTool({
  name: 'revert_change',
  description: 'Revert an eligible local change. Params: {auditLogId}',
  schema: z.object({ auditLogId: z.string().min(1) }),
  permission: 'revert:execute',
  dangerous: true,
  async handler(user, params) {
    const { revertChange } = await import('./revert');
    const result = await revertChange(params.auditLogId, { email: user.email, name: user.name || user.email });
    return { message: 'Change reverted.', result };
  },
});

export default TOOLS;
