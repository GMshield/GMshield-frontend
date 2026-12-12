import { describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));

const { LANGUAGES, errorText, failureText, interpolate, messagesFor, problemFields, translator, waitText } = await import('@/messages');
const { notFoundFor } = await import('@/app/not-found');
const en = (await import('@/messages/en.json')).default;
const ptBR = (await import('@/messages/pt-BR.json')).default;

// The categories and codes the backend sends today (GMshield-backend ApiProblem.java), integrity.failed
// (Story 1.7), sign-in and sessions (Story 1.9, AccountProblems.java), and the renewal and the service
// credential (Story 1.10, AccountProblems.java and ServiceCredentialFilter.java), the upload (Story 1.13,
// UploadProblems.java; Story 1.21 adds the image set's two), the page routes (Story 1.19, PageProblems.java), and the
// review actions (Story 1.20, MaterialProblems.java), and the systems (Story 3.1, LibraryProblems.java), and a scope
// change naming a material in none of the campaign's tiers (Story 3.5, CampaignScopes.java; shown from Story 3.6), and a
// dismissal of an answer still being written (Story 3.11, ConversationProblems.java), and a bookmark of an answer that
// is not done (Story 3.12), and a core record type renamed or removed and a record type's name (Story 4.1,
// KnowledgeProblems.java), and a party value out of its range (Story 7.1, LibraryProblems.java).
const BACKEND_CODES = {
  request: ['invalid', 'not_found', 'method_not_allowed', 'not_acceptable', 'too_large', 'unsupported_media_type', 'rejected', 'cross_origin',
    'sign_in_expired', 'sign_in_refused', 'username_taken', 'username_invalid', 'terms_required',
    // Story 10.2: the version of the terms that was shown is no longer the current one.
    'terms_outdated',
    'system_name_invalid', 'system_edition_invalid', 'system_description_invalid', 'system_name_taken', 'campaign_name_invalid',
    'campaign_name_taken', 'stale_version', 'party_size_invalid', 'party_level_invalid',
    // Story 8.1: password sign-up and its confirmation link.
    'email_invalid', 'password_too_short', 'password_too_long', 'password_breached', 'confirmation_invalid', 'sign_up_closed',
    'password_wrong', 'account_unconfirmed',
    // Story 8.1 part B: "Enviar de novo" with a pending sign-up that expired.
    'pending_invalid',
    // Story 8.2: password sign-in's one answer for every wrong case, and a blocked account.
    'credentials_wrong', 'account_blocked',
    // Story 8.2 part B: a Google sign-in at an address Google does not host, where a password account is.
    'address_in_use',
    // Story 8.3: a recovery link that is malformed, unknown, expired, used or older than a reset.
    'recovery_invalid',
    // Story 8.4: a wrong current password, a Google-only account's password change, and a preference not offered.
    'current_password_wrong', 'password_not_set', 'preference_invalid',
    // Story 8.4 part B: the same address again, a link that cannot be used, and an address Google manages.
    'email_unchanged', 'email_change_invalid', 'email_managed_by_google',
    // Story 8.5: too many failures or requests (sign-in, the current password, sign-up, recovery), and the day total of
    // mails; both with params.retryAfterSeconds.
    'too_many_attempts', 'mail_limit',
    // Public contract 1.95.0: a new password without an uppercase letter, a number or a special character
    // (params.missing).
    'password_too_simple'],
  server: ['unexpected', 'unavailable'],
  integrity: ['failed'],
  session: ['required', 'renewal_required', 'already_renewed'],
  service: ['unauthenticated'],
  upload: ['tus_version', 'too_large', 'format_refused', 'busy', 'part_checksum_mismatch', 'offset_conflict', 'incomplete',
    'file_checksum_mismatch', 'expired', 'metadata_invalid', 'set_too_large', 'image_not_failed'],
  ingestion: ['password_required', 'file_unreadable', 'too_many_steps', 'page_limit'],
  page: ['ground_unknown'],
  material: ['action_unavailable', 'version_in_progress', 'not_ready'],
  scope: ['material_unknown'],
  conversation: ['turn_running', 'turn_not_done'],
  ontology: ['core_record_type', 'record_type_name_invalid', 'record_type_name_taken', 'record_type_in_use'],
} as const;

function leaves(value: unknown): string[] {
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(leaves) : [value as string];
}

