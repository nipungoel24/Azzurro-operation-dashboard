import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import {
  validateFile,
  sanitizeFilename,
  processAttachment,
} from '@/services/attachments';
import { getCapabilities } from '@/services/chat-stream';

const MAX_UPLOAD_SIZE = 10 * 1024 * 1024;

let attachmentTableAvailable = null;

async function isAttachmentPersistenceAvailable() {
  if (attachmentTableAvailable !== null) return attachmentTableAvailable;
  try {
    await prisma.$queryRaw`SELECT 1 FROM "ChatAttachment" LIMIT 0`;
    attachmentTableAvailable = true;
  } catch {
    attachmentTableAvailable = false;
  }
  return attachmentTableAvailable;
}

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      return handleMultipartUpload(request, session.user);
    }

    if (contentType.includes('application/json')) {
      return handleJSONUpload(request, session.user);
    }

    return NextResponse.json({ error: 'Unsupported content type' }, { status: 400 });
  } catch (err) {
    console.error('[attachments POST]', err.message?.slice(0, 200));
    return NextResponse.json({ error: 'Upload failed' }, { status: 500 });
  }
}

export async function GET(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const available = await isAttachmentPersistenceAvailable();
    if (!available) {
      return NextResponse.json({ error: 'Attachment persistence is not available. Database chat tables are not provisioned.' }, { status: 503 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const conversationId = searchParams.get('conversationId');

    try {
      if (id) {
        const attachment = await prisma.chatAttachment.findUnique({ where: { id } });
        if (!attachment) return NextResponse.json({ error: 'Not found' }, { status: 404 });

        const conv = await prisma.chatConversation.findUnique({
          where: { id: attachment.conversationId },
          select: { userEmail: true },
        });
        if (!conv || conv.userEmail !== session.user.email) {
          return NextResponse.json({ error: 'Access denied' }, { status: 403 });
        }

        return NextResponse.json({ attachment });
      }

      if (conversationId) {
        const conv = await prisma.chatConversation.findFirst({
          where: { id: conversationId, userEmail: session.user.email },
        });
        if (!conv) return NextResponse.json({ error: 'Not found' }, { status: 404 });

        const attachments = await prisma.chatAttachment.findMany({
          where: { conversationId },
          orderBy: { createdAt: 'desc' },
        });
        return NextResponse.json({ attachments });
      }

      return NextResponse.json({ error: 'id or conversationId required' }, { status: 400 });
    } catch {
      attachmentTableAvailable = false;
      return NextResponse.json({ error: 'Attachment persistence is not available.' }, { status: 503 });
    }
  } catch (err) {
    console.error('[attachments GET]', err.message);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

async function handleMultipartUpload(request, user) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const conversationId = formData.get('conversationId');

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    const fileName = file.name || 'unknown';
    const mimeType = file.type || 'application/octet-stream';
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    return processUpload(buffer, fileName, mimeType, buffer.length, conversationId, user);
  } catch (err) {
    console.error('[attachments multipart]', err.message);
    return NextResponse.json({ error: 'Failed to process upload' }, { status: 500 });
  }
}

async function handleJSONUpload(request, user) {
  const body = await request.json();
  const { file: base64Data, fileName, mimeType, conversationId } = body;

  if (!base64Data || !fileName) {
    return NextResponse.json({ error: 'file (base64) and fileName required' }, { status: 400 });
  }

  if (typeof base64Data !== 'string' || base64Data.length > MAX_UPLOAD_SIZE * 2) {
    return NextResponse.json({ error: 'File too large' }, { status: 400 });
  }

  let buffer;
  try {
    const base64 = base64Data.replace(/^data:[^;]+;base64,/, '');
    buffer = Buffer.from(base64, 'base64');
  } catch {
    return NextResponse.json({ error: 'Invalid base64 data' }, { status: 400 });
  }

  return processUpload(buffer, fileName, mimeType || 'application/octet-stream', buffer.length, conversationId, user);
}

async function processUpload(buffer, originalName, mimeType, fileSize, conversationId, user) {
  const validation = validateFile(originalName, mimeType, fileSize);
  if (!validation.valid) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const sanitizedName = sanitizeFilename(originalName);

  if (conversationId) {
    const conv = await prisma.chatConversation.findFirst({
      where: { id: conversationId, userEmail: user.email },
    });
    if (!conv) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }
  } else {
    const newConv = await prisma.chatConversation.create({
      data: { userEmail: user.email, userId: user.id || null },
    });
    conversationId = newConv.id;
  }

  const capabilities = getCapabilities();
  const result = await processAttachment(buffer, originalName, mimeType, fileSize, capabilities.hasVision);

  const available = await isAttachmentPersistenceAvailable();
  if (!available) {
    return NextResponse.json({
      success: true,
      attachment: {
        id: null,
        fileName: sanitizedName,
        originalName,
        mimeType,
        fileSize,
        type: result.type,
        format: result.format,
        status: 'temp_only',
      },
      preview: result.preview || null,
      error: null,
      isImage: result.isImage || false,
      visionAvailable: capabilities.hasVision,
      warning: 'File attachment persistence is unavailable (database chat tables not provisioned). Attachment data is not stored.',
    });
  }

  try {
    const attachment = await prisma.chatAttachment.create({
      data: {
        conversationId,
        fileName: sanitizedName,
        originalName: originalName,
        mimeType,
        fileSize,
        storageType: 'temp',
        extractedText: result.success && !result.isImage ? JSON.stringify(cleanData(result)) : null,
        extractedMeta: result.success ? JSON.stringify(extractMeta(result)) : null,
        previewData: result.preview ? JSON.stringify(result.preview) : null,
        status: result.success ? 'processed' : 'failed',
        errorMessage: result.error || null,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    return NextResponse.json({
      success: result.success,
      attachment: {
        id: attachment.id,
        fileName: sanitizedName,
        originalName,
        mimeType,
        fileSize,
        type: result.type,
        format: result.format,
        status: attachment.status,
      },
      preview: result.preview || null,
      error: result.error || null,
      isImage: result.isImage || false,
      visionAvailable: capabilities.hasVision,
    });
  } catch (err) {
    attachmentTableAvailable = false;
    console.error('[attachments] Failed to persist attachment:', err.message);
    return NextResponse.json({
      success: true,
      attachment: {
        id: null,
        fileName: sanitizedName,
        originalName,
        mimeType,
        fileSize,
        type: result.type,
        format: result.format,
        status: 'temp_only',
      },
      preview: result.preview || null,
      error: null,
      isImage: result.isImage || false,
      visionAvailable: capabilities.hasVision,
      warning: 'File attachment persistence is unavailable. Attachment data is not stored.',
    });
  }
}

function cleanData(result) {
  if (result.type === 'spreadsheet') {
    return JSON.stringify({ rows: result.rows, headers: result.headers, count: result.count });
  }
  if (result.type === 'document') {
    return JSON.stringify({ paragraphs: result.paragraphs, count: result.paragraphs?.length || 0 });
  }
  return null;
}

function extractMeta(result) {
  if (result.type === 'spreadsheet') {
    return {
      headers: result.headers || [],
      rowCount: result.count || 0,
      sheetNames: result.sheetNames || null,
      activeSheet: result.activeSheet || null,
    };
  }
  if (result.type === 'document') {
    return { paragraphCount: result.paragraphCount || 0, tableCount: result.tableCount || 0 };
  }
  return { type: result.type };
}

export const dynamic = 'force-dynamic';
