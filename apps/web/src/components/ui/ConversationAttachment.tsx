'use client';

import { useEffect, useState } from 'react';
import { fetchAttachment } from '@/lib/api';

type Props = { kind: 'audio' | 'image'; mediaUrl: string; businessId: string; conversationId: string; messageId: string };

export function ConversationAttachment({ kind, mediaUrl, businessId, conversationId, messageId }: Props) {
  const local = mediaUrl.startsWith('/uploads/');
  const [result, setResult] = useState<{ key: string; url?: string }>();
  const key = JSON.stringify([businessId, conversationId, messageId, mediaUrl]);
  useEffect(() => {
    if (!local) return;
    const controller = new AbortController();
    let url: string | undefined;
    fetchAttachment(conversationId, messageId, businessId, controller.signal).then(blob => {
      if (!controller.signal.aborted) {
        url = URL.createObjectURL(blob);
        setResult({ key, url });
      }
    }).catch(() => { if (!controller.signal.aborted) setResult({ key }); });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [businessId, conversationId, key, local, messageId]);

  const src = local ? (result?.key === key ? result.url : undefined) : mediaUrl;
  if (!src) return <span className="text-xs text-slate-400">{result?.key === key ? 'Attachment unavailable' : 'Loading attachment…'}</span>;
  return kind === 'image'
    ? <img src={src} alt="Customer attachment" loading="lazy" decoding="async" className="w-full max-h-60 object-cover" />
    : <audio controls className="max-w-full" src={src}>Audio playback is not supported by this browser.</audio>;
}
