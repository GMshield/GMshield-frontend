import 'server-only';

import { closeSync, lstatSync, openSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The frontend's settings, read from the environment and checked before anything starts.
 *
 * - `GMSHIELD_MODE=test` (set only by the pipeline): no secret is needed, the backend is the
 *   stand-in backend at `http://stand-in-backend:8080` unless `GMSHIELD_BACKEND_URL` is set, and the
 *   service credential is the fixed, public {@link TEST_MODE_FRONTEND_CREDENTIAL} that the backend's
 *   test mode also uses. A `GMSHIELD_FRONTEND_CREDENTIAL` beside test mode is refused.
 * - No mode: `GMSHIELD_BACKEND_URL` and `GMSHIELD_FRONTEND_CREDENTIAL` are required; the credential may not
 *   be the public test-mode value.
 * - In any mode, `GMSHIELD_CONTACT_EMAIL` (optional): the address a blocked account is told to write to (Story 8.2),
 *   {@link DEFAULT_CONTACT_EMAIL} when unset.
 * - In any mode, `GMSHIELD_CLIENT_ADDRESS_HEADER` (optional, Story 8.5): the name of the incoming request header that
 *   holds the visitor's IP address as a trusted proxy in front of the frontend sets it, such as `cf-connecting-ip` once
 *   the Cloudflare tunnel ships. The frontend copies a literal IP from it into `x-client-address` for the backend's
 *   guard. Unset (the default) sends no address, and the backend's per-address counters stay off. It may not name a
 *   header the frontend forwards or sets itself ({@link RESERVED_HEADERS}).
 * - In any mode, `GMSHIELD_ALLOWED_HOSTS` (optional, security report F13): the comma-separated `host[:port]` values the
 *   frontend answers, compared case-insensitively and exactly with the request's `Host` header. Outside test mode any
 *   other `Host` is answered 421 `request.misdirected` ({@link enforcedHosts}); test mode ignores it. Unset (the
 *   default) answers every host. Its first entry, when it is a public host name without a port, is the site's canonical
 *   host (`security.txt`).
 *
 * Security report F17 part A: the production secret `GMSHIELD_FRONTEND_CREDENTIAL` ({@link FILE_SECRETS}) may also come as
 * a file named after it in {@link SECRETS_DIR}. The value is the file's whole content (UTF-8) with one trailing line end
 * removed, then checked and used exactly as the same value from the environment; an empty file counts as unset. Any other
 * file in the folder is ignored, and without the folder nothing changes. Refused, by name: a name both in the environment
 * (not blank) and in a file (`setting.environment_and_file`); a listed file that cannot be read, is not a regular file,
 * is larger than 64 KiB or is not UTF-8, a link to nothing included (`setting.file_unusable`); test mode beside a secret
 * file, as beside the variable. A value from a file is never written into `process.env`, so no child process inherits it.
 *
 * A refusal names settings and never holds a value.
 */
export const MODE = 'GMSHIELD_MODE';
export const TEST_MODE = 'test';
export const BACKEND_URL = 'GMSHIELD_BACKEND_URL';
/** The service credential the backend requires on every `/api/v1` call (Story 1.10): a secret. */
export const FRONTEND_CREDENTIAL = 'GMSHIELD_FRONTEND_CREDENTIAL';
// Test mode only: the stand-in backend on the pipeline's isolated run network, which has no TLS.
export const TEST_MODE_BACKEND_URL = 'http://stand-in-backend:8080'; // NOSONAR: test-mode address
/** Test mode only: the backend's fixed test-mode credential (application-test-mode.yaml). Public, never a secret. */
export const TEST_MODE_FRONTEND_CREDENTIAL = 'gmshield-test-mode-frontend-credential-not-a-secret'; // NOSONAR: public test value

/** F17 part A: where the pipeline will mount the frontend's secrets (read-only), beside the certificates. Fixed. */
export const SECRETS_DIR = '/run/gmshield/secrets';
/** The secrets read from that folder; any other file there is ignored. */
export const FILE_SECRETS: readonly string[] = [FRONTEND_CREDENTIAL];
export const MAX_SECRET_FILE_BYTES = 64 * 1024;

/** Where a blocked account can write (Story 8.2). Not a secret: it is shown to every blocked visitor. */
export const CONTACT_EMAIL = 'GMSHIELD_CONTACT_EMAIL';
export const DEFAULT_CONTACT_EMAIL = 'resenhasecretarpg@gmail.com';
/** One plain address that a `mailto:` link carries as it is: no space, comma, query or other separator. */
const ADDRESS = /^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})+$/;

