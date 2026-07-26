import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '../auth/[...nextauth]/route';
import {
  getCategories,
  addCategory,
  updateCategory,
  archiveCategory,
  restoreCategory,
  deleteCategory,
  StorageUnavailableError,
} from '@/services/categories';

async function getActor() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  return { email: session.user.email, name: session.user.name };
}

export async function GET() {
  try {
    const categories = await getCategories();
    return NextResponse.json(categories);
  } catch (err) {
    if (err instanceof StorageUnavailableError) {
      return NextResponse.json(
        { success: false, code: err.code, message: err.message },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const actor = await getActor();
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const { key, label, icon, color, description } = body;
    if (!label) {
      return NextResponse.json({ error: 'label is required' }, { status: 400 });
    }
    const cat = await addCategory({ key, label, icon, color, description }, actor);
    return NextResponse.json(cat, { status: 201 });
  } catch (err) {
    if (err instanceof StorageUnavailableError) {
      return NextResponse.json(
        { success: false, code: err.code, message: err.message },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}

export async function PUT(request) {
  try {
    const actor = await getActor();
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const { key, label, icon, sortOrder, description, color, action } = body;
    if (!key) {
      return NextResponse.json({ error: 'key is required' }, { status: 400 });
    }

    if (action === 'archive') {
      const cat = await archiveCategory(key, actor);
      return NextResponse.json(cat);
    }
    if (action === 'restore') {
      const cat = await restoreCategory(key, actor);
      return NextResponse.json(cat);
    }

    const cat = await updateCategory(key, { label, icon, sortOrder, description, color }, actor);
    return NextResponse.json(cat);
  } catch (err) {
    if (err instanceof StorageUnavailableError) {
      return NextResponse.json(
        { success: false, code: err.code, message: err.message },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}

export async function DELETE(request) {
  try {
    const actor = await getActor();
    if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const { key } = body;
    if (!key) {
      return NextResponse.json({ error: 'key is required' }, { status: 400 });
    }
    const result = await deleteCategory(key, actor);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof StorageUnavailableError) {
      return NextResponse.json(
        { success: false, code: err.code, message: err.message },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: err.message }, { status: 400 });
  }
}
