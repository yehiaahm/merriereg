'use client';

import { useEffect } from 'react';

// Microsoft Clarity (free session recordings + heatmaps), storefront only —
// shows where shoppers stop at checkout. No-op until
// NEXT_PUBLIC_CLARITY_PROJECT_ID is set. The loader is Clarity's standard
// snippet rewritten as TypeScript, so there's still no inline <script> (see
// the CSP in next.config.mjs, which allows *.clarity.ms).
//
// Clarity masks what people type into form fields by default, so phone
// numbers and addresses are not recorded — only that a field was used.

const CLARITY_ID = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID?.trim() || '';

type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[][] };

declare global {
  interface Window {
    clarity?: ClarityFn;
  }
}

export function Clarity() {
  useEffect(() => {
    if (!CLARITY_ID || !/^[a-z0-9]{6,20}$/i.test(CLARITY_ID) || window.clarity) return;
    // Owner's / admin browsers (mr_notrack cookie) aren't recorded either.
    if (/(?:^|;\s*)mr_notrack=1(?:;|$)/.test(document.cookie)) return;
    const clarity: ClarityFn = function (...args: unknown[]) {
      (clarity.q = clarity.q || []).push(args);
    };
    window.clarity = clarity;
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.clarity.ms/tag/${encodeURIComponent(CLARITY_ID)}`;
    document.head.appendChild(script);
  }, []);
  return null;
}
