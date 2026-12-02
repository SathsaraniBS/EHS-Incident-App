// src/app/api/auth/change-password/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { TOKEN_COOKIE } from '@/lib/auth';

const BACKEND =
  process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';

export async function POST(req: NextRequest) {
  const token = req.cookies.get(TOKEN_COOKIE)?.value;
  if (!token) {
    return NextResponse.json({ detail: 'Not authenticated' }, { status: 401 });
  }

  let body: { old_password?: unknown; new_password?: unknown } | null = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ detail: 'Invalid request body' }, { status: 400 });
  }

  const oldPassword = body?.old_password;
  const newPassword = body?.new_password;
  if (typeof oldPassword !== 'string' || typeof newPassword !== 'string') {
    return NextResponse.json({ detail: 'Old and new passwords are required' }, { status: 400 });
  }

  try {
    const res = await fetch(`${BACKEND}/api/v1/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
      cache: 'no-store',
    });

    if (res.ok) {
      return NextResponse.json({ ok: true });
    }

    // FastAPI sends { detail: "..." }. Validation errors (422) send a list,
    // so only pass a message through when it is plain text.
    const data = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    const detail =
      typeof data?.detail === 'string' ? data.detail : 'Could not update the password. Check the details and try again.';

    // 401 = login token expired (the page shows "Sign in again").
    // Anything else, including a wrong old password (400), keeps its own message.
    const status = res.status === 422 ? 400 : res.status;
    return NextResponse.json({ detail }, { status });
  } catch {
    return NextResponse.json({ detail: 'Server unavailable' }, { status: 503 });
  }
}