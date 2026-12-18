import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { normalizeChatLane, runOwnerChatTurn } from '@/lib/chat/engine';
import { GRANT_COOKIE_NAME, verifyGrantSessionCookie } from '@/lib/grants-crypto';
import {
  checkGlobalDailyTokenCapAlerts,
  reconcileGrantTokens,
  reserveGrantTokensAtomic,
} from '@/lib/grants-store';
import { enforcePreDispatchGate, normalizeLane, type LaneInput } from '@/lib/lane-guard';
import { retrieveWorkspaceContext, type GroundedCitation } from '@/lib/llm/hybrid-retrieval';
import { dispatchLlmRequest, type LlmMessage } from '@/lib/llm/router';
import { stripEmEnDashes } from '@/lib/press/cv-schema';
import { isOwnerAuthenticated } from '@/lib/session-access';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function buildGroundedReplayReply(
  mode: string,
  lane: string,
  prompt: string,
  citations: GroundedCitation[],
  unauthedNote?: string
): string {
  const prefix = `[REPLAY | mode=${mode} | lane=${lane}]`;
  if (citations.length > 0) {
    const citeSummary = citations
      .slice(0, 3)
      .map(
        (c) =>
          `[${c.docId}${c.isStale ? ' | REVIEW_DUE' : ''}] ${c.title} (${c.market}): ${c.snippet.replace(/\s+/g, ' ').slice(0, 190)}...`
      )
      .join('\n- ');
    return `${prefix} Grounded context matched for "${prompt.slice(0, 80)}":\n- ${citeSummary}${unauthedNote ? `\n\n${unauthedNote}` : ''}`;
  }
  return `${prefix} Pre-dispatch PII gate passed.${unauthedNote ? ` ${unauthedNote}` : ''}`;
}

function createSseResponse(payload: Record<string, unknown>, text: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      send('meta', payload);
      // Stream chunks smoothly in 120-char slices so the client renders incrementally
      const clean = stripEmEnDashes(text);
      const chunkSize = 120;
      for (let i = 0; i < clean.length; i += chunkSize) {
        send('delta', { text: clean.slice(i, i + chunkSize) });
      }
      send('done', { ...payload, reply: clean });
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
    },
  });
}

