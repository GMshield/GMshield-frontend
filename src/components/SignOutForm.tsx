'use client';

import type { ReactNode } from 'react';

import { signOutAction } from '@/app/sign-in/actions';
import { clearBrowserDrafts } from '@/client/browser-drafts';

/**
 * The "Sair" form of every signed-in screen (F19): before it submits, it removes the GM's unsent drafts, composer modes
 * and unsaved save cards from this browser ({@link clearBrowserDrafts}), then lets the Server Action sign out. Without
 * JavaScript the form still signs out; the sign-in screen removes them at its next scripted visit (`ClearBrowserDrafts`).
 */
export function SignOutForm({ className, children }: { readonly className?: string; readonly children: ReactNode }) {
  return (
    <form action={signOutAction} className={className} onSubmit={clearBrowserDrafts}>
      {children}
    </form>
  );
}
