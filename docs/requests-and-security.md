# Requests and security

How a request is handled before any page is built: the calls to the backend, the proxy that sets the security headers
and enforces the same-origin and allowed-hosts rules, `security.txt`, the health check, the logs, and how the
backend's rate limits are shown. Cookies of sign-in and sessions are in
[sign-in-and-sessions.md](sign-in-and-sessions.md); the settings are in [configuration.md](configuration.md).

## Backend calls

`src/server/backend/client.ts` builds a new client for every request, never
caches (`cache: 'no-store'`), gives up after 2 seconds, and sends only `accept`,
`accept-language`, `content-type`, `traceparent` and `x-session-token`, plus
`Authorization: Bearer <GMSHIELD_FRONTEND_CREDENTIAL>`, which comes from the settings
and never from the incoming request: the backend refuses every `/api/v1` call without it
(`service.unauthenticated`). It forwards the request's W3C `traceparent`
with a new span id, or starts a new trace. No browser code calls the backend, and no
`NEXT_PUBLIC_` variable exists.

## The proxy: headers, same-origin rule, allowed hosts

Every answer except Next.js's static files (`/_next/static`, `/_next/image`, `/favicon.ico` and
`/apple-icon.png`) and the upload relay (`/api/v1/uploads`, below), which the proxy's matcher skips, carries `Cache-Control: no-store`,
`X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, a `Permissions-Policy` that
turns off camera, microphone and geolocation, `Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Resource-Policy: same-origin` (Google's sign-in is a full-page redirect, which
needs no opener), `Strict-Transport-Security: max-age=15552000` (6 months, no `includeSubDomains`, no `preload`)
only when the first `X-Forwarded-Proto` value is `https`, never over plain HTTP, and a Content-Security-Policy that
allows the site's own origin only, with a new nonce per request for the inline scripts and
styles of Next.js and `'wasm-unsafe-eval'` on scripts, which allows compiling WebAssembly (the upload's
whole-file hash, hash-wasm) and no JavaScript eval (`frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`,
`form-action 'self' https://accounts.google.com`: the sign-in form's post is answered with a
redirect to Google). POST, PUT, PATCH and DELETE are refused with the 403 problem detail
`request.cross_origin` unless `Origin` is the site's own origin, or, without `Origin`,
`Sec-Fetch-Site` is `same-origin`. Behind a proxy that ends TLS, `X-Forwarded-Proto` gives the
scheme of the site's origin. Before all of this, when `GMSHIELD_ALLOWED_HOSTS` is set (Settings) and the
frontend is not in test mode, a request whose `Host` is not in it gets the 421 problem detail
`request.misdirected`, so the site's origin is never built from a host the site does not serve; the upload relay,
a turn's event stream and the check relays answer the same 421 themselves, and `isSameOrigin` is false for such a
host. The proxy also renews the session token (below), and names the
requested path in the request header `x-gmshield-path` (replacing any value the browser sent),
which the signed-in layout reads to come back to the same page after a session ends.

## security.txt

`GET /.well-known/security.txt` (RFC 9116) answers `text/plain; charset=utf-8`:
`Contact: mailto:` the `GMSHIELD_CONTACT_EMAIL` address, `Expires` 365 days after `next build` (its time is written
into the code as `GMSHIELD_BUILT_AT` by `next.config.ts`, never read at the request), `Preferred-Languages: en, pt`,
and `Canonical: https://<host>/.well-known/security.txt` only when the first entry of `GMSHIELD_ALLOWED_HOSTS` is
a public host name without a port. An image older than a year serves an expired file: release it again.

## Health check

`GET /api/health` answers 200 `{"status":"UP"}` only when the backend's
`/api/v1/version` is at least `MINIMUM_BACKEND_CONTRACT_VERSION` (`src/server/contract.ts`), and
503 `{"status":"DOWN"}` otherwise or when the backend does not answer within 2 seconds.

## Logs

One JSON object per line with `timestamp`, `level`, `traceId`, `unit` and `event`,
then ids, numbers, versions or error types: never content, never a secret.

## Slow down guessing and message abuse

Public contract 1.74.0. The backend refuses too many failed
sign-ins or current passwords, sign-ups or recovery requests with 429 `request.too_many_attempts`, and the requests
that mail at its day total with 429 `request.mail_limit`, both with `params.retryAfterSeconds`:

- Sign-in, sign-up, "Enviar de novo", recovery and the password and email forms on `/account` show it above the form,
  with what was typed kept and no field marked, as any other refusal (`errorText`): "Muitas tentativas. Tente de novo
  em 2 minutos." or "Não conseguimos enviar e-mails agora. Tente de novo em 3 horas." (`errors.codes.request.*`).
  `errorText` fills `{wait}` from `retryAfterSeconds` (`waitText`): whole minutes rounded up, at least one, and whole
  hours rounded up above 90 minutes, in the interface's language (`Intl.NumberFormat` units). A 429 without a usable
  wait shows the request category's text.
- The visitor's address: `backend/client.ts` never forwards `x-client-address` (it is not on `FORWARDED_HEADERS`) and
  sets it itself, after the list, from the incoming header the setting `GMSHIELD_CLIENT_ADDRESS_HEADER` names, when
  that holds one literal IPv4 or IPv6 address (`clientAddressFrom`, Node's `isIP`). `server/accounts.ts` reads it
  from the request's headers; a call outside a request (the proxy) sends none. Unset, no address is sent.
- `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.74.0. The stand-in answers a password sign-in whose login holds "muitas"
  with 429 `request.too_many_attempts`, `retryAfterSeconds` 120 and `Retry-After: 120`.
