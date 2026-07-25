import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../../auth/[...nextauth]/route';
import {
  validateConfirmation,
  approveConfirmation,
  executeConfirmation,
  rejectConfirmation,
} from '@/services/confirmations';
import { getUserRole } from '@/services/permissions';

export async function POST(request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { token, action } = body;

    if (!token) {
      return NextResponse.json({ error: 'Token is required' }, { status: 400 });
    }

    if (!action || !['approve', 'execute', 'reject'].includes(action)) {
      return NextResponse.json({ error: 'Action must be: approve, execute, reject' }, { status: 400 });
    }

    const user = {
      email: session.user.email,
      name: session.user.name || session.user.email,
      role: getUserRole(session.user),
      id: session.user.id,
    };

    switch (action) {
      case 'approve': {
        const result = await approveConfirmation(token, user);
        if (!result.valid) {
          return NextResponse.json({ error: result.error }, { status: 403 });
        }
        return NextResponse.json({ success: true, message: 'Confirmation approved.', token });
      }

      case 'execute': {
        const result = await executeConfirmation(token, user);
        if (!result.valid) {
          const status = result.error?.includes('expired') ? 410
            : result.error?.includes('used') ? 409
            : 403;
          return NextResponse.json({ error: result.error }, { status });
        }
        return NextResponse.json({
          success: true,
          message: result.result?.message || 'Action executed.',
          result: result.result?.result || null,
        });
      }

      case 'reject': {
        const result = await rejectConfirmation(token, user);
        return NextResponse.json({ success: true, message: 'Confirmation rejected.', token });
      }

      default:
        return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
  } catch (err) {
    console.error('[confirm POST]', err.message?.slice(0, 200));
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