/** The header that names where the visitor's IP address comes from (Story 8.5); see the list at the top. */
export const CLIENT_ADDRESS_HEADER = 'GMSHIELD_CLIENT_ADDRESS_HEADER';
/**
 * Headers the visitor's address may never be read from: the fixed list the frontend forwards to the backend
 * (`FORWARDED_HEADERS` in `backend/client.ts`), the ones it sets itself, and ones a browser always controls.
 */
export const RESERVED_HEADERS: readonly string[] = [
  'accept',
  'accept-language',
  'content-type',
  'traceparent',
  'x-session-token',
  'authorization',
  'x-client-address',
  'cookie',
  'host',
  'origin',
  'referer',
  'user-agent',
];
/** A header name in lower case: letters, digits and "-", as proxies name theirs. */
const HEADER_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HEADER_NAME_MAX_LENGTH = 64;

/** The hosts the frontend answers (security report F13); see the list at the top. */
export const ALLOWED_HOSTS = 'GMSHIELD_ALLOWED_HOSTS';
/**
 * One `host[:port]` in lower case: DNS labels of letters, digits and inner "-", dot-separated, then an optional port
 * without leading zeros (a browser never sends `:03000`, so such an entry would never match).
 */
const HOST_ENTRY = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*(?::([1-9]\d{0,4}))?$/;
const HOST_ENTRY_MAX_LENGTH = 259;

/** 32 to 512 characters a header can carry; the pipeline writes 64 hex characters. */
const CREDENTIAL = /^[A-Za-z0-9._~+/=-]{32,512}$/;

export type Settings = {
  readonly testMode: boolean;
  readonly backendUrl: string;
  readonly frontendCredential: string;
  readonly contactEmail: string;
  /** The incoming header that holds the visitor's IP address (Story 8.5), lower case; null sends no address. */
  readonly clientAddressHeader: string | null;
};

export type RefusalReason =
  | 'mode.unknown'
  | 'setting.missing'
  | 'setting.invalid'
  | 'mode.test_with_production_secret'
  | 'setting.environment_and_file'
  | 'setting.file_unusable';

export class SettingsRefused extends Error {
  constructor(
    readonly reason: RefusalReason,
    readonly settings: readonly string[],
  ) {
    // Names only: a value never enters the message.
    super(`${reason}: ${settings.join(', ')}`);
    this.name = 'SettingsRefused';
  }
}

type Environment = Readonly<Record<string, string | undefined>>;

function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') {
    end -= 1;
  }
  return url.slice(0, end);
}

function present(value: string | undefined): value is string {
  return value !== undefined && value.trim() !== '';
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.username === '' && url.password === '';
  } catch {
    return false;
  }
}

function isHostEntry(entry: string): boolean {
  const match = entry.length <= HOST_ENTRY_MAX_LENGTH ? HOST_ENTRY.exec(entry) : null;
  if (match === null) {
    return false;
  }
  const port = match[1];
  return port === undefined || (Number(port) >= 1 && Number(port) <= 65535);
}

/** The text without one trailing `\r\n` or `\n`; any other trailing character stays. */
function withoutOneLineEnd(text: string): string {
  if (text.endsWith('\r\n')) {
    return text.slice(0, -2);
  }
  return text.endsWith('\n') ? text.slice(0, -1) : text;
}

/** A listed secret file that is there but cannot be used. Carries nothing: neither a path nor a value. */
class UnusableSecretFile extends Error {}

function errorCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
}

