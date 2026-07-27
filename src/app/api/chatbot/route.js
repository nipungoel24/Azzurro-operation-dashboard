import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import {
  callLLM,
  callLLMStream,
  buildContext,
} from '@/services/chat-stream';
import { executeTool, getToolSchemasForLLM, getTool } from '@/services/tool-registry';
import { createConfirmation } from '@/services/confirmations';
import { getUserRole } from '@/services/permissions';

const MAX_MESSAGE_LENGTH = 10000;

async function safeDb(fn) {
  try { return await fn(); } catch { return null; }
}

async function logAgentRunSafe(conversationId, user, status, details) {
  try {
    const { createAuditLog } = await import('@/services/audit');
    await createAuditLog({
      entityType: 'agent_run',
      entityId: conversationId,
      action: 'CHATBOT_RUN',
      changedByEmail: user.email,
      changedByName: user.name || user.email,
      source: 'chatbot',
      summary: `Agent run: ${status}`,
      newData: JSON.stringify(details),
    });
  } catch { /* audit is best-effort */ }
  try {
    await prisma.agentRun.create({
      data: {
        conversationId,
        userId: user.id || null,
        userEmail: user.email,
        status,
        modelProvider: 'deepseek',
        modelId: process.env.DEEPSEEK_MODEL || 'deepseek-v4-flash',
        correlationId: details?.correlationId || null,
        errorMessage: details?.errorMessage || null,
        durationMs: details?.durationMs || null,
        startedAt: details?.startedAt ? new Date(details.startedAt) : new Date(),
        completedAt: status === 'completed' || status === 'error' ? new Date() : null,
      },
    });
  } catch { /* AgentRun persistence is best-effort */ }
}

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { message, conversationId, history, stream } = body;

    if (!message && !body.confirmToken) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }

    if (message && message.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json({ error: 'Message too long' }, { status: 400 });
    }

    const user = {
      email: session.user.email,
      name: session.user.name || session.user.email,
      role: getUserRole(session.user),
      id: session.user.id,
    };

    if (body.confirmToken) {
      return handleConfirmationExecution(body.confirmToken, user);
    }

    let conv;
    if (conversationId) {
      conv = await prisma.chatConversation.findUnique({ where: { id: conversationId } });
      if (!conv || conv.userEmail !== user.email) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }
    } else {
      conv = await prisma.chatConversation.create({
        data: {
          userEmail: user.email,
          userId: user.id || null,
        },
      });
    }

    const context = await buildContext(user);
    const toolSchemas = getToolSchemasForLLM();

    // Reconstruct history from DB (best-effort)
    const dbHistory = history || [];
    if (!history && conversationId) {
      await safeDb(async () => {
        const msgs = await prisma.chatMessage.findMany({
          where: { conversationId: conv.id },
          orderBy: { createdAt: 'asc' },
          take: 30,
        });
        for (const m of msgs) {
          dbHistory.push({ role: m.role, content: m.content });
        }
      });
    }

    await safeDb(() => prisma.chatMessage.create({
      data: { conversationId: conv.id, role: 'user', content: message },
    }));

    if (stream) {
      return handleStreamingResponse(message, dbHistory, context, toolSchemas, user, conv);
    }

    // Non-streaming
    let aiResult;
    const startedAt = new Date().toISOString();
    try {
      aiResult = await callLLM(message, dbHistory, context, toolSchemas);
    } catch (err) {
      const errMsg = err.message?.slice(0, 150) || '';
      const status = err.status || err.statusCode || 500;
      console.error('[Chatbot] LLM error status:', status, 'msg:', errMsg);
      await logAgentRunSafe(conv.id, user, 'error', { errorMessage: errMsg, status });
      const safeMessage = classifyAPIError(status, errMsg);
      await safeDb(() => prisma.chatMessage.create({
        data: { conversationId: conv.id, role: 'assistant', content: safeMessage, errorMessage: errMsg },
      }));
      return NextResponse.json({ error: safeMessage, conversationId: conv.id });
    }

    await logAgentRunSafe(conv.id, user, 'completed', { startedAt, nonStreaming: true });
    return processAIResult(aiResult, conv, user);
  } catch (err) {
    const errMsg = err.message?.slice(0, 200) || '';
    const status = err.status || 500;
    await logAgentRunSafe(conv?.id || 'unknown', user, 'error', { errorMessage: errMsg, status });
    console.error('[chatbot route] status:', status, 'name:', err.constructor?.name);
    const safeMessage = classifyAPIError(status, errMsg);
    return NextResponse.json({ error: safeMessage, conversationId: conv?.id || null }, { status });
  }
}

function classifyAPIError(status, errMsg) {
  if (/DeepSeek API key not configured/i.test(errMsg)) return 'The AI provider credentials are not configured.';
  if (status === 401) return 'The AI provider credentials are invalid or unavailable.';
  if (status === 402) return 'The AI provider account has insufficient balance. Please contact the account administrator.';
  if (status === 429) return 'The assistant is receiving too many requests. Please try again shortly.';
  if (status === 400 || status === 422) return 'The assistant could not process that request. Please try rephrasing it.';
  if (status === 500 || status === 503) return 'The AI provider is temporarily unavailable. Please try again shortly.';
  return 'An unexpected error occurred. Please try again.';
}

