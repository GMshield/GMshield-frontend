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
const { NextRequest } = await import('next/server');
const { default: IncidentPage } = await import('@/app/(signed-in)/administration/incident/page');
const { changeIncidentAction, publishIncidentAction } = await import('@/app/(signed-in)/administration/incident/actions');
const { NO_INCIDENT_ANSWER, NO_INCIDENT_CHANGE, incidentTextReason } = await import('@/app/(signed-in)/administration/incident/form-state');
const { actionText, auditRow, KNOWN_ACTIONS } = await import('@/app/(signed-in)/administration/audit/rows');
const { GET } = await import('@/app/api/v1/incident-notice/route');
const { translator } = await import('@/messages');
const ptBR = (await import('@/messages/pt-BR.json')).default;
const { startScripted } = await import('./support/servers');

const SESSION = 'sessionTokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';
const RENEWED = 'sessionTokenCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC';
const ID = '019a0000-0000-7000-8000-00000000a103';
const ADMIN = '/api/v1/administration/incident-notice';
const [READ, PUBLISH, MAIL, WITHDRAW] = [`GET ${ADMIN}`, `POST ${ADMIN}`, `POST ${ADMIN}/${ID}/mail`, `DELETE ${ADMIN}/${ID}`];
const ok = (body: unknown, status = 200) => ({ status, body });
const refusal = (status: number, code: string, params: Record<string, unknown> = {}) => ({ status, body: { status, category: code.split('.')[0], code, params, traceId: 't' } });
const me = (administrator: boolean) => ok({ id: '01890a5d-ac96-774b-bcce-b302099a8057', username: 'Mestre_Ana', administrator });
type Mail = { state: string; total: number; sent: number; failed: number; continuesBy: string | null; startedAt: string; endedAt: string | null };
const notice = (mail: Mail | null, withdrawnAt: string | null = null) => ({
  id: ID,
  textPtBr: 'Troque sua senha <b>agora</b>.',
  textEn: 'Change your password now.',
  publishedAt: '2026-12-04T12:00:00Z',
  withdrawnAt,
  mail,
});
const mail = (state: string, sent: number, failed: number, total: number, continuesBy: string | null = null): Mail =>
  ({ state, total, sent, failed, continuesBy, startedAt: '2026-12-04T12:00:00Z', endedAt: null });

let backend: Awaited<ReturnType<typeof startScripted>> | undefined;
async function scripted(routes: Parameters<typeof startScripted>[0]) {
  await backend?.close();
  backend = await startScripted({ 'GET /api/v1/me': me(true), ...routes });
  vi.stubEnv('GMSHIELD_MODE', 'test');
  vi.stubEnv('GMSHIELD_BACKEND_URL', backend.url);
  return backend;
}

const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const page = async () => renderToStaticMarkup(await IncidentPage());

function publish(fields: Record<string, string>) {
  const data = new FormData();
  Object.entries(fields).forEach(([name, text]) => data.set(name, text));
  return publishIncidentAction(NO_INCIDENT_ANSWER, data);
}

