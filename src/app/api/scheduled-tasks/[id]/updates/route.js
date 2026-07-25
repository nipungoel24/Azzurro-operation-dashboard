import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import { createAuditLog, getAuditLogs, SOURCES } from '@/services/audit';

const MAX_UPDATE_LENGTH = 2000;
const MIN_UPDATE_LENGTH = 1;

export async function POST(request, { params }) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const { text } = body;

    if (!text || !text.trim()) {
      return NextResponse.json({ error: 'Update text is required' }, { status: 400 });
    }

    const trimmed = text.trim();
    if (trimmed.length < MIN_UPDATE_LENGTH) {
      return NextResponse.json({ error: 'Update text must be at least 1 character' }, { status: 400 });
    }
    if (trimmed.length > MAX_UPDATE_LENGTH) {
      return NextResponse.json({ error: `Update text must be under ${MAX_UPDATE_LENGTH} characters` }, { status: 400 });
    }

    const task = await prisma.scheduledTask.findUnique({ where: { id } });
    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }

    const newUpdate = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      text: trimmed,
      by: session.user.name || session.user.email,
      byEmail: session.user.email,
      at: new Date().toISOString(),
    };

    await createAuditLog({
      entityType: 'scheduled_task',
      entityId: id,
      action: 'TASK_UPDATE_ADDED',
      changedByEmail: session.user.email,
      changedByName: session.user.name || session.user.email,
      source: SOURCES.UI,
      summary: trimmed.slice(0, 250),
      newData: JSON.stringify(newUpdate),
    });

    return NextResponse.json({
      success: true,
      update: {
        id: newUpdate.id,
        message: newUpdate.text,
        createdAt: newUpdate.at,
        createdBy: newUpdate.by,
      },
    });
  } catch (err) {
    console.error('[updates] Error:', err.message?.slice(0, 200));
    return NextResponse.json({ error: 'Failed to save update. Please try again.' }, { status: 500 });
  }
}

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    const task = await prisma.scheduledTask.findUnique({ where: { id }, select: { id: true } });
    if (!task) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }
    const logs = await getAuditLogs({
      entityType: 'scheduled_task',
      entityId: id,
      action: 'TASK_UPDATE_ADDED',
      limit: 100,
    });
    const updates = [];
    for (const log of logs) {
      try {
        const data = typeof log.newData === 'string' ? JSON.parse(log.newData) : log.newData;
        if (data && data.text) {
          updates.push({
            id: data.id || log.id,
            text: data.text,
            by: data.by || log.changedByName || log.changedByEmail,
            at: data.at || log.createdAt,
          });
        }
      } catch {
        if (log.summary) {
          updates.push({
            id: log.id,
            text: log.summary,
            by: log.changedByName || log.changedByEmail,
            at: log.createdAt,
          });
        }
      }
    }
    return NextResponse.json({ success: true, updates });
  } catch (err) {
    console.error('[updates] GET error:', err.message?.slice(0, 200));
    return NextResponse.json({ error: 'Failed to load updates' }, { status: 500 });
  }
}
