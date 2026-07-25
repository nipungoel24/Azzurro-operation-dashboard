import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';
import {
  callLLM,
  callLLMStream,
  buildContext,
  getCapabilities,
  logAgentRun,
} from '@/services/chat-stream';
import { executeTool, getToolSchemasForLLM, getTool, isDangerousTool } from '@/services/tool-registry';
import { createConfirmation } from '@/services/confirmations';
import { getUserRole } from '@/services/permissions';

const MAX_MESSAGE_LENGTH = 10000;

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

    // Handle secure confirmation execution
    if (body.confirmToken) {
      return handleConfirmationExecution(body.confirmToken, user);
    }

    // Find or create conversation
    let conv;
    if (conversationId) {
      conv = await prisma.chatConversation.findUnique({ where: { id: conversationId } });
      if (!conv || conv.userEmail !== user.email) {
        return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
      }
    } else {
      const firstLine = message.slice(0, 80).replace(/\n/g, ' ').trim();
      conv = await prisma.chatConversation.create({
        data: {
          userEmail: user.email,
          userId: user.id || null,
          title: firstLine || 'New chat',
        },
      });
    }

    // Build context
    const context = await buildContext(user);

    // Get tool schemas for the LLM
    const toolSchemas = getToolSchemasForLLM();

    // Reconstruct history from DB
    const dbHistory = history || [];
    if (!history && conversationId) {
      const msgs = await prisma.chatMessage.findMany({
        where: { conversationId: conv.id },
        orderBy: { createdAt: 'asc' },
        take: 30,
      });
      for (const m of msgs) {
        dbHistory.push({ role: m.role, content: m.content });
      }
    }

    // Save user message
    await prisma.chatMessage.create({
      data: {
        conversationId: conv.id,
        role: 'user',
        content: message,
      },
    });

    // Streaming mode
    if (stream) {
      return handleStreamingResponse(message, dbHistory, context, toolSchemas, user, conv, body);
    }

    // Non-streaming mode
    let aiResult;
    try {
      aiResult = await callLLM(message, dbHistory, context, toolSchemas);
    } catch (err) {
      const errMsg = err.message?.slice(0, 100) || '';
      const status = err.status || 500;
      console.error('[Chatbot] LLM error:', status, errMsg);

      const safeMessage = classifyAPIError(status, errMsg);

      await prisma.chatMessage.create({
        data: {
          conversationId: conv.id,
          role: 'assistant',
          content: safeMessage,
          errorMessage: errMsg,
        },
      });
      await prisma.chatConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });
      return NextResponse.json({ error: safeMessage, conversationId: conv.id });
    }

    return processAIResult(aiResult, conv, user, body);
  } catch (err) {
    const errMsg = err.message?.slice(0, 100) || '';
    const status = err.status || 500;
    console.error('[chatbot route]', status, errMsg);

    const safeMessage = classifyAPIError(status, errMsg);
    return NextResponse.json({ error: safeMessage, classification: safeMessage }, { status });
  }
}

function classifyAPIError(status, errMsg) {
  if (/DeepSeek API key not configured/i.test(errMsg)) return 'The AI provider credentials are not configured.';
  if (status === 401) return 'The AI provider credentials are invalid or unavailable.';
  if (status === 402) return 'The AI provider account has insufficient balance. Please contact the account administrator.';
  if (status === 429) return 'The assistant is receiving too many requests. Please try again shortly.';
  if (status === 400 || status === 422) return 'The assistant could not process that request. Please try rephrasing it.';
  if (status === 500 || status === 503) return 'The AI provider is temporarily unavailable. Please try again shortly.';
  return 'Server error';
}

// ── Streaming handler ─────────────────────────────────────────────────