describe('error texts', () => {
  it('says how long to wait in minutes, and in hours above 90 minutes (Story 8.5)', () => {
    const tooMany = (seconds: unknown, language: 'pt-BR' | 'en', code = 'request.too_many_attempts') =>
      errorText({ status: 429, category: 'request', code, params: { retryAfterSeconds: seconds } }, language);
    expect(tooMany(1, 'pt-BR')).toBe('Muitas tentativas. Tente de novo em 1 minuto.');
    expect(tooMany(60, 'pt-BR')).toBe('Muitas tentativas. Tente de novo em 1 minuto.');
    expect(tooMany(61, 'pt-BR')).toBe('Muitas tentativas. Tente de novo em 2 minutos.');
    expect(tooMany(120, 'en')).toBe('Too many attempts. Try again in 2 minutes.');
    expect(tooMany(90 * 60, 'pt-BR')).toBe('Muitas tentativas. Tente de novo em 90 minutos.');
    expect(tooMany(90 * 60 + 1, 'pt-BR')).toBe('Muitas tentativas. Tente de novo em 2 horas.');
    expect(tooMany(3 * 3600, 'pt-BR', 'request.mail_limit')).toBe('Não conseguimos enviar e-mails agora. Tente de novo em 3 horas.');
    expect(tooMany(2.5 * 3600, 'en', 'request.mail_limit')).toBe('We cannot send emails right now. Try again in 3 hours.');
    expect(tooMany(24 * 3600, 'en')).toBe('Too many attempts. Try again in 24 hours.');
    expect(waitText(3600, 'en')).toBe('60 minutes');
    // Without a usable wait, the request category's text: never an unfilled placeholder.
    for (const seconds of [undefined, 0, -5, 'soon', Number.NaN]) {
      expect(tooMany(seconds, 'pt-BR')).toBe(ptBR.errors.categories.request);
    }
  });

  it('known code: the text for that code', () => {
    expect(errorText({ category: 'integrity', code: 'integrity.failed' }, 'en')).toBe(en.errors.codes.integrity.failed);
    expect(errorText({ category: 'integrity', code: 'integrity.failed' }, 'pt-BR')).toBe(ptBR.errors.codes.integrity.failed);
    expect(errorText({ status: 404, category: 'request', code: 'request.not_found', params: {}, traceId: 'x' }, 'pt-BR')).toBe('Não encontrado.');
  });

  it('has a text for every code the backend sends, in both languages', () => {
    for (const language of LANGUAGES) {
      const codes = messagesFor(language).errors.codes as Record<string, Record<string, string>>;
      for (const [category, reasons] of Object.entries(BACKEND_CODES)) {
        for (const reason of reasons) {
          expect(codes[category]?.[reason], `${language} ${category}.${reason}`).toBeTruthy();
          const params = { min: 3, max: 24, retryAfterSeconds: 120, missing: ['digit'] };
          const expected = (codes[category]?.[reason] ?? '')
            .replace('{min}', '3')
            .replace('{max}', '24')
            .replace('{wait}', waitText(120, language))
            .replace('{missing}', messagesFor(language).passwordStrength.missing.digit);
          expect(errorText({ category, code: `${category}.${reason}`, params }, language)).toBe(expected);
        }
      }
    }
  });

  it('Story 9.3: a limit refusal says its value, its use and its reset in Brasília time, in both languages', () => {
    const said = (reason: string, params: Record<string, unknown>, language: 'pt-BR' | 'en') =>
      errorText({ category: 'limit', code: `limit.${reason}`, params: { limit: reason, ...params } }, language);
    const size = { value: 104857600, used: 104857601 };
    expect(said('file_size', size, 'pt-BR')).toBe('Este arquivo passa do limite de 100 MB por arquivo da sua conta.');
    expect(said('file_size', size, 'en')).toBe("This file is over your account's limit of 100 MB per file.");
    const storage = said('storage', { value: 500 * 1024 ** 2, used: 450 * 1024 ** 2 }, 'pt-BR');
    expect(storage).toContain('500 MB');
    expect(storage).toContain('450 MB em uso');
    const reset = { resetsAt: '2027-01-01T03:00:00Z' };
    expect(said('pages', { value: 500, used: 480, ...reset }, 'pt-BR')).toMatch(/500 páginas por mês.*480 já usadas.*1 de jan\., 00:00/);
    expect(said('questions', { value: 50, used: 50, retryAfterSeconds: 60, ...reset }, 'pt-BR')).toMatch(/50 perguntas por dia.*1 de jan\., 00:00/);
    expect(said('questions', { value: 50, used: 50, ...reset }, 'en')).toMatch(/50 questions per day.*Jan 1, 00:00/);
    // The server, not a limit: no number.
    expect(said('server_storage', { value: 85, used: 91 }, 'pt-BR')).toMatch(/^O servidor .*Não é um limite da sua conta/);
    expect(said('account_unreadable', {}, 'pt-BR')).toContain('Não foi possível conferir os limites');
    // Without its numbers, the category's words and no placeholder.
    expect(said('questions', {}, 'pt-BR')).toBe('Um limite da sua conta foi atingido.');
    expect(said('pages', { value: 500, used: 480, resetsAt: 'amanhã' }, 'en')).toBe('A limit of your account has been reached.');
  });

  it("unknown code: the category's text", () => {
    expect(errorText({ category: 'request', code: 'request.new_thing' }, 'en')).toBe(en.errors.categories.request);
    expect(errorText({ category: 'request', code: 'request.new_thing' }, 'pt-BR')).toBe(ptBR.errors.categories.request);
    // A code from another category, or no code, falls back to the problem's own category.
    expect(errorText({ category: 'request', code: 'server.unexpected' }, 'en')).toBe(en.errors.categories.request);
    expect(errorText({ category: 'integrity' }, 'en')).toBe(en.errors.categories.integrity);
    expect(errorText({ category: 'request', code: 'request.toString' }, 'en')).toBe(en.errors.categories.request);
    expect(errorText({ category: 'request', code: 'request.__proto__' }, 'en')).toBe(en.errors.categories.request);
  });

  it('unknown category or a malformed body: the generic server text, never the code', () => {
    const malformed: unknown[] = [
      { category: 'x', code: 'x.y' },
      null,
      undefined,
      'request.not_found',
      42,
      ['request', 'request.not_found'],
      {},
      { category: 7, code: 'request.invalid' },
      { category: '__proto__', code: '__proto__.x' },
      { category: 'constructor', code: 'constructor.name' },
      { category: 'toString' },
    ];
    for (const body of malformed) {
      const text = errorText(body, 'en');
      expect(text, JSON.stringify(body)).toBe(en.errors.categories.server);
      expect(text).not.toMatch(/x\.y|request\.|constructor|__proto__/);
    }
    expect(errorText({ category: 'x', code: 'x.y' }, 'pt-BR')).toBe(ptBR.errors.categories.server);
  });

  it('keeps only string and number params', () => {
    expect(problemFields({ status: 403, category: 'request', code: 'request.x', params: { limit: 5, name: 'a', bad: { x: 1 }, nan: Number.NaN } })).toEqual({
      status: 403,
      category: 'request',
      code: 'request.x',
      params: { limit: 5, name: 'a' },
    });
    expect(problemFields({ status: '404', params: 'x' })).toEqual({ status: null, category: null, code: null, params: {} });
  });

  it('every text is plain: no empty text and no exclamation mark', () => {
    for (const text of [...leaves(en), ...leaves(ptBR)]) {
      expect(typeof text).toBe('string');
      expect(text.trim()).not.toBe('');
      expect(text).not.toContain('!');
    }
  });
});

