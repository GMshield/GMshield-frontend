// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let cookieJar: Record<string, string> = {};
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: () => undefined,
  }),
}));
vi.mock('next/cache', () => ({ refresh: () => undefined, revalidatePath: () => undefined }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof import('next/navigation')>()),
  usePathname: () => '/questions',
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
}));
const given = vi.hoisted(() => ({ fileLimit: undefined as unknown }));
vi.mock('@/components/uploads/UploadsProvider', async (original) => {
  const real = await original<typeof import('@/components/uploads/UploadsProvider')>();
  return {
    ...real,
    UploadsProvider: (props: Parameters<typeof real.UploadsProvider>[0]) => {
      given.fileLimit = props.fileLimit;
      return real.UploadsProvider(props);
    },
  };
});

const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { fileLimitAction } = await import('@/app/(signed-in)/upload-limit-action');
const { Shell } = await import('@/components/Shell');
const { startScripted } = await import('./support/servers');
type Scripted = Awaited<ReturnType<typeof startScripted>>;

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const use = { value: 1, used: 0, resetsAt: null };
const usage = (unlimited: boolean) => ({
  status: 200,
  body: { unlimited, fileBytes: 104857600, storage: use, pages: use, questions: use },
});

let backend: Scripted | undefined;
async function answering(answer: { status: number; body: unknown }): Promise<Scripted> {
  await backend?.close();
  backend = await startScripted({ 'GET /api/v1/account/usage': answer });
  vi.stubEnv('GMSHIELD_MODE', '');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  vi.stubEnv('GMSHIELD_FRONTEND_CREDENTIAL', 'configured-service-credential-0123456789');
  return backend;
}

beforeEach(() => {
  cookieJar = { '__Host-gmshield-session': `${SESSION}.9999999999` };
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
});

describe('fileLimitAction (Story 9.3)', () => {
  it("answers an ordinary account's largest file, with its session", async () => {
    const server = await answering(usage(false));
    expect(await fileLimitAction()).toBe(104857600);
    expect(server.calls[0]!.headers['x-session-token']).toBe(SESSION);
  });

  it('answers null for no limits, for a use that cannot be read, and without a session (nothing is asked)', async () => {
    await answering(usage(true));
    expect(await fileLimitAction()).toBeNull();
    await answering({ status: 503, body: { status: 503, category: 'server', code: 'server.unavailable', params: {} } });
    expect(await fileLimitAction()).toBeNull();
    const server = await answering(usage(false));
    cookieJar = {};
    expect(await fileLimitAction()).toBeNull();
    expect(server.calls).toHaveLength(0);
  });

  it('the shell gives it to the uploads', () => {
    renderToStaticMarkup(
      createElement(Shell, { preferences: { theme: 'dark', language: 'pt-BR' }, username: 'u', current: null, sidebar: 'open', children: null }),
    );
    expect(given.fileLimit).toBe(fileLimitAction);
  });
});