async function handleStreamingResponse(message, history, context, toolSchemas, user, conv) {
  let aborted = false;

  const responseStream = new ReadableStream({
    start(controller) {
      const send = (data) => {
        try { controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(data)}\n\n`)); } catch { aborted = true; }
      };

      const close = () => {
        try { controller.close(); } catch { /* already closed */ }
      };

      (async () => {
        let contentBuffer = '';
        try {
          const result = await callLLMStream(message, history, context, toolSchemas, (chunk) => {
            if (aborted) return;
            if (chunk.type === 'chunk') {
              contentBuffer += chunk.content;
              send({ type: 'chunk', content: chunk.content });
            } else if (chunk.type === 'error') {
              send({ type: 'error', error: chunk.error });
            }
          });

          if (result.type === 'tool_call') {
            const tool = getTool(result.tool);
            if (tool && tool.dangerous) {
              const confirmation = await createConfirmation({
                conversationId: conv.id, user,
                action: result.tool, params: result.params || {},
                summary: result.confirmSummary || `Execute ${result.tool}?`,
              });
              if (confirmation.unavailable) {
                const blockMessage = `${result.message || ''}\n\n*Confirmation persistence is not available. Mutations through the chatbot are currently disabled.*`;
                await safeDb(() => prisma.chatMessage.create({
                  data: { conversationId: conv.id, role: 'assistant', content: blockMessage },
                }));
                send({ type: 'done', message: blockMessage, conversationId: conv.id });
              } else {
                const assistantContent = `${result.message || ''}\n\n*This action requires confirmation.*`;
                await safeDb(() => prisma.chatMessage.create({
                  data: { conversationId: conv.id, role: 'assistant', content: assistantContent, rawJson: JSON.stringify(result) },
                }));
                send({ type: 'done', requiresConfirmation: true, confirmation: { token: confirmation.token, action: result.tool, summary: confirmation.summary }, message: assistantContent, conversationId: conv.id });
              }
            } else {
              const execResult = await executeTool(result.tool, result.params || {}, user, result.message);
              const assistantContent = result.message || execResult.message || 'Done.';
              await safeDb(() => prisma.chatMessage.create({
                data: { conversationId: conv.id, role: 'assistant', content: assistantContent, rawJson: JSON.stringify({ tool: result.tool, params: result.params, execResult }) },
              }));
              send({ type: 'done', message: assistantContent, result: execResult.result || null, toolCall: { tool: result.tool, params: result.params }, conversationId: conv.id });
            }
          } else {
            const assistantContent = result.message || contentBuffer || 'I received your message.';
            await safeDb(() => prisma.chatMessage.create({
              data: { conversationId: conv.id, role: 'assistant', content: assistantContent, rawJson: JSON.stringify(result) },
            }));
            send({ type: 'done', message: assistantContent, data: result.data || null, conversationId: conv.id });
          }

          await logAgentRunSafe(conv.id, user, 'completed', { streaming: true });
        } catch (err) {
          const errMsg = err.message?.slice(0, 150) || '';
          const status = err.status || 500;
          console.error('[Stream] Error:', status, errMsg);
          const safeMessage = classifyAPIError(status, errMsg);
          send({ type: 'error', error: safeMessage });
          await logAgentRunSafe(conv.id, user, 'error', { streaming: true, errorMessage: errMsg, status });
        }
        close();
      })();
    },
    cancel() { aborted = true; },
  });

  return new Response(responseStream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive' },
  });
}

async function processAIResult(aiResult, conv, user) {
  if (aiResult.type === 'tool_call') {
    const tool = getTool(aiResult.tool);
    if (!tool) {
      return NextResponse.json({ error: 'Unknown tool requested' });
    }

    if (tool.dangerous || aiResult.requiresConfirmation) {
      const confirmation = await createConfirmation({
        conversationId: conv.id, user,
        action: aiResult.tool, params: aiResult.params || {},
        summary: aiResult.confirmSummary || `Execute ${aiResult.tool}?`,
      });
      if (confirmation.unavailable) {
        return NextResponse.json({
          type: 'tool_call',
          message: `${aiResult.message || ''}\n\n*Confirmation persistence is not available. Mutations through the chatbot are currently disabled.*`,
          conversationId: conv.id,
          blocked: true,
        });
      }
      const assistantContent = `${aiResult.message || ''}\n\n*This action requires confirmation.*`;
      return NextResponse.json({ type: 'tool_call', requiresConfirmation: true, confirmation: { token: confirmation.token, action: aiResult.tool, summary: confirmation.summary }, message: assistantContent, conversationId: conv.id });
    }

    const execResult = await executeTool(aiResult.tool, aiResult.params || {}, user, aiResult.message);
    const assistantContent = aiResult.message || execResult.message || 'Done.';

    return NextResponse.json({ type: 'tool_call', message: assistantContent, result: execResult.result || null, toolCall: { tool: aiResult.tool, params: aiResult.params }, conversationId: conv.id });
  }

  const assistantContent = aiResult.message || 'I can help you with hotel operations. What would you like to know?';
  return NextResponse.json({ type: 'respond', message: assistantContent, data: aiResult.data || null, conversationId: conv.id });
}

async function handleConfirmationExecution(token, user) {
  const { executeConfirmation } = await import('@/services/confirmations');
  const result = await executeConfirmation(token, user);
  if (!result.valid) {
    return NextResponse.json({ error: result.error }, { status: 403 });
  }
  await logAgentRunSafe(result.record?.conversationId || 'unknown', user, 'confirmation_executed', { action: result.record?.action });
  return NextResponse.json({ type: 'confirmation_executed', message: result.result?.message || 'Action completed.', result: result.result?.result || null });
}

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
