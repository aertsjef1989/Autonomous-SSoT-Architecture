import type { NextRequest } from 'next/server';
import {
  OWNER_COOKIE_NAME,
  isOwnerRequest,
  timingSafeEqualStr,
} from './auth/owner-guard';
import { GRANT_COOKIE_NAME, verifyGrantSessionCookie } from './grants-crypto';
import { getGrantStatusBySession } from './grants-store';

export { OWNER_COOKIE_NAME };

export function constantTimeSecretMatch(a: string, b: string): boolean {
  return timingSafeEqualStr(a, b);
}

export function isOwnerAuthenticated(request: NextRequest): boolean {
  return isOwnerRequest(request);
}

export async function verifyOwnerOrGrantSession(
  request: NextRequest
): Promise<{ authorized: true; role: 'owner' | 'grant' } | { authorized: false }> {
  if (isOwnerRequest(request)) {
    return { authorized: true, role: 'owner' };
  }
  const sessionSecret = process.env.GRANT_SESSION_SECRET ?? '';
  const grantCookie = request.cookies.get(GRANT_COOKIE_NAME)?.value ?? null;
  const claims = verifyGrantSessionCookie(sessionSecret, grantCookie);
  if (!claims) return { authorized: false };
  const summary = await getGrantStatusBySession(claims.gid, claims.jti);
  if (!summary || summary.status !== 'redeemed') return { authorized: false };
  return { authorized: true, role: 'grant' };
}
