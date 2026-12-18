import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const OWNER_COOKIE = 'balaerion_owner_session';

const SECURITY_HEADERS: Array<[string, string]> = [
  ['X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet, noimageindex'],
  ['Referrer-Policy', 'no-referrer'],
  ['X-Content-Type-Options', 'nosniff'],
  ['X-Frame-Options', 'DENY'],
  ['Permissions-Policy', 'camera=(), microphone=(self), geolocation=()'],
  [
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  ],
];

function applySecurityHeaders(response: NextResponse): NextResponse {
  for (const [k, v] of SECURITY_HEADERS) {
    response.headers.set(k, v);
  }
  return response;
}

function constantTimeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function constantTimeStringEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  return constantTimeBytesEqual(enc.encode(a), enc.encode(b));
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function resolveEdgeSigningKey(): Promise<string> {
  const grantSecret = (process.env.GRANT_SESSION_SECRET ?? '').trim();
  if (grantSecret.length >= 16) return grantSecret;
  const ownerSecret = (process.env.OWNER_ACCESS_SECRET ?? '').trim();
  if (ownerSecret.length < 16) return '';
  const data = new TextEncoder().encode(`balaerion-owner-cookie-v1:${ownerSecret}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function verifyOwnerHmacCookieEdge(token: string): Promise<boolean> {
  if (!token) return false;
  const signingKey = await resolveEdgeSigningKey();
  if (!signingKey) return false;

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) return false;

  const body = `${parts[0]}.${parts[1]}`;
  const providedSig = base64UrlToBytes(parts[2]);
  if (!providedSig) return false;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(signingKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const expectedSigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  const expectedSig = new Uint8Array(expectedSigBuf);
  if (!constantTimeBytesEqual(providedSig, expectedSig)) return false;

  const payloadBytes = base64UrlToBytes(parts[1]);
  if (!payloadBytes) return false;
  try {
    const payload = JSON.parse(new TextDecoder().decode(payloadBytes)) as {
      role?: string;
      sub?: string;
      exp?: number;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.role !== 'owner' || typeof payload.exp !== 'number' || payload.exp <= nowSec) {
      return false;
    }
    const allowedEmail = (process.env.ALLOWED_USER_EMAIL ?? '').trim().toLowerCase();
    if (allowedEmail && payload.sub && payload.sub !== 'owner') {
      return constantTimeStringEqual(payload.sub.toLowerCase(), allowedEmail);
    }
    return true;
  } catch {
    return false;
  }
}

async function hasValidOwnerAuth(request: NextRequest): Promise<boolean> {
  const cookieVal = request.cookies.get(OWNER_COOKIE)?.value ?? '';
  if (cookieVal && (await verifyOwnerHmacCookieEdge(cookieVal))) {
    return true;
  }
  const ownerSecret = (process.env.OWNER_ACCESS_SECRET ?? '').trim();
  const authHeader = request.headers.get('authorization') ?? '';
  const bearerVal = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return Boolean(ownerSecret.length >= 16 && bearerVal && constantTimeStringEqual(bearerVal, ownerSecret));
}

function hasValidCronBearer(request: NextRequest): boolean {
  const expected = (process.env.CRON_SECRET ?? '').trim();
  const auth = request.headers.get('authorization') ?? '';
  if (!expected || !auth.startsWith('Bearer ')) return false;
  return constantTimeStringEqual(auth.slice(7).trim(), expected);
}

function hasValidSyncSecret(request: NextRequest): boolean {
  const expected = (process.env.SYNC_WEBHOOK_SECRET ?? '').trim();
  const header = (request.headers.get('x-sync-secret') ?? '').trim();
  if (!expected || !header) return false;
  return constantTimeStringEqual(header, expected);
}

function unauthorizedJson(message: string): NextResponse {
  return applySecurityHeaders(
    NextResponse.json(
      { error: message },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    )
  );
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Admin API routes: Owner HMAC cookie or Bearer OWNER_ACCESS_SECRET
  if (pathname.startsWith('/api/admin')) {
    if (!(await hasValidOwnerAuth(request))) {
      return unauthorizedJson('Unauthorized: Owner session required.');
    }
  }

  // 2. Private Ops Cron routes: Bearer CRON_SECRET or Owner session
  if (pathname === '/api/cron/monthly-digest' || pathname === '/api/career/cron/daily-hunt') {
    if (!hasValidCronBearer(request) && !(await hasValidOwnerAuth(request))) {
      return unauthorizedJson('Unauthorized: Valid CRON_SECRET or Owner session required.');
    }
  }

  // 3. Private Ops Sync/Gmail webhooks: x-sync-secret or Owner session
  if (
    pathname === '/api/finance/sync/from-sheets' ||
    pathname === '/api/career/sync/from-sheets' ||
    pathname === '/api/career/gmail-webhook'
  ) {
    if (!hasValidSyncSecret(request) && !(await hasValidOwnerAuth(request))) {
      return unauthorizedJson('Unauthorized: Valid x-sync-secret or Owner session required.');
    }
  }

  // 4. All other Finance, Career, Chat Threads, and Voice API routes: Owner session ONLY
  if (
    pathname.startsWith('/api/finance') ||
    pathname.startsWith('/api/career') ||
    pathname.startsWith('/api/chat/threads') ||
    pathname.startsWith('/api/voice')
  ) {
    const isAlreadyCheckedWebhook =
      pathname === '/api/career/cron/daily-hunt' ||
      pathname === '/api/finance/sync/from-sheets' ||
      pathname === '/api/career/sync/from-sheets' ||
      pathname === '/api/career/gmail-webhook';
    if (!isAlreadyCheckedWebhook && !(await hasValidOwnerAuth(request))) {
      return unauthorizedJson('Unauthorized: Owner session required.');
    }
  }

  // 5. Unified Telegram webhook: require timing-safe x-telegram-bot-api-secret-token at edge too
  if (pathname === '/api/telegram/webhook') {
    const expected = (process.env.TELEGRAM_WEBHOOK_SECRET ?? '').trim();
    const got = (request.headers.get('x-telegram-bot-api-secret-token') ?? '').trim();
    if (!expected || !got || !constantTimeStringEqual(got, expected)) {
      return unauthorizedJson('Unauthorized: Invalid Telegram webhook secret.');
    }
  }

  return applySecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ['/:path*'],
};
