import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';

export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const includeArchived = searchParams.get('includeArchived') === 'true';

    if (id) {
      const conv = await prisma.chatConversation.findFirst({
        where: { id, userEmail: session.user.email },
      });
      if (!conv) return NextResponse.json({ error: 'Not found' }, { status: 404 });

      let messages = [];
      try {
        messages = await prisma.chatMessage.findMany({
          where: { conversationId: conv.id },
          orderBy: { createdAt: 'asc' },
          take: 100,
        });
      } catch {
        // Best-effort
      }
      return NextResponse.json({ conversation: { ...conv, chatMessages: messages }, messagePersistenceAvailable: true });
    }

    const conversations = await prisma.chatConversation.findMany({
      where: {
        userEmail: session.user.email,
        ...(includeArchived ? {} : { archived: false }),
      },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        archived: true,
        createdAt: true,
        updatedAt: true,
      },
      take: 50,
    });

    return NextResponse.json({ conversations, messagePersistenceAvailable: true });
  } catch (err) {
    console.error('[conversations GET]', err.message);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { id, title, archived } = body;

    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    const conv = await prisma.chatConversation.findFirst({
      where: { id, userEmail: session.user.email },
    });
    if (!conv) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const updateData = {};
    if (title !== undefined) updateData.title = title;
    if (archived !== undefined) updateData.archived = archived;

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'title or archived is required' }, { status: 400 });
    }

    const updated = await prisma.chatConversation.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({ conversation: updated });
  } catch (err) {
    console.error('[conversations PATCH]', err.message);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    const conv = await prisma.chatConversation.findFirst({
      where: { id, userEmail: session.user.email },
    });
    if (!conv) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    await prisma.chatConversation.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    console.error('[conversations DELETE]', err.message);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
