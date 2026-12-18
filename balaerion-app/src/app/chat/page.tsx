import { cookies } from 'next/headers';
import { isOwnerServerSession } from '@/lib/auth/owner-guard';
import { GRANT_COOKIE_NAME, verifyGrantSessionCookie } from '@/lib/grants-crypto';
import { isPrivateOpsConfigured } from '@/lib/supabase/private-ops';
import { ChatWorkbenchClient } from '@/components/chat/ChatWorkbenchClient';

export const dynamic = 'force-dynamic';

export default async function BalerionChatPage() {
  const isOwner = await isOwnerServerSession();
  let role: 'owner' | 'grant' | 'visitor' = 'visitor';

  if (isOwner) {
    role = 'owner';
  } else {
    const store = cookies();
    const grantCookie = store.get(GRANT_COOKIE_NAME)?.value ?? null;
    const claims = verifyGrantSessionCookie(process.env.GRANT_SESSION_SECRET ?? '', grantCookie);
    if (claims) role = 'grant';
  }

  return (
    <ChatWorkbenchClient
      role={role}
      dbConfigured={isOwner && isPrivateOpsConfigured()}
    />
  );
}