function change(fields: Record<string, string>) {
  const data = new FormData();
  Object.entries(fields).forEach(([name, text]) => data.set(name, text));
  return changeIncidentAction(NO_INCIDENT_CHANGE, data);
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

describe('Administration: the incident notice (Story 10.3)', () => {
  it('with none published, shows the form with both texts and the mail choice, and says none was', async () => {
    await scripted({ [READ]: ok({ notice: null }) });
    const html = await page();
    expect(html.match(/<form/g)).toHaveLength(1);
    expect(html.match(/<textarea/g)).toHaveLength(2);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('Nenhum aviso foi publicado.');
    expect(html).toMatch(/href="\/administration\/incident"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/administration\/incident"/);
    cookieJar['__Host-gmshield-lang'] = 'en';
    expect(await page()).toContain('Text in Portuguese');
  });

  it('a notice shown has its texts as text, its mailing\'s state, sent, failed and total, and the two actions; no form', async () => {
    for (const [state, words, extra] of [
      [mail('sending', 3, 1, 10), 'Situação Enviando Enviados 3 Falharam 1 Total 10', 'Recarregue a página'],
      [mail('waiting', 300, 0, 1200, '2026-12-05T09:30:00Z'), 'Situação Em pausa: a parte do limite diário para avisos acabou, ou uma entrega falhou e espera para tentar de novo Enviados 300 Falharam 0 Total 1.200 Retoma a partir de 5 de dez., 09:30 UTC', 'Recarregue a página'],
      [mail('finished', 9, 1, 10), 'Situação Terminado Enviados 9 Falharam 1 Total 10', null],
    ] as const) {
      await scripted({ [READ]: ok({ notice: notice(state) }) });
      const html = await page();
      expect(html).not.toContain('<form');
      expect(html).not.toContain('<b>');
      expect(plain(html)).toContain('Em português Troque sua senha <b>agora</b>.');
      expect(plain(html)).toContain(words);
      if (extra !== null) {
        expect(html).toContain(extra);
      }
      expect(html).toContain('>Retirar<');
      expect(html).not.toContain('>Enviar por e-mail<');
    }
    await scripted({ [READ]: ok({ notice: notice(null) }) });
    const html = await page();
    expect(html).toContain('Não foi enviado por e-mail.');
    expect(html).toContain('>Enviar por e-mail<');
  });

  it('a withdrawn notice shows under the form with how far its mailing went: "stopped after N of M"', async () => {
    await scripted({ [READ]: ok({ notice: notice({ ...mail('stopped', 4, 0, 10), endedAt: '2026-12-04T13:00:00Z' }, '2026-12-04T13:00:00Z') }) });
    const html = await page();
    expect(html.match(/<form/g)).toHaveLength(1);
    expect(plain(html)).toContain('Último aviso, já retirado');
    expect(plain(html)).toContain('Situação Parado depois de 4 de 10');
    expect(html).not.toContain('>Retirar<');
    cookieJar['__Host-gmshield-lang'] = 'en';
    expect(plain(await page())).toContain('Status Stopped after 4 of 10');
  });

  it('an ordinary user gets the not-found page and the notice is never asked; a notice that cannot be read says so', async () => {
    const server = await scripted({ 'GET /api/v1/me': me(false) });
    expect(await thrown(() => IncidentPage())).toContain('404');
    expect(server.calls.some((call) => call.url.includes('administration'))).toBe(false);
    await scripted({ [READ]: refusal(404, 'request.not_found') });
    expect(await thrown(() => IncidentPage())).toContain('404');
    await scripted({ [READ]: refusal(503, 'server.unavailable') });
    const html = await page();
    expect(html).not.toContain('<form');
    expect(html).toContain('data-status="danger"');
  });

  it('publishes the trimmed texts with the mail choice, says so and reads every page again', async () => {
    const server = await scripted({ [PUBLISH]: ok(notice(null), 201) });
    expect(await publish({ textPtBr: '  Aviso  ', textEn: 'Notice', mail: 'true' })).toMatchObject({ serial: 1, errors: {}, error: null });
    expect(JSON.parse(server.calls.at(-1)!.body)).toEqual({ textPtBr: 'Aviso', textEn: 'Notice', mail: true });
    expect(server.calls.at(-1)!.headers['x-session-token']).toBe(SESSION);
    expect(cookieJar['__Host-gmshield-flash']).toBe(`success.${ptBR.feedback.incidentPublishedMailing}`);
    expect(steps).toEqual(['revalidate / layout']);
    await publish({ textPtBr: 'Aviso', textEn: 'Notice' });
    expect(JSON.parse(server.calls.at(-1)!.body)).toEqual({ textPtBr: 'Aviso', textEn: 'Notice', mail: false });
    expect(cookieJar['__Host-gmshield-flash']).toBe(`success.${ptBR.feedback.incidentPublished}`);
  });

  it('an empty, too long or broken text is said beside its field and never reaches the backend; nor does a malformed form', async () => {
    const server = await scripted({});
    expect((await publish({ textPtBr: '   ', textEn: `${'a'.repeat(500)}b` })).errors).toEqual({
      textPtBr: 'Escreva o texto.',
      textEn: 'Use no máximo 500 caracteres (agora são 501).',
    });
    for (const broken of ['duas\nlinhas', 'duas\rlinhas', 'tab\tbed', 'duas linhas', 'duas linhas']) {
      expect((await publish({ textPtBr: 'Aviso', textEn: broken })).errors).toEqual({ textEn: 'Escreva numa linha só, sem quebras de linha.' });
    }
    expect((await publish({ textPtBr: 'Aviso' })).error).not.toBeNull();
    expect(server.calls.filter((call) => call.url.includes('incident'))).toEqual([]);
    // 500 characters are taken, counted as the backend counts them: an emoji is one.
    expect(incidentTextReason('🛡️'.repeat(250))).toBeNull();
    expect(incidentTextReason('a'.repeat(500))).toBeNull();
  });

  it('the backend\'s refusal of a text is said beside it; a notice already shown is said under the form, and the page read again', async () => {
    await scripted({ [PUBLISH]: refusal(400, 'request.invalid', { field: 'textEn', min: 1, max: 500 }) });
    expect((await publish({ textPtBr: 'Aviso', textEn: 'Notice' })).errors).toEqual({ textEn: 'Escreva de 1 a 500 caracteres, numa linha só.' });
    await scripted({ [PUBLISH]: refusal(409, 'request.notice_published') });
    const answer = await publish({ textPtBr: 'Aviso', textEn: 'Notice' });
    expect(answer.error).toBe(ptBR.errors.codes.request.notice_published);
    expect(steps).toEqual(['revalidate / layout']);
    expect(cookieJar['__Host-gmshield-flash']).toBeUndefined();
  });

  it('"Enviar por e-mail" and "Retirar" call the backend with the notice, say so and read every page again', async () => {
    const server = await scripted({ [MAIL]: ok(notice(mail('sending', 0, 0, 2))), [WITHDRAW]: { status: 204, body: null } });
    expect(await change({ id: ID, change: 'mail' })).toEqual({ error: null });
    expect(cookieJar['__Host-gmshield-flash']).toBe(`success.${ptBR.feedback.incidentMailing}`);
    expect(await change({ id: ID, change: 'withdraw' })).toEqual({ error: null });
    expect(cookieJar['__Host-gmshield-flash']).toBe(`success.${ptBR.feedback.incidentWithdrawn}`);
    expect(server.calls.filter((call) => call.url.includes('incident')).map((call) => `${call.method} ${call.url}`)).toEqual([MAIL, WITHDRAW]);
    expect(steps).toEqual(['revalidate / layout', 'revalidate / layout']);
  });

  it('a notice not sendable is said, and a malformed change never reaches the backend', async () => {
    const server = await scripted({ [MAIL]: refusal(409, 'request.notice_not_sendable') });
    expect((await change({ id: ID, change: 'mail' })).error).toBe(ptBR.errors.codes.request.notice_not_sendable);
    const before = server.calls.length;
    for (const fields of [{ id: 'x', change: 'mail' }, { id: ID, change: 'edit' }, { change: 'withdraw' }] as Record<string, string>[]) {
      expect((await change(fields)).error).toBe(ptBR.errors.codes.request.invalid);
    }
    expect(server.calls).toHaveLength(before);
  });

  it('a session to renew renews here and comes back with a notice; an ended one goes to the sign-in', async () => {
    await scripted({
      [WITHDRAW]: refusal(401, 'session.renewal_required'),
      'POST /api/v1/session/renewal': ok({ sessionToken: RENEWED, expiresInSeconds: 600_000, renewAfterSeconds: 900, language: null, theme: null }),
    });
    expect(await thrown(() => change({ id: ID, change: 'withdraw' }))).toContain('/administration/incident');
    expect(cookieJar['__Host-gmshield-session']).toContain(RENEWED);
    cookieJar = {};
    expect(await thrown(() => publish({ textPtBr: 'Aviso', textEn: 'Notice' }))).toContain('/sign-in/ended');
  });

  it('the audit log names the four incident actions in both languages, and they can be filtered on', () => {
    const row = (action: string) =>
      auditRow({ id: 'x', at: '2026-12-04T10:00:00Z', action, actorId: null, actorUsername: null, accountId: null, accountUsername: null, details: { noticeId: ID } } as unknown as Parameters<typeof auditRow>[0], 'pt-BR', translator('pt-BR'));
    expect(['incident.published', 'incident.mail_started', 'incident.mail_finished', 'incident.withdrawn'].map((action) => row(action).label)).toEqual([
      'Aviso de incidente publicado',
      'Envio do aviso de incidente por e-mail iniciado',
      'Envio do aviso de incidente por e-mail terminado',
      'Aviso de incidente retirado',
    ]);
    // The end of the mailing is the system's.
    expect(row('incident.mail_finished').detail).toContain(ptBR.administration.system);
    expect(actionText('incident.withdrawn', translator('en'))).toBe('Incident notice withdrawn');
    expect(KNOWN_ACTIONS).toEqual(expect.arrayContaining(['incident.published', 'incident.mail_started', 'incident.mail_finished', 'incident.withdrawn']));
  });
});

describe('the incident notice relay (Story 10.3)', () => {
  const read = (headers: Record<string, string>) => GET(new NextRequest('http://gm.test/api/v1/incident-notice', { headers: { host: 'gm.test', ...headers } }));
  const cookie = `__Host-gmshield-session=${SESSION}.4102444800`;
  const SHOWN = { notice: { id: ID, textPtBr: 'Aviso', textEn: 'Notice', publishedAt: '2026-12-04T12:00:00Z' } };

  it('answers what the backend does, never stored', async () => {
    const asked = await scripted({ 'GET /api/v1/incident-notice': ok(SHOWN) });
    const answer = await read({ 'sec-fetch-site': 'same-origin', cookie });
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual(SHOWN);
    expect(answer.headers.get('cache-control')).toBe('no-store');
    expect(asked.calls.find((call) => call.url === '/api/v1/incident-notice')!.headers['x-session-token']).toBe(SESSION);
  });

  it('refuses another origin and no session without asking the backend, and passes a refusal on', async () => {
    const asked = await scripted({ 'GET /api/v1/incident-notice': refusal(500, 'server.unexpected') });
    const foreign = await read({ origin: 'http://evil.test', cookie });
    expect([foreign.status, (await foreign.json()).code]).toEqual([403, 'request.cross_origin']);
    const signedOut = await read({ origin: 'http://gm.test' });
    expect([signedOut.status, (await signedOut.json()).code]).toEqual([401, 'session.required']);
    expect(asked.calls).toEqual([]);
    const failed = await read({ 'sec-fetch-site': 'same-origin', cookie });
    expect([failed.status, failed.headers.get('cache-control')]).toEqual([500, 'no-store']);
  });
});
