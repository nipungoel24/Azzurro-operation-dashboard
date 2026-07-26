import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';

let messageTableAvailable = null;

async function isMessagePersistenceAvailable() {
  if (messageTableAvailable !== null) return messageTableAvailable;
  try {
    await prisma.$queryRaw`SELECT 1 FROM "ChatMessage" LIMIT 0`;
    messageTableAvailable = true;
  } catch {
    messageTableAvailable = false;
  }
  return messageTableAvailable;
}

export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (id) {
      const conv = await prisma.chatConversation.findFirst({
        where: { id, userEmail: session.user.email },
      });
      if (!conv) return NextResponse.json({ error: 'Not found' }, { status: 404 });

      let messages = [];
      if (await isMessagePersistenceAvailable()) {
        try {
          messages = await prisma.chatMessage.findMany({
            where: { conversationId: conv.id },
            orderBy: { createdAt: 'asc' },
            take: 50,
          });
        } catch {
          messageTableAvailable = false;
        }
      }
      return NextResponse.json({ conversation: { ...conv, chatMessages: messages } });
    }

    const conversations = await prisma.chatConversation.findMany({
      where: { userEmail: session.user.email },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        createdAt: true,
        updatedAt: true,
      },
      take: 50,
    });

    return NextResponse.json({ conversations, messagePersistenceAvailable: await isMessagePersistenceAvailable() });
  } catch (err) {
    console.error('[conversations GET]', err.message);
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
