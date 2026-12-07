import 'server-only';

import { isIP } from 'node:net';

import createClient, { type Client } from 'openapi-fetch';

import { currentSettings } from '../settings';

import type { paths } from './generated/public';

/**
 * The only way to the backend. A new client is built for every request; nothing is cached, and
 * only the headers below leave the frontend, plus `Authorization: Bearer <service credential>`
 * (Story 1.10), which comes from the settings and never from the incoming request: a browser's own
 * `authorization` is dropped like any other header not on the list. The request and response types
 * are generated from `contracts/public.json` (`npm run generate:types`) and never written by hand.
 * `x-session-token` carries the session token of the visitor's cookie (Story 1.9); the backend never
 * reads a cookie. `x-client-address` (Story 8.5) is never forwarded: the frontend sets it itself, after the list, from
 * the header its setting `GMSHIELD_CLIENT_ADDRESS_HEADER` names ({@link clientAddressFrom}).
 */
export const FORWARDED_HEADERS: readonly string[] = ['accept', 'accept-language', 'content-type', 'traceparent', 'x-session-token'];

/** The header that carries the visitor's IP address to the backend's guard (Story 8.5). */
export const CLIENT_ADDRESS = 'x-client-address';

/** A call that has not answered within this time fails. */
export const BACKEND_TIMEOUT_MS = 2000;

export type BackendClient = Client<paths>;

export type BackendClientOptions = {
  readonly baseUrl: string;
  /** The `traceparent` of this call (see `outgoingTraceparent`). */
  readonly traceparent: string;
  readonly timeoutMs?: number;
  /** The visitor's IP address for the backend's guard (see {@link clientAddressFrom}); null or absent sends none. */
  readonly clientAddress?: string | null;
  /** For tests only. */
  readonly fetch?: typeof globalThis.fetch;
};

/** A copy of the headers that keeps only {@link FORWARDED_HEADERS}. */
export function allowedHeaders(headers: Headers): Headers {
  const allowed = new Headers();
  for (const name of FORWARDED_HEADERS) {
    const value = headers.get(name);
    if (value !== null) {
      allowed.set(name, value);
    }
  }
  return allowed;
}

/**
 * The visitor's IP address (Story 8.5): the value of the incoming header `headerName` (the setting
 * `GMSHIELD_CLIENT_ADDRESS_HEADER`) when it is one literal IPv4 or IPv6 address; otherwise, or without the setting,
 * null. A list (`a, b`), a name or an IPv6 address with a zone id (`%`) is no address.
 */
export function clientAddressFrom(incoming: Headers | null | undefined, headerName: string | null): string | null {
  if (incoming === null || incoming === undefined || headerName === null) {
    return null;
  }
  const value = incoming.get(headerName)?.trim() ?? '';
  // An IPv6 zone id ("fe80::1%eth0") passes isIP, but the backend reads no zone and would drop the value.
  return value.includes('%') || isIP(value) === 0 ? null : value;
}

/** Adds the visitor's address to the headers a relay sends (Story 9.4), as {@link outgoingHeaders} does. */
export function addClientAddress(outgoing: Headers, incoming: Headers): void {
  const address = clientAddressFrom(incoming, currentSettings().clientAddressHeader);
  if (address !== null) {
    outgoing.set(CLIENT_ADDRESS, address);
  }
}

/** Passes on how long a refused request must wait (Story 9.4): whole seconds, else nothing. */
export function addRetryAfter(returned: Headers, answer: Headers): void {
  const wait = answer.get('retry-after');
  if (wait !== null && /^\d{1,6}$/.test(wait)) {
    returned.set('retry-after', wait);
  }
}

/**
 * The headers a call sends: the allowed ones, then the service credential of the settings, then the visitor's address
 * when there is one. A browser's own `x-client-address` never passes the list.
 */
export function outgoingHeaders(headers: Headers, credential: string, clientAddress: string | null = null): Headers {
  const outgoing = allowedHeaders(headers);
  outgoing.set('authorization', `Bearer ${credential}`);
  if (clientAddress !== null && isIP(clientAddress) !== 0) {
    outgoing.set(CLIENT_ADDRESS, clientAddress);
  }
  return outgoing;
}

export function createBackendClient(options: BackendClientOptions): BackendClient {
  const send = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? BACKEND_TIMEOUT_MS;
  // Read when the client is built: the start-up check has already refused a start without it.
  const credential = currentSettings().frontendCredential;
  const clientAddress = options.clientAddress ?? null;
  return createClient<paths>({
    baseUrl: options.baseUrl,
    headers: { traceparent: options.traceparent },
    fetch: async (request: Request) => {
      const init: RequestInit & { duplex?: 'half' } = {
        method: request.method,
        headers: outgoingHeaders(request.headers, credential, clientAddress),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]),
      };
      if (request.body !== null) {
        init.body = request.body;
        init.duplex = 'half';
      }
      return send(request.url, init);
    },
  });
}
