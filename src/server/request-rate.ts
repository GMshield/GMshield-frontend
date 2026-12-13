import 'server-only';

import { cache } from 'react';

import { PATH_HEADER } from './session-cookies';

/**
 * What a call refused for the request rate (Story 9.4) does, by the kind of request it is made for:
 *
 * - `router`: a signed-in page fetched by the router (a background refresh or a link). The call waits as told and is
 *   sent again, so the page already shown stays until the new one is there. All the calls of one request wait
 *   {@link WAIT_BUDGET_MS} at most.
 * - `document`: a signed-in page loaded by the browser. The page says how long to wait.
 * - null: anything else (an action, a relay, the proxy): the caller gets the refusal as any other.
 */
export type PageRead = 'router' | 'document' | null;

/** The folders of `src/app/(signed-in)` that hold pages. */
export const SIGNED_IN_SECTIONS: readonly string[] = [
  'account',
  'administration',
  'artifacts',
  'campaigns',
  'character-creation',
  'characters',
  'encounters',
  'files',
  'monsters',
  'questions',
  'records',
  'rules',
  'search',
  'stories',
  'systems',
];

export const WAIT_BUDGET_MS = 12_000;

export function pageReadOf(incoming: Headers | null): PageRead {
  const path = incoming?.get(PATH_HEADER) ?? null;
  // A page is a GET, which has no content type; a Server Action, with or without JavaScript, has one.
  if (incoming === null || path === null || incoming.has('content-type') || incoming.has('next-action')) {
    return null;
  }
  const section = path.split(/[/?#]/)[1] ?? '';
  if (!SIGNED_IN_SECTIONS.includes(section)) {
    return null;
  }
  return incoming.get('sec-fetch-dest') === 'empty' ? 'router' : 'document';
}

/** When this request stops waiting: one time for all its calls. */
const waitsUntil = cache(() => ({ at: Date.now() + WAIT_BUDGET_MS }));

/** Waits `seconds` when this request may still wait that long; answers whether it did. */
export async function waitedFor(seconds: number, deadline: { at: number } = waitsUntil()): Promise<boolean> {
  if (Date.now() + seconds * 1000 > deadline.at) {
    return false;
  }
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  return true;
}
