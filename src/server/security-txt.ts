import 'server-only';

/**
 * The site's `/.well-known/security.txt` (RFC 9116; security report F13): where a finder reports a vulnerability.
 *
 * - `Contact`: `mailto:` the contact address (`GMSHIELD_CONTACT_EMAIL`, the same as a blocked account is shown);
 * - `Expires`: 365 days after the image was built, so a file nobody renews says it is stale instead of lying;
 * - `Preferred-Languages`: English and Portuguese;
 * - `Canonical`: only when the first entry of `GMSHIELD_ALLOWED_HOSTS` is a public host name without a port.
 */
export const EXPIRES_AFTER_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Whether a host entry can be the public site: no port, a dotted name, and not an IPv4 address. Internal names
 * (`gmshield-frontend:3000`, `localhost:3000`) are not.
 */
export function isPublicHostName(host: string): boolean {
  const labels = host.split('.');
  return !host.includes(':') && labels.length > 1 && !/^\d+$/.test(labels.at(-1)!);
}

/** RFC 3339 in UTC, without fractions of a second. */
function instant(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export type SecurityTxtFields = {
  readonly contactEmail: string;
  readonly builtAt: Date;
  readonly allowedHosts: readonly string[] | null;
};

/** The file's text, one field per line, ending with a line break. */
export function securityTxt({ contactEmail, builtAt, allowedHosts }: SecurityTxtFields): string {
  const lines = [
    `Contact: mailto:${contactEmail}`,
    `Expires: ${instant(new Date(builtAt.getTime() + EXPIRES_AFTER_DAYS * DAY_MS))}`,
    'Preferred-Languages: en, pt',
  ];
  const canonical = allowedHosts?.[0];
  if (canonical !== undefined && isPublicHostName(canonical)) {
    lines.push(`Canonical: https://${canonical}/.well-known/security.txt`);
  }
  return `${lines.join('\n')}\n`;
}
