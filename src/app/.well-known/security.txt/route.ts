import { securityTxt } from '@/server/security-txt';
import { allowedHosts, contactEmail } from '@/server/settings';

/**
 * `GET /.well-known/security.txt` (RFC 9116; security report F13). Read at each request, since the contact address and
 * the allowed hosts are settings of the running container; the build time is fixed by `next build` (`next.config.ts`
 * sets `GMSHIELD_BUILT_AT`), never the request's.
 */
export const dynamic = 'force-dynamic';

const HEADERS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export function GET(): Response {
  // Written out in full: `next build` replaces exactly this expression with the build time.
  const builtAt = new Date(process.env.GMSHIELD_BUILT_AT ?? '');
  if (Number.isNaN(builtAt.getTime())) {
    // Without a build time there is no honest Expires: no file rather than a wrong one.
    return new Response('Not found\n', { status: 404, headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  return new Response(securityTxt({ contactEmail: contactEmail(), builtAt, allowedHosts: allowedHosts() }), {
    status: 200,
    headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
