import 'server-only';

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

/** Where a blocked account can write (Story 8.2). Not a secret: it is shown to every blocked visitor. */
export const CONTACT_EMAIL = 'GMSHIELD_CONTACT_EMAIL';
export const DEFAULT_CONTACT_EMAIL = 'resenhasecretarpg@gmail.com';
/** One plain address that a `mailto:` link carries as it is: no space, comma, query or other separator. */
const ADDRESS = /^[A-Za-z0-9._+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63})+$/;

/** 32 to 512 characters a header can carry; the pipeline writes 64 hex characters. */
const CREDENTIAL = /^[A-Za-z0-9._~+/=-]{32,512}$/;

export type Settings = {
  readonly testMode: boolean;
  readonly backendUrl: string;
  readonly frontendCredential: string;
  readonly contactEmail: string;
};

export type RefusalReason = 'mode.unknown' | 'setting.missing' | 'setting.invalid' | 'mode.test_with_production_secret';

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
  const contact = environment[CONTACT_EMAIL];
  const contactEmail = present(contact) ? contact.trim() : DEFAULT_CONTACT_EMAIL;
  if (!ADDRESS.test(contactEmail)) {
    throw new SettingsRefused('setting.invalid', [CONTACT_EMAIL]);
  }
  return { testMode, backendUrl: withoutTrailingSlashes(backendUrl), frontendCredential, contactEmail };
}

/** The settings of this process. The start-up check has already refused a start without them. */
export function currentSettings(): Settings {
  return checkSettings(process.env);
}

/**
 * The contact address a blocked account is shown (Story 8.2). The start-up check has refused a start with an invalid
 * one; where the settings cannot be read at all (a page rendered alone in a test), the default.
 */
export function contactEmail(): string {
  try {
    return currentSettings().contactEmail;
  } catch {
    return DEFAULT_CONTACT_EMAIL;
  }
}
