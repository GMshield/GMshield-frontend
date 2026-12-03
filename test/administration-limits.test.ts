import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let cookieJar: Record<string, string> = {};
const steps: string[] = [];
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => (Object.hasOwn(cookieJar, name) ? { name, value: cookieJar[name] } : undefined),
    set: (name: string, value: string) => {
      cookieJar[name] = value;
    },
  }),
}));
vi.mock('next/cache', () => ({ revalidatePath: (path: string, type: string) => steps.push(`revalidate ${path} ${type}`) }));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => undefined, push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));

const { renderToStaticMarkup } = await import('react-dom/server');
const { default: LimitsPage } = await import('@/app/(signed-in)/administration/limits/page');
const { changeSettingsAction } = await import('@/app/(signed-in)/administration/limits/actions');
const { NO_SETTINGS_ANSWER } = await import('@/app/(signed-in)/administration/limits/form-state');
const { auditRow, actionText } = await import('@/app/(signed-in)/administration/audit/rows');
const { translator } = await import('@/messages');
const ptBR = (await import('@/messages/pt-BR.json')).default;
const { startScripted } = await import('./support/servers');

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const RENEWED = 'sessionTokenCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
const SETTINGS = '/api/v1/administration/settings';
const [GET, PUT] = [`GET ${SETTINGS}`, `PUT ${SETTINGS}`];
const VALUES: Record<string, number | null> = {
  file_size: 104857600, storage: 524288000, pages: 500, questions: 50, limit_count: 20, limit_window: 86400,
  upload_count: 10, upload_window: 86400, rate_count: 10, rate_window: 3600, spending_ceiling: null,
};
const settings = (changed: Record<string, readonly [number | null, number]> = {}) => ({
  status: 200,
  body: {
    settings: Object.entries(VALUES).map(([name, value]) => ({ name, defaultValue: value, value: changed[name] === undefined ? value : changed[name][0], version: changed[name]?.[1] ?? 0 })),
  },
});
const me = (administrator: boolean) => ({ status: 200, body: { id: '01890a5d-ac96-774b-bcce-b302099a8057', username: 'Mestre_Ana', administrator } });
const refusal = (status: number, code: string, params: Record<string, unknown> = {}) => ({ status, body: { status, category: code.split('.')[0], code, params, traceId: 't' } });

let backend: Awaited<ReturnType<typeof startScripted>> | undefined;

async function scripted(routes: Parameters<typeof startScripted>[0]) {
  backend = await startScripted({ 'GET /api/v1/me': me(true), ...routes });
  vi.stubEnv('GMSHIELD_MODE', 'test');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  return backend;
}

function save(fields: Record<string, string>) {
  const data = new FormData();
  Object.entries(fields).forEach(([name, text]) => data.set(name, text));
  return changeSettingsAction(NO_SETTINGS_ANSWER, data);
}

async function thrown(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    return String((error as { digest?: unknown }).digest ?? error);
  }
}

beforeEach(() => {
  cookieJar = { '__Host-gmshield-session': `${SESSION}.9999999999` };
  steps.length = 0;
});

afterEach(async () => {
  await backend?.close();
  backend = undefined;
  vi.unstubAllEnvs();
});

