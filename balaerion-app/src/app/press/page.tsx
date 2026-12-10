'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { SignalPressWorkspace } from '@/components/SignalPressWorkspace';
import { SignalPressAiAssistPanel } from '@/components/ai-assist/SignalPressAiAssistPanel';
import { exportPressToMarkdown } from '@/lib/press/export-markdown';
import { buildStudioDeckFromContent, saveHandoffToLocalStorage } from '@/lib/signal-handoff';
import type { PressDocument } from '@/lib/press/schema';

export default function SignalPressPage() {
  const router = useRouter();

  const handleSendDocToSlides = (doc: PressDocument) => {
    const md = exportPressToMarkdown(doc);
    const deck = buildStudioDeckFromContent({
      title: doc.meta.title,
      content: md,
      market: doc.meta.market,
      eyebrowPrefix: 'PRESS DOC',
      theme: doc.meta.themeId,
    });
    saveHandoffToLocalStorage(deck);
    router.push('/studio');
  };

  return (
    <SignalPressWorkspace
      assetBasePath="/press-assets"
      samplesBasePath="/press-samples"
      slidesHref="/studio"
      onSendToSlides={handleSendDocToSlides}
      renderWorkspaceSlot={({ doc, commitDoc }) => (
        <SignalPressAiAssistPanel doc={doc} commitDoc={commitDoc} />
      )}
    />
  );
}
