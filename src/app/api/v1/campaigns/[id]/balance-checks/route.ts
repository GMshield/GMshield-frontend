import type { NextRequest } from 'next/server';

import { createUnsavedBalanceCheck, type NewBalanceCheck } from '@/server/artifacts';
import { isContent, relayCheckStart, typedFields } from '@/server/check-relay';

/**
 * A balance check of a finished draft before it is saved (Story 7.6 part B): `{name, recordType, fields: [{name,
 * value}], content}` as the draft's save confirmation has it, compared by the backend with the content of the same level
 * in the campaign's scope through the typed client (`src/server/artifacts.ts`), with the visitor's session, as
 * {@link relayCheckStart} relays it. Anything but a JSON object with a string name and type, a list of `{name, value}`
 * strings and a string, null or absent content is refused here; the backend decides the rest (the type offered, the
 * limits, the campaign).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { readonly params: Promise<{ readonly id: string }> };

/** The body as the backend takes it, or null when it is not one. */
function contentOf(body: unknown): NewBalanceCheck | null {
  const { name, recordType, fields, content } = body as Record<string, unknown>;
  const typed = typedFields(fields);
  if (typeof name !== 'string' || typeof recordType !== 'string' || typed === null || !isContent(content)) {
    return null;
  }
  return { name, recordType, fields: typed, ...(content === undefined ? {} : { content }) };
}

export async function POST(request: NextRequest, context: Context): Promise<Response> {
  return relayCheckStart(request, context, contentOf, createUnsavedBalanceCheck);
}
