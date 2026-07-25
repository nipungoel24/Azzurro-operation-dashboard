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

    if (id) {
      const conv = await prisma.chatConversation.findFirst({
        where: { id, userEmail: session.user.email, archived: false },
        include: {
          chatMessages: { orderBy: { createdAt: 'asc' }, take: 50 },
          chatAttachments: { orderBy: { createdAt: 'desc' } },
        },
      });
      if (!conv) return NextResponse.json({ error: 'Not found' }, { status: 404 });
      return NextResponse.json({ conversation: conv });
    }

    const conversations = await prisma.chatConversation.findMany({
      where: { userEmail: session.user.email, archived: false },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { chatMessages: true } },
      },
      take: 50,
    });

    return NextResponse.json({ conversations });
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
    const { id, title, archive } = body;

    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    const conv = await prisma.chatConversation.findFirst({
      where: { id, userEmail: session.user.email },
    });
    if (!conv) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const data = {};
    if (title !== undefined) data.title = title;
    if (archive !== undefined) data.archived = archive;

    const updated = await prisma.chatConversation.update({ where: { id }, data });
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
    const permanent = searchParams.get('permanent') === 'true';

    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });

    const conv = await prisma.chatConversation.findFirst({
      where: { id, userEmail: session.user.email },
    });
    if (!conv) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    if (permanent) {
      await prisma.chatConversation.delete({ where: { id } });
      return NextResponse.json({ deleted: true });
    }

    await prisma.chatConversation.update({ where: { id }, data: { archived: true } });
    return NextResponse.json({ archived: true });
  } catch (err) {
    console.error('[conversations DELETE]', err.message);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