async function handleStreamingResponse(message, history, context, toolSchemas, user, conv, body) {
  let fullResult = null;
  let contentBuffer = '';
  let aborted = false;

  // We need to run the LLM and write to stream concurrently
  const responseStream = new ReadableStream({
    start(controller) {
      const send = (data) => {
        try { controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(data)}\n\n`)); } catch { aborted = true; }
      };

      const close = () => {
        try { controller.close(); } catch { /* already closed */ }
      };

      (async () => {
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

          fullResult = result;

          // Process the result
          if (result.type === 'tool_call') {
            const tool = getTool(result.tool);
            if (tool && tool.dangerous) {
              const confirmation = await createConfirmation({
                conversationId: conv.id,
                user,
                action: result.tool,
                params: result.params || {},
                summary: result.confirmSummary || `Execute ${result.tool}?`,
              });

              const assistantContent = `${result.message || ''}\n\n*This action requires confirmation. A confirmation card will appear.*`;
              await prisma.chatMessage.create({
                data: {
                  conversationId: conv.id,
                  role: 'assistant',
                  content: assistantContent,
                  rawJson: JSON.stringify(result),
                },
              });

              await prisma.chatConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });

              send({
                type: 'done',
                requiresConfirmation: true,
                confirmation: { token: confirmation.token, action: result.tool, summary: confirmation.summary },
                message: assistantContent,
                conversationId: conv.id,
              });
            } else {
              // Execute non-dangerous tool
              const execResult = await executeTool(result.tool, result.params || {}, user, result.message);
              const assistantContent = result.message || execResult.message || 'Done.';

              await prisma.chatMessage.create({
                data: {
                  conversationId: conv.id,
                  role: 'assistant',
                  content: assistantContent,
                  rawJson: JSON.stringify({ tool: result.tool, params: result.params, execResult }),
                },
              });

              await prisma.chatConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });

              send({
                type: 'done',
                message: assistantContent,
                result: execResult.result || null,
                toolCall: { tool: result.tool, params: result.params },
                conversationId: conv.id,
              });
            }
          } else {
            const assistantContent = result.message || contentBuffer || 'I received your message.';

            await prisma.chatMessage.create({
              data: {
                conversationId: conv.id,
                role: 'assistant',
                content: assistantContent,
                rawJson: JSON.stringify(result),
              },
            });

            await prisma.chatConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });

            send({
              type: 'done',
              message: assistantContent,
              data: result.data || null,
              conversationId: conv.id,
            });
          }

          await logAgentRun(conv.id, user, 'completed', { streaming: true });
        } catch (err) {
          const errMsg = err.message?.slice(0, 100) || '';
          const status = err.status || 500;
          console.error('[Stream] Error:', status, errMsg);
          const safeMessage = classifyAPIError(status, errMsg);
          send({ type: 'error', error: safeMessage });
          close();
        }
        close();
      })();
    },
    cancel() {
      aborted = true;
    },
  });

  // Update conversation timestamp
  await prisma.chatConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });

  return new Response(responseStream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
    },
  });
}

// ── Non-streaming AI result processor ─────────────────────────────────

async function processAIResult(aiResult, conv, user, body) {
  if (aiResult.type === 'tool_call') {
    const tool = getTool(aiResult.tool);

    if (!tool) {
      const content = `Unknown tool requested: ${aiResult.tool}`;
      await prisma.chatMessage.create({
        data: { conversationId: conv.id, role: 'assistant', content, errorMessage: 'Unknown tool' },
      });
      await prisma.chatConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });
      return NextResponse.json({ error: 'Unknown tool requested', conversationId: conv.id });
    }

    if (tool.dangerous || aiResult.requiresConfirmation) {
      const confirmation = await createConfirmation({
        conversationId: conv.id,
        user: {
          email: user.email,
          name: user.name,
          id: user.id,
          role: user.role,
        },
        action: aiResult.tool,
        params: aiResult.params || {},
        summary: aiResult.confirmSummary || `Execute ${aiResult.tool}?`,
      });

      const assistantContent = `${aiResult.message || ''}\n\n*This action requires confirmation.*`;

      await prisma.chatMessage.create({
        data: {
          conversationId: conv.id,
          role: 'assistant',
          content: assistantContent,
          rawJson: JSON.stringify(aiResult),
        },
      });

      await prisma.chatConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });

      return NextResponse.json({
        type: 'tool_call',
        requiresConfirmation: true,
        confirmation: {
          token: confirmation.token,
          action: aiResult.tool,
          summary: confirmation.summary,
        },
        message: assistantContent,
        conversationId: conv.id,
      });
    }

    // Execute directly
    const execResult = await executeTool(aiResult.tool, aiResult.params || {}, user, aiResult.message);
    const assistantContent = aiResult.message || execResult.message || 'Done.';

    await prisma.chatMessage.create({
      data: {
        conversationId: conv.id,
        role: 'assistant',
        content: assistantContent,
        rawJson: JSON.stringify({ tool: aiResult.tool, params: aiResult.params, result: execResult }),
      },
    });

    await prisma.chatConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });
    await logAgentRun(conv.id, user, 'completed', { tool: aiResult.tool });

    return NextResponse.json({
      type: 'tool_call',
      message: assistantContent,
      result: execResult.result || null,
      toolCall: { tool: aiResult.tool, params: aiResult.params },
      conversationId: conv.id,
    });
  }

  // Plain respond
  const assistantContent = aiResult.message || 'I can help you with hotel operations. What would you like to know?';

  await prisma.chatMessage.create({
    data: {
      conversationId: conv.id,
      role: 'assistant',
      content: assistantContent,
      rawJson: JSON.stringify(aiResult),
    },
  });

  await prisma.chatConversation.update({ where: { id: conv.id }, data: { updatedAt: new Date() } });
  await logAgentRun(conv.id, user, 'completed', { respond: true });

  return NextResponse.json({
    type: 'respond',
    message: assistantContent,
    data: aiResult.data || null,
    conversationId: conv.id,
  });
}

// ── Secure confirmation execution ─────────────────────────────────────

async function handleConfirmationExecution(token, user) {
  const { executeConfirmation } = await import('@/services/confirmations');
  const result = await executeConfirmation(token, user);

  if (!result.valid) {
    return NextResponse.json({ error: result.error }, { status: 403 });
  }

  await logAgentRun(result.record?.conversationId || 'unknown', user, 'confirmation_executed', {
    action: result.record?.action,
  });

  return NextResponse.json({
    type: 'confirmation_executed',
    message: result.result?.message || 'Action completed.',
    result: result.result?.result || null,
  });
}

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
