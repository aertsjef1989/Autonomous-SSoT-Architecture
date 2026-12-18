import 'server-only';
import crypto from 'crypto';
import { cookies } from 'next/headers';
import type { NextRequest, NextResponse } from 'next/server';

export const OWNER_COOKIE_NAME = 'balaerion_owner_session';
export const OWNER_SESSION_TTL_SECONDS = 8 * 3600;

export interface OwnerSessionPayload {
  role: 'owner';
  sub: string;
  iat: number;
  exp: number;
  jti: string;
}

/**
 * Constant-time UTF-8 string comparison using Node `crypto.timingSafeEqual`.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function resolveSigningSecret(env: NodeJS.ProcessEnv = process.env): string {
  const grantSecret = (env.GRANT_SESSION_SECRET ?? '').trim();
  if (grantSecret.length >= 16) return grantSecret;
  const ownerSecret = (env.OWNER_ACCESS_SECRET ?? '').trim();
  if (ownerSecret.length >= 16) {
    return crypto.createHash('sha256').update(`balaerion-owner-cookie-v1:${ownerSecret}`, 'utf8').digest('hex');
  }
  return '';
}

/**
 * Mints an opaque HMAC-SHA256 signed owner session cookie (`v1.<payloadB64Url>.<sigB64Url>`).
 * Never stores `OWNER_ACCESS_SECRET` in the cookie value.
 */
export function signOwnerSessionToken(
  opts?: { email?: string; ttlSeconds?: number; nowSec?: number },
  env: NodeJS.ProcessEnv = process.env
): string {
  const signingKey = resolveSigningSecret(env);
  if (!signingKey) {
    throw new Error('GRANT_SESSION_SECRET (or OWNER_ACCESS_SECRET >= 16 chars) must be configured.');
  }
  const nowSec = opts?.nowSec ?? Math.floor(Date.now() / 1000);
  const ttl = opts?.ttlSeconds ?? OWNER_SESSION_TTL_SECONDS;
  const allowedEmail = (env.ALLOWED_USER_EMAIL ?? '').trim().toLowerCase();
  const sub = (opts?.email ?? allowedEmail) || 'owner';

  const payload: OwnerSessionPayload = {
    role: 'owner',
    sub,
    iat: nowSec,
    exp: nowSec + ttl,
    jti: crypto.randomBytes(12).toString('hex'),
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const body = `v1.${payloadB64}`;
  const sigB64 = crypto
    .createHmac('sha256', Buffer.from(signingKey, 'utf8'))
    .update(body, 'utf8')
    .digest('base64url');
  return `${body}.${sigB64}`;
}

export function verifyOwnerSessionToken(
  token: string | undefined | null,
  nowSec = Math.floor(Date.now() / 1000),
  env: NodeJS.ProcessEnv = process.env
): OwnerSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const signingKey = resolveSigningSecret(env);
  if (!signingKey) return null;

  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1' || !parts[1] || !parts[2]) return null;

  const body = `${parts[0]}.${parts[1]}`;
  const expectedSig = crypto
    .createHmac('sha256', Buffer.from(signingKey, 'utf8'))
    .update(body, 'utf8')
    .digest();

  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(parts[2], 'base64url');
  } catch {
    return null;
  }
  if (providedSig.length !== expectedSig.length || !crypto.timingSafeEqual(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as Partial<OwnerSessionPayload>;
    if (
      parsed.role !== 'owner' ||
      typeof parsed.sub !== 'string' ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.jti !== 'string' ||
      !Number.isFinite(parsed.exp)
    ) {
      return null;
    }
    if (parsed.exp <= nowSec) return null;

    const allowedEmail = (env.ALLOWED_USER_EMAIL ?? '').trim().toLowerCase();
    if (allowedEmail && parsed.sub !== 'owner' && !timingSafeEqualStr(parsed.sub.toLowerCase(), allowedEmail)) {
      return null;
    }

    return {
      role: 'owner',
      sub: parsed.sub,
      iat: parsed.iat,
      exp: parsed.exp,
      jti: parsed.jti,
    };
  } catch {
    return null;
  }
}