describe('sign-in texts (Story 1.9)', () => {
  it('say what the I/O matrix says, in both languages', () => {
    expect(errorText({ category: 'request', code: 'request.username_taken' }, 'pt-BR')).toBe('Este nome de usuário já está em uso.');
    expect(errorText({ category: 'request', code: 'request.sign_in_expired' }, 'pt-BR')).toBe('A tentativa de entrar expirou. Tente de novo.');
    expect(errorText({ category: 'request', code: 'request.username_invalid', params: { min: 3, max: 24 } }, 'en')).toBe(
      'Use 3 to 24 characters: letters a to z in upper or lower case, digits, "_", "." and "-".',
    );
    // Without its limits the invalid-username text falls back to the category's text, never a placeholder.
    expect(errorText({ category: 'request', code: 'request.username_invalid' }, 'en')).toBe(en.errors.categories.request);
    expect(errorText({ category: 'session', code: 'session.required' }, 'pt-BR')).toBe('Sua sessão terminou.');
    expect(errorText({ category: 'session', code: 'session.other' }, 'en')).toBe(en.errors.categories.session);
  });
});

describe('upload texts (Story 1.13)', () => {
  it('name the accepted formats and the limits, in both languages', () => {
    const refused = { status: 415, category: 'upload', code: 'upload.format_refused', params: { accepted: ['pdf', 'txt'] } };
    expect(errorText(refused, 'pt-BR')).toBe('Este formato não é aceito. Use PDF, TXT, Markdown, JPG, PNG, WebP, TIFF, BMP ou HEIC.');
    expect(errorText(refused, 'en')).toContain('PDF, TXT, Markdown, JPG, PNG, WebP, TIFF, BMP or HEIC');
    expect(errorText({ category: 'upload', code: 'upload.too_large', params: { limit: 2147483648 } }, 'en')).toContain('2 GB');
    expect(errorText({ category: 'upload', code: 'upload.expired' }, 'pt-BR')).toContain('6 horas');
    expect(errorText({ category: 'upload', code: 'upload.something_new' }, 'en')).toBe(en.errors.categories.upload);
  });
});

