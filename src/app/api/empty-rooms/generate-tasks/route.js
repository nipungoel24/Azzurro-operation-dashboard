import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { generateEmptyRoomTasks, EMPTY_ROOM_CHECKLIST } from '@/services/scheduling';
import { fetchEmptyRooms } from '@/services/cloudbeds';
import { prisma } from '@/lib/prisma';
import { createAuditLog, SOURCES } from '@/services/audit';

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const {
      propertyNames,
      taskCategory = 'overnight_maintenance',
      shift = 'overnight',
      dateStr,
      selectedRooms,
      assigneeName,
      assignedRole,
      preview = false,
      checklistItems = null,
    } = body;

    if (!propertyNames && !body.propertyName) {
      return NextResponse.json({ error: 'propertyNames (array) or propertyName (single) is required' }, { status: 400 });
    }

    const effectivePropertyNames = Array.isArray(propertyNames)
      ? propertyNames
      : (body.propertyName ? [body.propertyName] : null);

    if (!effectivePropertyNames || effectivePropertyNames.length === 0) {
      return NextResponse.json({ error: 'At least one property is required' }, { status: 400 });
    }

    const sydneyNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' }));
    const today = dateStr || sydneyNow.toISOString().split('T')[0];

    const allData = await fetchEmptyRooms(today, true);

    const filteredData = allData.filter(p => {
      if (effectivePropertyNames.includes('All')) return true;
      return effectivePropertyNames.includes(p.propertyName);
    });

    if (filteredData.length === 0) {
      return NextResponse.json({ error: 'No matching properties found' }, { status: 404 });
    }

    // Preview mode: return planned tasks without creating
    if (preview) {
      const previewTasks = [];
      for (const prop of filteredData) {
        const rooms = selectedRooms
          ? (prop.fullyEmptyRooms || []).filter(r => selectedRooms.some(sr =>
              sr === r.roomName || sr === `${prop.propertyName}:${r.roomName}`))
          : (prop.fullyEmptyRooms || []);

        for (const room of rooms) {
          const dedupeKey = `${prop.propertyName}:${room.roomName}:${today}:${taskCategory}`;
          const existing = await prisma.scheduledTask.findFirst({
            where: {
              category: taskCategory,
              scheduledStart: today,
              propertyName: prop.propertyName,
              roomId: room.roomName,
            },
          });

          previewTasks.push({
            propertyName: prop.propertyName,
            roomName: room.roomName,
            roomTypeName: room.roomTypeName,
            totalBeds: room.totalBeds,
            emptyBedCount: room.emptyBedCount,
            emptyBeds: room.emptyBeds,
            alreadyExists: !!existing,
            existingTaskId: existing?.id || null,
          });
        }
      }
      return NextResponse.json({
        success: true,
        preview: true,
        date: today,
        taskCategory,
        shift,
        plannedCount: previewTasks.length,
        existingDuplicates: previewTasks.filter(t => t.alreadyExists).length,
        newTasksCount: previewTasks.filter(t => !t.alreadyExists).length,
        plannedTasks: previewTasks,
        checklistItems: checklistItems || EMPTY_ROOM_CHECKLIST,
      });
    }

    // Generate the tasks
    const user = { email: session.user.email, name: session.user.name || session.user.email };
    const tasks = await generateEmptyRoomTasks(user, {
      emptyRooms: filteredData,
      taskCategory,
      shift,
      selectedRooms,
      dateStr: today,
      assigneeName,
      assignedRole,
      checklistItems,
    });

    await createAuditLog({
      entityType: 'empty_room_tasks',
      entityId: tasks.length > 0 ? tasks[0].id : 'none',
      action: 'GENERATE_TASKS',
      changedByEmail: session.user.email,
      changedByName: session.user.name || session.user.email,
      source: SOURCES.UI,
      summary: `Generated ${tasks.length} ${taskCategory} task(s) for ${effectivePropertyNames.join(', ')} on ${today}`,
      newData: JSON.stringify({
        count: tasks.length,
        category: taskCategory,
        date: today,
        propertyNames: effectivePropertyNames,
        selectedRooms,
        shift,
      }),
    });

    return NextResponse.json({
      success: true,
      count: tasks.length,
      tasks: tasks.map(t => ({
        id: t.id,
        title: t.title,
        category: t.category,
        propertyName: t.propertyName,
        roomId: t.roomId,
        scheduledStart: t.scheduledStart,
        shift: t.shift,
        assigneeName: t.assigneeName,
        status: t.status,
      })),
      message: `Created ${tasks.length} task(s) for ${effectivePropertyNames.join(', ')}.`,
      date: today,
    }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