export function verifyOwnerSecret(candidate: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const expected = (env.OWNER_ACCESS_SECRET ?? '').trim();
  if (expected.length < 16 || !candidate) return false;
  return timingSafeEqualStr(candidate, expected);
}

export function verifyAllowedEmail(email: string | undefined | null, env: NodeJS.ProcessEnv = process.env): boolean {
  const allowed = (env.ALLOWED_USER_EMAIL ?? '').trim().toLowerCase();
  if (!allowed) return true;
  if (!email) return false;
  return timingSafeEqualStr(email.trim().toLowerCase(), allowed);
}

export function setOwnerSessionCookie(
  response: NextResponse,
  request: NextRequest,
  opts?: { email?: string }
): void {
  const token = signOwnerSessionToken({ email: opts?.email });
  const isSecure =
    process.env.NODE_ENV === 'production' &&
    (request.nextUrl.protocol === 'https:' || Boolean(process.env.VERCEL));

  response.cookies.set({
    name: OWNER_COOKIE_NAME,
    value: token,
    httpOnly: true,
    secure: isSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: OWNER_SESSION_TTL_SECONDS,
  });
}

export function clearOwnerSessionCookie(response: NextResponse, request: NextRequest): void {
  const isSecure =
    process.env.NODE_ENV === 'production' &&
    (request.nextUrl.protocol === 'https:' || Boolean(process.env.VERCEL));

  response.cookies.set({
    name: OWNER_COOKIE_NAME,
    value: '',
    httpOnly: true,
    secure: isSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function isOwnerRequest(request: NextRequest, env: NodeJS.ProcessEnv = process.env): boolean {
  const cookieVal = request.cookies.get(OWNER_COOKIE_NAME)?.value ?? '';
  if (verifyOwnerSessionToken(cookieVal, undefined, env)) return true;

  const authHeader = request.headers.get('authorization') ?? '';
  const bearerVal = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  return Boolean(bearerVal && verifyOwnerSecret(bearerVal, env));
}

export async function isOwnerServerSession(env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  try {
    const store = cookies();
    const cookieVal = store.get(OWNER_COOKIE_NAME)?.value ?? '';
    return Boolean(verifyOwnerSessionToken(cookieVal, undefined, env));
  } catch {
    return false;
  }
}

export function verifyCronSecretHeader(request: Request, env: NodeJS.ProcessEnv = process.env): boolean {
  const expected = (env.CRON_SECRET ?? '').trim();
  const auth = request.headers.get('authorization') ?? '';
  if (!expected || !auth.startsWith('Bearer ')) return false;
  return timingSafeEqualStr(auth.slice(7).trim(), expected);
}

export function verifySyncSecretHeader(request: Request, env: NodeJS.ProcessEnv = process.env): boolean {
  const expected = (env.SYNC_WEBHOOK_SECRET ?? '').trim();
  const header = request.headers.get('x-sync-secret') ?? '';
  if (!expected || !header) return false;
  return timingSafeEqualStr(header.trim(), expected);
}

export function verifyTelegramSecretHeader(request: Request, env: NodeJS.ProcessEnv = process.env): boolean {
  const expected = (env.TELEGRAM_WEBHOOK_SECRET ?? '').trim();
  const header = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (!expected || !header) return false;
  return timingSafeEqualStr(header.trim(), expected);
}

export function isTelegramOwnerUserId(fromId: number | string | undefined | null, env: NodeJS.ProcessEnv = process.env): boolean {
  const expected = (env.TELEGRAM_OWNER_ID ?? '').trim();
  if (!expected || fromId === undefined || fromId === null) return false;
  return timingSafeEqualStr(String(fromId).trim(), expected);
}
