import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { fetchEmptyRooms, invalidateRoomCache } from '@/services/cloudbeds';
import { prisma } from '@/lib/prisma';
import { createAuditLog, SOURCES } from '@/services/audit';

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const sydneyNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' }));
    const today = sydneyNow.toISOString().split('T')[0];
    invalidateRoomCache();

    const syncRun = await prisma.cloudbedsSyncRun.create({ data: { status: 'running', propertyName: 'All' } });
    try {
      const data = await fetchEmptyRooms(today, true);
      let totalRooms = 0, totalUpdated = 0, totalBedSnapshots = 0;

      for (const prop of data) {
        const allRooms = [
          ...(prop.fullyEmptyRooms || []).map(r => ({ ...r, occupancyStatus: 'empty' })),
          ...(prop.roomsWithVacancies || []).map(r => ({ ...r, occupancyStatus: 'partial' })),
        ];
        totalRooms += allRooms.length;

        for (const room of allRooms) {
          const existing = await prisma.emptyRoomSnapshot.findFirst({
            where: { propertyName: prop.propertyName, roomNumber: room.roomName, syncedAt: { gte: new Date(today + 'T00:00:00') } },
          });
          if (!existing) {
            await prisma.emptyRoomSnapshot.create({
              data: {
                propertyId: prop.propertyId, propertyName: prop.propertyName,
                externalRoomId: room.roomId || null, roomNumber: room.roomName,
                roomName: room.roomName, roomType: room.roomTypeName,
                occupancyStatus: room.occupancyStatus || 'empty',
                dataSource: 'cloudbeds', syncRunId: syncRun.id, syncedAt: new Date(),
                syncWarning: JSON.stringify({ totalBeds: room.totalBeds, emptyBedCount: room.emptyBedCount, occupiedBedCount: room.occupiedBedCount, emptyBeds: room.emptyBeds || [] }),
              },
            });
            totalUpdated++;
          }
          totalBedSnapshots += (room.emptyBeds || []).length;
        }
      }

      await prisma.cloudbedsSyncRun.update({ where: { id: syncRun.id }, data: { status: 'completed', roomsFound: totalRooms, roomsUpdated: totalUpdated, completedAt: new Date() } });
      await createAuditLog({ entityType: 'cloudbeds_sync', entityId: syncRun.id, action: 'SYNC_COMPLETED', changedByEmail: session.user.email, changedByName: session.user.name || session.user.email, source: SOURCES.CLOUDBEDS_SYNC, summary: `Cloudbeds sync: ${totalUpdated} rooms updated, ${totalRooms} total, ${totalBedSnapshots} bed entries` });

      return NextResponse.json({ success: true, syncRunId: syncRun.id, roomsFound: totalRooms, roomsUpdated: totalUpdated, bedSnapshots: totalBedSnapshots, data });
    } catch (syncError) {
      await prisma.cloudbedsSyncRun.update({ where: { id: syncRun.id }, data: { status: 'failed', errors: syncError.message, completedAt: new Date() } });
      throw syncError;
    }
  } catch (err) { return NextResponse.json({ error: err.message }, { status: 500 }); }
}