/** The file's value, or null when there is no such file (or no folder); throws when it is there but cannot be used. */
function secretFile(path: string): string | null {
  let status;
  try {
    status = statSync(path);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') {
      // A link to nothing is there but cannot be read.
      let link = false;
      try {
        link = lstatSync(path).isSymbolicLink();
      } catch {
        link = false;
      }
      if (link) {
        throw new UnusableSecretFile();
      }
      return null;
    }
    throw new UnusableSecretFile();
  }
  if (!status.isFile() || status.size > MAX_SECRET_FILE_BYTES) {
    throw new UnusableSecretFile();
  }
  // At most one byte past the limit is read, whatever the file holds by then.
  const buffer = Buffer.alloc(MAX_SECRET_FILE_BYTES + 1);
  try {
    const descriptor = openSync(path, 'r');
    let length = 0;
    try {
      let read = -1;
      while (read !== 0 && length < buffer.length) {
        read = readSync(descriptor, buffer, length, buffer.length - length, null);
        length += read;
      }
    } finally {
      closeSync(descriptor);
    }
    if (length > MAX_SECRET_FILE_BYTES) {
      throw new UnusableSecretFile();
    }
    // ignoreBOM keeps a leading byte-order mark in the value, as the backend and the worker do.
    return withoutOneLineEnd(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, length)));
  } finally {
    buffer.fill(0);
  }
}

/**
 * The values of {@link FILE_SECRETS} given as files in `folder` (not empty or blank), or a {@link SettingsRefused} that names the
 * settings: a file that cannot be used, or a name also set (not blank) in the environment.
 */
export function secretFilesFrom(environment: Environment, folder: string = SECRETS_DIR): Readonly<Record<string, string>> {
  const values: Record<string, string> = {};
  const unusable: string[] = [];
  const twice: string[] = [];
  for (const name of FILE_SECRETS) {
    let value: string | null;
    try {
      value = secretFile(join(folder, name));
    } catch {
      // The cause is never kept: it could name the path, never a value, but a refusal names settings only.
      unusable.push(name);
      continue;
    }
    if (value === null || value.trim() === '') {
      continue; // empty or blank: unset, as a blank variable is
    }
    if (present(environment[name])) {
      twice.push(name);
    } else {
      values[name] = value;
    }
  }
  if (unusable.length > 0) {
    throw new SettingsRefused('setting.file_unusable', unusable);
  }
  if (twice.length > 0) {
    throw new SettingsRefused('setting.environment_and_file', twice);
  }
  return values;
}

/**
 * A copy of the environment with the secrets given as files added ({@link secretFilesFrom}); the environment itself is
 * never changed.
 */
export function withSecretFiles(environment: Environment, folder: string = SECRETS_DIR): Environment {
  return { ...environment, ...secretFilesFrom(environment, folder) };
}

let secretFilesRead: { readonly folder: string; readonly values: Readonly<Record<string, string>> } | undefined;

/**
 * The secrets of this process given as files in `folder`, read once per folder (the start-up check has refused a start
 * they do not allow). A changed file is seen only after a restart.
 */
function processSecretFiles(folder: string): Readonly<Record<string, string>> {
  if (secretFilesRead?.folder !== folder) {
    secretFilesRead = { folder, values: secretFilesFrom(process.env, folder) };
  }
  return secretFilesRead.values;
}

/** `GMSHIELD_ALLOWED_HOSTS` read: null when unset, else every entry in lower case; a malformed entry refuses. */
export function allowedHostsFrom(environment: Environment): readonly string[] | null {
  const value = environment[ALLOWED_HOSTS];
  if (!present(value)) {
    return null;
  }
  const entries = value.split(',').map((entry) => entry.trim().toLowerCase());
  if (!entries.every(isHostEntry)) {
    throw new SettingsRefused('setting.invalid', [ALLOWED_HOSTS]);
  }
  return entries;
}

let hostListRead: { readonly value: string | undefined; readonly hosts: readonly string[] | null } | undefined;

/**
 * The one reading of `GMSHIELD_ALLOWED_HOSTS` that requests use (F13), parsed once per value: null when unset, else its
 * entries in order. The start-up check refuses a malformed value; should one still be read, it gives an empty list, so
 * every host is refused (421) rather than every request failing.
 */
export function allowedHosts(environment: Environment = process.env): readonly string[] | null {
  const value = environment[ALLOWED_HOSTS];
  if (hostListRead?.value !== value || hostListRead === undefined) {
    let hosts: readonly string[] | null;
    try {
      hosts = allowedHostsFrom(environment);
    } catch {
      hosts = [];
    }
    hostListRead = { value, hosts };
  }
  return hostListRead.hosts;
}

