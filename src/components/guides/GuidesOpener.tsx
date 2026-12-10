'use client';

import type { ReactNode } from 'react';

import { PillButton } from '../PillButton';

import { GUIDES_OPEN } from './guides';

/**
 * "Guias" in the account menu (modernization pass, 2026-12-10), shown on a phone only: there the bar has no room for
 * the guides' own button beside the campaign's name, so the way to the guides is a row of the account menu, where help
 * is looked for on a small screen. A press opens the same list of guides, which then spans the window under the bar.
 */
export function GuidesOpener({ children }: { readonly children: ReactNode }) {
  return (
    <PillButton aria-haspopup="true" onClick={() => window.dispatchEvent(new Event(GUIDES_OPEN))}>
      {children}
    </PillButton>
  );
}
