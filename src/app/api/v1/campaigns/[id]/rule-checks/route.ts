import type { NextRequest } from 'next/server';

import { createUnsavedRuleCheck, type NewRuleCheck } from '@/server/artifacts';
import { isContent, relayCheckStart, typedFields } from '@/server/check-relay';

/**
 * A check of a rule before it is saved (Story 7.5 part B): `{name, fields: [{name, value}], content}` as the GM is
 * typing it, checked against the campaign's rules in play by the backend through the typed client
 * (`src/server/artifacts.ts`), with the visitor's session, as {@link relayCheckStart} relays it. Anything but a JSON
 * object with a string name, a list of `{name, value}` strings and a string, null or absent content is refused here;
 * the backend decides the rest (the limits, the campaign).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { readonly params: Promise<{ readonly id: string }> };

/** The body as the backend takes it, or null when it is not one. */
function ruleOf(body: unknown): NewRuleCheck | null {
  const { name, fields, content } = body as Record<string, unknown>;
  const typed = typedFields(fields);
  if (typeof name !== 'string' || typed === null || !isContent(content)) {
    return null;
  }
  return { name, fields: typed, ...(content === undefined ? {} : { content }) };
}

export async function POST(request: NextRequest, context: Context): Promise<Response> {
  return relayCheckStart(request, context, ruleOf, createUnsavedRuleCheck);
}