describe('Administration: the limits (Story 9.9)', () => {
  it('shows every value in force with its unit and default, in three cards; the language writes the numbers', async () => {
    await scripted({ [GET]: settings({ questions: [60, 2], spending_ceiling: [125_050, 1] }) });
    const html = renderToStaticMarkup(await LimitsPage());
    expect(html.match(/<form/g)).toHaveLength(3);
    expect(html.match(/<input/g)).toHaveLength(11);
    expect(html).toContain('value="60"');
    expect(html).toContain('Padrão: 50 perguntas.');
    expect(html).toContain('value="1.440"');
    expect(html).toContain('Padrão: 1.440 minutos.');
    expect(html).toContain('value="1.250,50"');
    expect(html).toContain('Padrão: sem teto.');
    expect(html.split('Com 0, tudo é recusado.')).toHaveLength(3);
    expect(html.split('Deixe vazio para não ter teto.')).toHaveLength(2);
    cookieJar['__Host-gmshield-lang'] = 'en';
    expect(renderToStaticMarkup(await LimitsPage())).toContain('value="1,250.50"');
  });

  it('an ordinary user gets the not-found page and the settings are never asked; a refusal by the backend is the same page', async () => {
    const server = await scripted({ 'GET /api/v1/me': me(false) });
    expect(await thrown(() => LimitsPage())).toContain('404');
    expect(server.calls.some((call) => call.url.includes('administration'))).toBe(false);
    await backend!.close();
    await scripted({ [GET]: refusal(404, 'request.not_found') });
    expect(await thrown(() => LimitsPage())).toContain('404');
  });

  it('settings that cannot be read say so', async () => {
    await scripted({ [GET]: refusal(503, 'server.unavailable') });
    expect(renderToStaticMarkup(await LimitsPage())).not.toContain('<form');
  });

  it('saves in the backend units, says so and reads the pages again', async () => {
    const server = await scripted({ [PUT]: settings({ storage: [1_073_741_824, 1] }) });
    const answer = await save({ storage: '1.024', 'storage.version': '0', rate_window: '60', 'rate_window.version': '3', spending_ceiling: '', 'spending_ceiling.version': '1' });
    expect(answer).toMatchObject({ serial: 1, saved: true, errors: {}, error: null });
    expect(answer.items).toHaveLength(11);
    expect(JSON.parse(server.calls[0]!.body)).toEqual({
      settings: [
        { name: 'storage', value: 1_073_741_824, version: 0 },
        { name: 'rate_window', value: 3600, version: 3 },
        { name: 'spending_ceiling', value: null, version: 1 },
      ],
    });
    expect(server.calls[0]!.headers['x-session-token']).toBe(SESSION);
    expect(cookieJar['__Host-gmshield-flash']).toBe(`success.${ptBR.feedback.settingsSaved}`);
    expect(steps).toEqual(['revalidate / layout']);
  });

  it('what is no number, no change and a malformed form never reach the backend', async () => {
    const server = await scripted({});
    expect((await save({ pages: 'x', 'pages.version': '0', questions: '2,5', 'questions.version': '0' })).errors).toEqual({
      pages: 'Digite um número inteiro.',
      questions: 'Digite um número inteiro.',
    });
    expect((await save({})).error).toBe(ptBR.administration.limits.nothing);
    expect((await save({ pages: '5' })).error).not.toBeNull();
    expect((await save({ pages: '5', 'pages.version': '-1' })).error).not.toBeNull();
    expect(server.calls).toEqual([]);
  });

  it('the whole text is read: spaces before a number do not empty the ceiling, and nothing after it is ignored', async () => {
    const server = await scripted({ [PUT]: settings() });
    await save({ spending_ceiling: `${' '.repeat(150)}12,50`, 'spending_ceiling.version': '0' });
    expect(JSON.parse(server.calls[0]!.body)).toEqual({ settings: [{ name: 'spending_ceiling', value: 1250, version: 0 }] });
    expect((await save({ pages: `5${' '.repeat(150)}x`, 'pages.version': '0' })).errors.pages).toBe('Digite um número inteiro.');
    expect(server.calls).toHaveLength(1);
  });

  it('a refused value is said beside its field, any other refusal under the card', async () => {
    await scripted({ [PUT]: refusal(400, 'request.invalid', { setting: 'rate_count', reason: 'never_reached' }) });
    expect((await save({ rate_count: '99', 'rate_count.version': '0' })).errors).toEqual({ rate_count: ptBR.administration.limits.reasons.never_reached });
    await backend!.close();
    await scripted({ [PUT]: refusal(400, 'request.invalid', { setting: 'rate_count', reason: 'later_reason' }) });
    const answer = await save({ rate_count: '9', 'rate_count.version': '0' });
    expect(answer.errors).toEqual({});
    expect(answer.error).not.toBeNull();
  });

  it('a conflict says the value now in force, for each changed one, and nothing is saved', async () => {
    await scripted({ [PUT]: refusal(409, 'request.stale_version', { setting: 'questions' }), [GET]: settings({ questions: [70, 3] }) });
    const answer = await save({ questions: '60', 'questions.version': '2', pages: '5', 'pages.version': '0' });
    expect(answer).toMatchObject({ saved: false, stale: ['questions'], error: null });
    expect(answer.errors.questions).toContain('70 perguntas');
    expect(answer.items).toHaveLength(11);
    expect(cookieJar['__Host-gmshield-flash']).toBeUndefined();
    await backend!.close();
    await scripted({ [PUT]: refusal(409, 'request.stale_version'), [GET]: refusal(503, 'server.unavailable') });
    expect((await save({ questions: '60', 'questions.version': '2' })).error).not.toBeNull();
  });

  it('a session to renew renews here and comes back with a notice; an ended one goes to the sign-in', async () => {
    await scripted({
      [PUT]: refusal(401, 'session.renewal_required'),
      'POST /api/v1/session/renewal': { status: 200, body: { sessionToken: RENEWED, expiresInSeconds: 600_000, renewAfterSeconds: 900, language: null, theme: null } },
    });
    expect(await thrown(() => save({ pages: '5', 'pages.version': '0' }))).toContain('/administration/limits');
    expect(cookieJar['__Host-gmshield-flash']).toBe(`warning.${ptBR.feedback.accountNotChanged}`);
    expect(cookieJar['__Host-gmshield-session']).toContain(RENEWED);
    cookieJar = {};
    expect(await thrown(() => save({ pages: '5', 'pages.version': '0' }))).toContain('/sign-in/ended');
  });

  it('the audit log says which setting, from what to what, with units', () => {
    const row = (details: Record<string, unknown>, language: 'pt-BR' | 'en' = 'pt-BR') =>
      auditRow({ id: 'x', at: '2026-12-03T10:00:00Z', action: 'setting.changed', actorId: null, actorUsername: null, accountId: null, accountUsername: null, details } as unknown as Parameters<typeof auditRow>[0], language, translator(language));
    expect(row({ name: 'limit_window', old: 86400, new: 3600 }).moments).toEqual([{ label: 'Janela das tentativas: de 1.440 minutos para 60 minutos', times: [] }]);
    expect(row({ name: 'spending_ceiling', old: 1250 }, 'en').moments).toEqual([{ label: 'Ceiling per month: from $12.50 to no ceiling', times: [] }]);
    expect(row({ name: 'later', old: 1, new: 2 }).moments).toBeUndefined();
    expect(actionText('setting.changed', translator('en'))).toBe('Limit changed');
  });
});