/**
 * The hosts a request may name (F13), read on their own so that the proxy needs no other setting: null answers every
 * host, when `GMSHIELD_ALLOWED_HOSTS` is unset or in test mode.
 */
export function enforcedHosts(environment: Environment = process.env): readonly string[] | null {
  return environment[MODE] === TEST_MODE ? null : allowedHosts(environment);
}

/** `GMSHIELD_CONTACT_EMAIL` read on its own: the default when unset; one that is not a plain address refuses. */
export function contactEmailFrom(environment: Environment): string {
  const contact = environment[CONTACT_EMAIL];
  const address = present(contact) ? contact.trim() : DEFAULT_CONTACT_EMAIL;
  if (!ADDRESS.test(address)) {
    throw new SettingsRefused('setting.invalid', [CONTACT_EMAIL]);
  }
  return address;
}

/** The settings, or a {@link SettingsRefused} that names what is wrong. */
export function checkSettings(environment: Environment): Settings {
  const mode = environment[MODE];
  const testMode = present(mode);
  if (testMode && mode !== TEST_MODE) {
    throw new SettingsRefused('mode.unknown', [MODE]);
  }
  const configured = environment[BACKEND_URL];
  const credential = environment[FRONTEND_CREDENTIAL];
  if (testMode && present(credential)) {
    throw new SettingsRefused('mode.test_with_production_secret', [MODE, FRONTEND_CREDENTIAL]);
  }
  if (!testMode) {
    const missing = [BACKEND_URL, FRONTEND_CREDENTIAL].filter((name) => !present(environment[name]));
    if (missing.length > 0) {
      throw new SettingsRefused('setting.missing', missing);
    }
  }
  const backendUrl = present(configured) ? configured.trim() : TEST_MODE_BACKEND_URL;
  if (!isHttpUrl(backendUrl)) {
    throw new SettingsRefused('setting.invalid', [BACKEND_URL]);
  }
  const frontendCredential = testMode ? TEST_MODE_FRONTEND_CREDENTIAL : (credential ?? '').trim();
  // Outside test mode the public test-mode value would let anyone call the backend: never a real credential.
  if (!CREDENTIAL.test(frontendCredential) || (!testMode && frontendCredential === TEST_MODE_FRONTEND_CREDENTIAL)) {
    throw new SettingsRefused('setting.invalid', [FRONTEND_CREDENTIAL]);
  }
  const contactEmail = contactEmailFrom(environment);
  const addressHeader = environment[CLIENT_ADDRESS_HEADER];
  const clientAddressHeader = present(addressHeader) ? addressHeader.trim().toLowerCase() : null;
  if (
    clientAddressHeader !== null &&
    (clientAddressHeader.length > HEADER_NAME_MAX_LENGTH || !HEADER_NAME.test(clientAddressHeader) || RESERVED_HEADERS.includes(clientAddressHeader))
  ) {
    throw new SettingsRefused('setting.invalid', [CLIENT_ADDRESS_HEADER]);
  }
  // Checked here so that a malformed value refuses the start; requests read it through allowedHosts().
  allowedHostsFrom(environment);
  return { testMode, backendUrl: withoutTrailingSlashes(backendUrl), frontendCredential, contactEmail, clientAddressHeader };
}

/**
 * The settings of this process, from its environment and its secret files in `folder` (read once; tests give theirs). The
 * start-up check has already refused a start without them.
 */
export function currentSettings(folder: string = SECRETS_DIR): Settings {
  const files = processSecretFiles(folder);
  return checkSettings(Object.keys(files).length === 0 ? process.env : { ...process.env, ...files });
}

/**
 * The contact address a blocked account is shown (Story 8.2) and `security.txt` names (F13), read on its own so that
 * another setting cannot change it. The start-up check has refused a start with an invalid one; should one still be
 * read, the default.
 */
export function contactEmail(): string {
  try {
    return contactEmailFrom(process.env);
  } catch {
    return DEFAULT_CONTACT_EMAIL;
  }
}
