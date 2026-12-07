'use client';

import { useEffect } from 'react';

import { clearBrowserDrafts } from '@/client/browser-drafts';

/**
 * F19: mounted where this browser holds no session cookie (the sign-in screen, the landing page), so nobody is signed in
 * here: removes the drafts, modes and save cards that a sign-out, an ended session or a deleted account left behind.
 * Renders nothing.
 */
export function ClearBrowserDrafts() {
  useEffect(() => {
    clearBrowserDrafts();
  }, []);
  return null;
}