describe('ingestion texts (Story 1.15)', () => {
  it("a failed material's code has its text, else the category's, in both languages, never the code", () => {
    expect(failureText('ingestion.password_required', 'pt-BR')).toBe('Este PDF é protegido por senha. Remova a senha e envie o arquivo de novo.');
    expect(failureText('ingestion.password_required', 'en')).toBe(en.errors.codes.ingestion.password_required);
    expect(failureText('ingestion.file_unreadable', 'pt-BR')).toBe(ptBR.errors.codes.ingestion.file_unreadable);
    expect(failureText('ingestion.too_many_steps', 'en')).toBe(en.errors.codes.ingestion.too_many_steps);
    for (const code of ['ingestion.step_failed', 'ingestion.pipeline_changed', 'ingestion.stage_unknown']) {
      expect(failureText(code, 'pt-BR')).toBe('Este arquivo não pôde ser processado.');
      expect(failureText(code, 'en')).toBe('This file could not be processed.');
    }
    for (const code of [undefined, '', 'job.attempts_exhausted', 'nonsense']) {
      expect(failureText(code, 'en')).toBe(en.errors.categories.server);
    }
    expect(ptBR.material.pages).toBe('{done} de {total} páginas');
    expect(en.material.pages).toBe('{done} of {total} pages');
  });
});

describe('t(path, params)', () => {
  it('returns the text at a path in the chosen language', () => {
    expect(translator('pt-BR')('preferences.theme')).toBe('Tema');
    expect(translator('en')('preferences.theme')).toBe('Theme');
    expect(translator('pt-BR')('dialog.cancel')).toBe('Cancelar');
    expect(translator('en')('dialog.cancel')).toBe('Cancel');
    expect(translator('en')('preferences.languages.pt-BR')).toBe('Português (Brasil)');
  });

  it('fills {name} placeholders and leaves unknown ones', () => {
    expect(interpolate('{count} de {total} páginas', { count: 3, total: 10 })).toBe('3 de 10 páginas');
    expect(interpolate('{count} pages, {missing}', { count: 1 })).toBe('1 pages, {missing}');
    expect(interpolate('{constructor}', {})).toBe('{constructor}');
  });

  it('throws for a path that is not a string', () => {
    const t = translator('en') as (path: string) => string;
    expect(() => t('preferences')).toThrow('No message at preferences');
    expect(() => t('nope.nothing')).toThrow();
    expect(() => t('preferences.theme.more')).toThrow();
  });
});

describe('notFoundFor(problem)', () => {
  function digestOf(problem: unknown): string | null {
    try {
      notFoundFor(problem);
      return null;
    } catch (error) {
      return String((error as { digest?: unknown }).digest);
    }
  }

  it('renders the not-found page for request.not_found, any 404 and any 403', () => {
    expect(digestOf({ status: 404, category: 'request', code: 'request.not_found' })).toMatch(/404/);
    expect(digestOf({ category: 'request', code: 'request.not_found' })).toMatch(/404/);
    expect(digestOf({ status: 404, category: 'request', code: 'request.gone_elsewhere' })).toMatch(/404/);
    expect(digestOf({ status: 403, category: 'request', code: 'request.cross_origin' })).toMatch(/404/);
    expect(digestOf({ status: 403, category: 'request', code: 'request.rejected' })).toMatch(/404/);
  });

  it('returns for any other problem', () => {
    expect(digestOf({ status: 400, category: 'request', code: 'request.invalid' })).toBeNull();
    expect(digestOf({ status: 500, category: 'server', code: 'server.unexpected' })).toBeNull();
    expect(digestOf(null)).toBeNull();
    expect(digestOf('request.not_found')).toBeNull();
  });
});
