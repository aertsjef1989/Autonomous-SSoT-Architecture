import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  clearOwnerSessionCookie,
  setOwnerSessionCookie,
  verifyAllowedEmail,
  verifyOwnerSecret,
} from '@/lib/auth/owner-guard';
import { checkEndpointRateLimit } from '@/lib/grants-store';
import { extractTransientClientIp } from '@/lib/request-ip';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const ip = extractTransientClientIp(request);
  const rl = await checkEndpointRateLimit('owner_unlock', ip, 10, 3600);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many owner unlock attempts.' }, { status: rl.storeUnavailable ? 503 : 429 });
  }

  const ownerSecret = (process.env.OWNER_ACCESS_SECRET ?? '').trim();
  if (ownerSecret.length < 16) {
    return NextResponse.json({ error: 'Owner console disabled (OWNER_ACCESS_SECRET unset).' }, { status: 503 });
  }

  let body: { secret?: unknown; email?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const candidate = typeof body.secret === 'string' ? body.secret.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : undefined;

  if (!verifyOwnerSecret(candidate)) {
    return NextResponse.json({ error: 'Invalid owner secret.' }, { status: 401 });
  }
  if (email && !verifyAllowedEmail(email)) {
    return NextResponse.json({ error: 'Email is not authorized for Owner access.' }, { status: 403 });
  }

  const res = NextResponse.json(
    { ok: true, role: 'owner' },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
  setOwnerSessionCookie(res, request, { email });
  return res;
}

export async function DELETE(request: NextRequest) {
  const res = NextResponse.json({ ok: true }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
  clearOwnerSessionCookie(res, request);
  return res;
}