export async function POST(request: NextRequest) {
  let body: {
    prompt?: unknown;
    lane?: unknown;
    chatLane?: unknown;
    threadId?: unknown;
    stream?: unknown;
    inputModality?: unknown;
    provider?: unknown;
    model?: unknown;
    mode?: unknown;
    pillar?: unknown;
    market?: unknown;
    activeDocId?: unknown;
    syndicateContext?: unknown;
    systemPrompt?: unknown;
    history?: unknown;
    reserveWeighted?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  if (!prompt) {
    return NextResponse.json({ error: 'Prompt is required.' }, { status: 400 });
  }
  if (prompt.length > 16000) {
    return NextResponse.json({ error: 'Prompt exceeds per-request input limit (16,000 chars).' }, { status: 413 });
  }

  const wantsStream =
    body.stream === true || (request.headers.get('accept') ?? '').includes('text/event-stream');

  const ownerAuth = isOwnerAuthenticated(request);
  const sessionSecret = process.env.GRANT_SESSION_SECRET ?? '';
  const grantToken = request.cookies.get(GRANT_COOKIE_NAME)?.value ?? null;
  const claims = ownerAuth ? null : verifyGrantSessionCookie(sessionSecret, grantToken);

  const priorTurns: LlmMessage[] = Array.isArray(body.history)
    ? body.history
        .slice(-16)
        .filter(
          (m): m is { role: 'user' | 'assistant'; content: string } =>
            Boolean(
              m &&
                typeof m === 'object' &&
                ((m as { role?: string }).role === 'user' || (m as { role?: string }).role === 'assistant') &&
                typeof (m as { content?: unknown }).content === 'string'
            )
        )
        .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))
    : [];

  // Path A: Owner Multi-Turn Chatbot / Panel Engine (used by `/chat`)
  if (typeof body.chatLane === 'string' || typeof body.threadId === 'string' || wantsStream) {
    const requestedChatLane = normalizeChatLane(body.chatLane ?? body.lane);

    if (!ownerAuth) {
      // Approved BLR-... grant holders: ephemeral quota-capped ONLY (NO Panel, NO Private Ops DB, NO Voice)
      if (claims) {
        if (requestedChatLane === 'panel' || requestedChatLane === 'career') {
          return NextResponse.json(
            {
              replay: true,
              error: 'Panel 3x AI and Career lanes are Owner-only. Use auto/fast/eu_sovereign.',
            },
            { status: 403, headers: { 'Cache-Control': 'no-store' } }
          );
        }
        // Fall through to quota-capped grant path below!
      } else {
        const demoReply = `[DEMO REPLAY | lane=${requestedChatLane}] Balerion live chat requires an Owner session (/admin) or single-use Visitor Grant (/redeem). Zero LLM or Private Ops DB calls were executed.`;
        if (wantsStream) {
          return createSseResponse(
            {
              replay: true,
              grantAuthorized: false,
              ownerUnlimited: false,
              lane: requestedChatLane,
              provider: null,
              model: null,
              threadId: null,
              citations: [],
            },
            demoReply
          );
        }
        return NextResponse.json(
          { replay: true, reply: demoReply, lane: requestedChatLane },
          { status: 401, headers: { 'Cache-Control': 'no-store' } }
        );
      }
    }

    if (ownerAuth) {
      const turn = await runOwnerChatTurn({
        prompt,
        lane: requestedChatLane,
        channel: 'web',
        threadId: typeof body.threadId === 'string' ? body.threadId : null,
        inputModality: body.inputModality === 'voice' ? 'voice' : 'text',
        inlineHistory: priorTurns,
        preferredProviderId: typeof body.provider === 'string' ? body.provider : undefined,
      });

      const meta = {
        replay: turn.replay,
        grantAuthorized: true,
        ownerUnlimited: true,
        threadId: turn.threadId,
        lane: turn.lane,
        provider: turn.providerId,
        model: turn.modelId,
        citations: turn.citations,
        panelMembers: turn.panelMembers ?? null,
        fallbackReason: turn.fallbackReason ?? null,
      };

      if (wantsStream) {
        return createSseResponse(meta, turn.reply);
      }
      return NextResponse.json(
        { ...meta, reply: turn.reply },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }
  }

  // Path B: Existing P1-P3 Pillar Chat (SSoT / Balaerion / Syndicate / FloatingChat) + Grant Quota
  const laneInput: LaneInput =
    body.lane === 'general' || body.chatLane === 'auto' || body.chatLane === 'fast' || body.chatLane === 'reasoning'
      ? 'general'
      : body.lane === 'safe' || body.lane === 'eu' || body.chatLane === 'eu_sovereign'
        ? 'eu'
        : 'eu';
  const lane = normalizeLane(laneInput, 'safe');
  const preferredProvider =
    typeof body.provider === 'string' && body.provider.trim().length > 0
      ? body.provider.trim()
      : lane === 'safe'
        ? 'mistral'
        : 'groq';
  const modelOverride =
    typeof body.model === 'string' && body.model.trim().length > 0 ? body.model.trim() : undefined;
  const mode = typeof body.mode === 'string' ? body.mode : 'general';
  const pillar =
    body.pillar === 'ssot' || body.pillar === 'prospecthub' || body.pillar === 'syndicate'
      ? body.pillar
      : undefined;
  const market = typeof body.market === 'string' ? body.market : 'ALL';
  const activeDocId =
    typeof body.activeDocId === 'string' && body.activeDocId.trim() ? body.activeDocId.trim() : undefined;
  const syndicateContext =
    typeof body.syndicateContext === 'string' && body.syndicateContext.trim()
      ? body.syndicateContext.trim().slice(0, 4000)
      : undefined;
  const customSystemPrompt =
    typeof body.systemPrompt === 'string' && body.systemPrompt.trim().length > 0
      ? body.systemPrompt.trim().slice(0, 4000)
      : '';

  const combinedInputForPii = [customSystemPrompt, ...priorTurns.map((t) => t.content), prompt]
    .filter(Boolean)
    .join('\n');

  const gate = enforcePreDispatchGate(laneInput, preferredProvider, combinedInputForPii);
  if (!gate.allowed) {
    return NextResponse.json({ blocked: true, error: gate.reason }, { status: 403 });
  }

  const authorizedForLive = ownerAuth || Boolean(claims);

  const retrieved = pillar
    ? await retrieveWorkspaceContext({
        query: prompt,
        pillar,
        market,
        activeDocId,
        syndicateContext,
        topK: 5,
        authorizedForLiveCorpus: authorizedForLive,
      })
    : { chunks: [], citations: [] as GroundedCitation[] };

  const staleWarning = retrieved.citations.some((c) => c.isStale);

  const slashMap: Array<[string, string]> = [
    ['/find-faceted', 'Command /find-faceted: run a deterministic multi-facet filter across market, category, and vertical in the grounded SSoT chunks and cite [DOC_ID].'],
    ['/find', 'Command /find (Core Utility 1/14): return top 3 matching SSoT pages from grounded chunks, appending explicit staleness warnings if REVIEW_DUE, and cite [DOC_ID].'],
    ['/my-pages', 'Command /my-pages (Core Utility 2/14): list grounded SSoT playbooks within the caller market scope with verification status badges and cite [DOC_ID].'],
    ['/health', 'Command /health (Core Utility 3/14): evaluate the v2 stepped health score (Healthy >= 80, Day 15-30 overdue = 72 Needs Review) and metadata hygiene for the cited [DOC_ID].'],
    ['/gap', 'Command /gap (Core Utility 4/14): identify missing coverage, unverified assumptions, or REVIEW_DUE staleness gaps across the retrieved SSoT chunks for Gap Tracker (T3).'],
    ['/review', 'Command /review (Core Utility 5/14): guide a view-only agent (AGT) self-review verification checklist for the pinned/retrieved [DOC_ID].'],
    ['/admin-faults', 'Command /admin-faults (Core Utility 6/14): summarize relevant governance fault classes (F-001 to F-029) and self-healing controls (SC-001..SC-005, DT-001..DT-005, HB-001).'],
    ['/admin-users', 'Command /admin-users (Core Utility 7/14): summarize role/scope access boundaries across the 6 operating roles (AGT..ADM) and 5 internal tiers (I-0..I-4).'],
    ['/ask', 'Command /ask (Domain Extension 8/14): answer directly from grounded SSoT chunks with inline [DOC_ID] citations and a concise 2-line executive takeaway.'],
    ['/check', 'Command /check (Domain Extension 9/14): audit the commercial scenario against grounded SSoT rules, list PASS vs FAIL items and gating blockers, and cite [DOC_ID].'],
    ['/policy', 'Command /policy (Domain Extension 11/14): extract governing market policy obligations and return an Open, Gated, or Prohibited verdict citing [DOC_ID].'],
    ['/market', 'Command /market (Domain Extension 12/14): provide a localized market overview, language/consent rules, and key playbook references [DOC_ID] for the requested country code.'],
    ['/vertical', 'Command /vertical (Domain Extension 13/14): return localized industry vertical guidance, creative/catalog rules, and regulatory disclosures citing [DOC_ID].'],
    ['/reconcile', 'Command /reconcile (Domain Extension 14/14): audit state alignment, market scoping, and staleness across retrieved SSoT playbooks (SC-003 / SC-004 check).'],
  ];
  const slashInstruction = slashMap.find(([prefix]) => prompt.toLowerCase().startsWith(prefix))?.[1] ?? '';

  const contextBlock =
    retrieved.citations.length > 0
      ? `\n\n[GROUNDED WORKSPACE CONTEXT]\n${retrieved.citations
          .map(
            (c) =>
              `Source [${c.docId}] (${c.market} | status=${c.status}${c.isStale ? ' | STALE_WARNING' : ''}) - ${c.title}:\n${c.snippet}`
          )
          .join('\n\n')}\n[END GROUNDED WORKSPACE CONTEXT]\nCite sources inline as [DOC_ID]. If any cited source has STALE_WARNING, explicitly note that human verification is due.`
      : '';

  const safeContextBlock = contextBlock
    .replace(/\b([A-Z0-9._%+-]+)@([A-Z0-9.-]+\.[A-Z]{2,})\b/gi, '$1@redacted.example')
    .replace(/\b(BE|NL|DE|FR|ES|IT|PT)\s?0?\d{3}[.\s]?\d{3}[.\s]?\d{3}\b/gi, '$1-REDACTED-VAT');

  const baseSystemContent = `${
    customSystemPrompt ||
    'You are a concise systems engineering and commercial architecture assistant. Ground answers in provided context, cite [DOC_ID] when available, and keep guidance clear and actionable.'
  } ${slashInstruction} Never use em dashes or en dashes.${safeContextBlock}`;

  const messages: LlmMessage[] = [
    { role: 'system', content: baseSystemContent },
    ...priorTurns.slice(-8),
    { role: 'user', content: prompt },
  ];

  if (ownerAuth) {
    const dispatched = await dispatchLlmRequest({
      lane: laneInput,
      preferredProviderId: preferredProvider,
      modelOverride,
      mode,
      messages,
      maxOutputTokens: 950,
      temperature: 0.2,
    });

    if (!dispatched.replay && dispatched.usedTokensWeighted > 0) {
      void checkGlobalDailyTokenCapAlerts(dispatched.usedTokensWeighted);
    }

    const replyText = stripEmEnDashes(
      dispatched.replay && retrieved.citations.length > 0
        ? buildGroundedReplayReply(mode, dispatched.lane, prompt, retrieved.citations)
        : dispatched.content
    );

    return NextResponse.json(
      {
        replay: dispatched.replay,
        grantAuthorized: true,
        ownerUnlimited: true,
        lane: dispatched.lane,
        provider: dispatched.providerId,
        model: dispatched.pinnedModelId,
        fallbackReason: dispatched.fallbackReason ?? null,
        citations: retrieved.citations,
        staleWarning,
        chargedTokensWeighted: 0,
        remainingTokensWeighted: null,
        remainingCalls: null,
        reply: replyText,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!claims) {
    return NextResponse.json(
      {
        replay: true,
        citations: retrieved.citations,
        staleWarning,
        error: 'Live AI calls require a redeemed single-use grant (/redeem) or Owner session (/admin). Serving Replay response.',
        reply: buildGroundedReplayReply(
          mode,
          lane,
          prompt,
          retrieved.citations,
          'Redeem a single-use grant on /redeem or unlock Owner Console on /admin to enable Live AI calls.'
        ),
      },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const estimatedInputTokens = Math.max(50, Math.ceil(combinedInputForPii.length / 3.5));
  const requestedReserve =
    typeof body.reserveWeighted === 'number' && Number.isFinite(body.reserveWeighted)
      ? Math.floor(body.reserveWeighted)
      : estimatedInputTokens + 650;
  const reserveWeighted = Math.max(200, Math.min(requestedReserve, 6000));

  const reservation = await reserveGrantTokensAtomic(claims.gid, claims.jti, reserveWeighted);
  if (!reservation.allowed) {
    if (reservation.circuitOpen || reservation.reason === 'GLOBAL_DAILY_CIRCUIT_OPEN') {
      void checkGlobalDailyTokenCapAlerts(0);
    }
    const status = reservation.reason === 'GRANT_SESSION_INVALID' || reservation.reason === 'GRANT_EXPIRED' ? 401 : 429;
    return NextResponse.json(
      {
        replay: true,
        budgetExhausted: status === 429,
        budgetReason: reservation.reason,
        circuitOpen: reservation.circuitOpen,
        citations: retrieved.citations,
        staleWarning,
        remainingTokensWeighted: reservation.remainingTokens,
        remainingCalls: reservation.remainingCalls,
        error: `Live call blocked (${reservation.reason}). Serving deterministic Replay response.`,
        reply: buildGroundedReplayReply(
          mode,
          lane,
          prompt,
          retrieved.citations,
          `Grant budget or global circuit limit reached (${reservation.reason}).`
        ),
      },
      { status, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const holdReservationForTest = !process.env.VERCEL && process.env.P4_RESERVATION_HOLD_TEST === '1';
  const dispatched = await dispatchLlmRequest({
    lane: laneInput,
    preferredProviderId: preferredProvider,
    modelOverride,
    mode,
    messages,
    maxOutputTokens: 800,
    temperature: 0.2,
  });

  let actualCharged = reserveWeighted;
  if (!holdReservationForTest) {
    if (dispatched.replay) {
      await reconcileGrantTokens(claims.gid, reserveWeighted);
      actualCharged = 0;
    } else if (dispatched.usedTokensWeighted < reserveWeighted) {
      const refund = reserveWeighted - dispatched.usedTokensWeighted;
      await reconcileGrantTokens(claims.gid, refund);
      actualCharged = dispatched.usedTokensWeighted;
    }
  }
  if (!dispatched.replay && actualCharged > 0) {
    void checkGlobalDailyTokenCapAlerts(0);
  }

  const replyText = stripEmEnDashes(
    dispatched.replay && retrieved.citations.length > 0
      ? buildGroundedReplayReply(mode, dispatched.lane, prompt, retrieved.citations)
      : dispatched.content
  );

  const responsePayload = {
    replay: dispatched.replay,
    grantAuthorized: true,
    ownerUnlimited: false,
    lane: dispatched.lane,
    provider: dispatched.providerId,
    model: dispatched.pinnedModelId,
    fallbackReason: dispatched.fallbackReason ?? null,
    citations: retrieved.citations,
    staleWarning,
    chargedTokensWeighted: actualCharged,
    remainingTokensWeighted: reservation.remainingTokens + (reserveWeighted - actualCharged),
    remainingCalls: reservation.remainingCalls,
    reply: replyText,
  };

  if (wantsStream) {
    return createSseResponse(responsePayload, replyText);
  }

  return NextResponse.json(responsePayload, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
