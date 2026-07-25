import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { fetchEmptyRooms } from '@/services/cloudbeds';
import { EMPTY_ROOM_CHECKLIST } from '@/services/scheduling';
import { prisma } from '@/lib/prisma';

const PROPERTY_LABELS = {
  'Potts Point': 'PP',
  'Surry Hills': 'Flinders',
  'Darling Harbour': 'Allen',
  'Central Sydney': 'Central',
  'The Pyrmont Budget Hotel': 'Pyrmont',
  'Olympic Hotel': 'Olympic',
};

function generateWhatsAppMessage(propertiesData, dateStr, roomNotes = {}) {
  const propertyLines = [];
  const fullProperties = [];

  for (const prop of propertiesData) {
    const label = PROPERTY_LABELS[prop.propertyName] || prop.propertyName;
    const fullyEmptyRooms = (prop.fullyEmptyRooms || []).map(r => r.roomName);
    const vacantRooms = (prop.roomsWithVacancies || []).map(r => `${r.roomName} (${r.emptyBedCount} free)`);

    const allEmptyRefs = [...fullyEmptyRooms, ...vacantRooms];

    if (allEmptyRefs.length === 0) {
      fullProperties.push(label);
      continue;
    }

    const roomLabels = allEmptyRefs.map(roomName => {
      const note = roomNotes[`${prop.propertyName}:${roomName}`] || roomNotes[roomName] || '';
      if (note) return `${roomName} (${note})`;
      return roomName;
    });

    propertyLines.push(`${label}: Rooms ${roomLabels.join(', ')}`);
  }

  const header = `Empty Rooms Update:`;
  const dateLabel = new Date(dateStr + 'T00:00:00').toLocaleDateString('en-AU', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  const propertySection = propertyLines.map(l => `📍 ${l}`).join('\n');

  let fullLine = '';
  if (fullProperties.length > 0) {
    fullLine = `\n(${fullProperties.join(', ')} are full)\n`;
  } else if (propertyLines.length === 0) {
    fullLine = '\n(All properties are full)\n';
  }

  const checklist = (EMPTY_ROOM_CHECKLIST || []).map(item => `• ${item}`).join('\n');

  const message = [
    header,
    propertySection,
    fullLine,
    'Please ensure for EACH empty room:',
    checklist,
    'Thank you!',
  ].filter(Boolean).join('\n');

  return { message, dateLabel, propertyLines, fullProperties };
}

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { propertyNames, dateStr, roomNotes } = body;

    const sydneyNow = new Date(new Date().toLocaleString('en-US', { timeZone: 'Australia/Sydney' }));
    const effectiveDate = dateStr || sydneyNow.toISOString().split('T')[0];

    const allData = await fetchEmptyRooms(effectiveDate, true);

    let filteredData;
    if (propertyNames && propertyNames.length > 0 && !propertyNames.includes('All')) {
      filteredData = allData.filter(p => propertyNames.includes(p.propertyName));
    } else {
      filteredData = allData;
    }

    const { message, dateLabel, propertyLines, fullProperties } = generateWhatsAppMessage(
      filteredData, effectiveDate, roomNotes || {}
    );

    return NextResponse.json({
      success: true,
      date: effectiveDate,
      dateLabel,
      message,
      propertyLines,
      fullProperties,
      properties: filteredData.map(p => ({
        propertyName: p.propertyName,
        fullyEmptyRoomCount: (p.fullyEmptyRooms || []).length,
        roomsWithVacanciesCount: (p.roomsWithVacancies || []).length,
        emptyBedsCount: (p.emptyBeds || []).length,
      })),
    });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export { generateWhatsAppMessage, PROPERTY_LABELS };
