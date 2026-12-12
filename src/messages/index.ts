import { isSuspended, limitParams } from '../limits';

import en from './en.json';
import ptBR from './pt-BR.json';

/**
 * Every user-facing string lives in this folder, one file per language, keyed by screen.
 * The language comes from the language cookie (src/preferences.ts), else from the browser's
 * `Accept-Language`, and Portuguese is the default.
 */
export const LANGUAGES = ['pt-BR', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];
export const DEFAULT_LANGUAGE: Language = 'pt-BR';

export type Messages = typeof ptBR;

const MESSAGES: Record<Language, Messages> = { 'pt-BR': ptBR, en };

export function messagesFor(language: Language): Messages {
  return MESSAGES[language];
}

function languageOfTag(tag: string): Language | null {
  const primary = tag.trim().toLowerCase().split('-')[0];
  if (primary === 'pt') {
    return 'pt-BR';
  }
  if (primary === 'en') {
    return 'en';
  }
  return null;
}

/** The first supported language in an `Accept-Language` header by weight, else the default. */
export function languageFor(acceptLanguage: string | null | undefined): Language {
  if (!acceptLanguage) {
    return DEFAULT_LANGUAGE;
  }
  const ranked = acceptLanguage
    .split(',')
    .slice(0, 20)
    .map((entry, index) => {
      const [tag = '', ...parameters] = entry.split(';');
      const q = parameters.map((p) => p.trim()).find((p) => p.startsWith('q='));
      const weight = q === undefined ? 1 : Number(q.slice(2));
      return { tag, weight: Number.isFinite(weight) ? weight : 0, index };
    })
    .filter((entry) => entry.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  for (const { tag } of ranked) {
    const language = languageOfTag(tag);
    if (language !== null) {
      return language;
    }
  }
  return DEFAULT_LANGUAGE;
}

/** Every dotted path to a string in the message files, such as `preferences.apply`. */
type PathsOf<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : PathsOf<T[K], `${Prefix}${K}.`>;
}[keyof T & string];
export type MessagePath = PathsOf<Messages>;

/** Values that may fill a `{name}` placeholder: never content, only ids, counts and names. */
export type MessageParams = Readonly<Record<string, string | number>>;

const PLACEHOLDER = /\{(\w+)\}/g;
const UNFILLED = /\{\w+\}/;

/** Fills each `{name}` that `params` has; a placeholder without a value stays as it is. */
export function interpolate(text: string, params: MessageParams = {}): string {
  return text.replace(PLACEHOLDER, (placeholder, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : placeholder,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The string at a dotted path, own properties only, or undefined. */
function lookup(messages: Messages, path: string): string | undefined {
  let node: unknown = messages;
  for (const key of path.split('.')) {
    if (!isRecord(node) || !Object.hasOwn(node, key)) {
      return undefined;
    }
    node = node[key];
  }
  return typeof node === 'string' ? node : undefined;
}

export type Translate = (path: MessagePath, params?: MessageParams) => string;

/** `t(path, params)` for one language: the text at `path`, with `{name}` filled from `params`. */
export function translator(language: Language): Translate {
  const messages = messagesFor(language);
  return (path, params) => {
    const text = lookup(messages, path);
    if (text === undefined) {
      throw new Error(`No message at ${path}`);
    }
    return interpolate(text, params);
  };
}

/** The parts of an RFC 9457 problem detail the interface reads, from any parsed body. */
export type ProblemFields = {
  readonly status: number | null;
  readonly category: string | null;
  readonly code: string | null;
  readonly params: MessageParams;
};

export function problemFields(body: unknown): ProblemFields {
  if (!isRecord(body)) {
    return { status: null, category: null, code: null, params: {} };
  }
  const params: Record<string, string | number> = {};
  if (isRecord(body.params)) {
    for (const [name, value] of Object.entries(body.params)) {
      if (typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))) {
        params[name] = value;
      }
    }
  }
  return {
    status: typeof body.status === 'number' && Number.isInteger(body.status) ? body.status : null,
    category: typeof body.category === 'string' ? body.category : null,
    code: typeof body.code === 'string' ? body.code : null,
    params,
  };
}

/** Above this many minutes a wait is said in hours. */
const WAIT_MINUTES_MAX = 90;
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;

/**
 * How long to wait, in words (Story 8.5): whole minutes rounded up, at least one ("1 minuto", "2 minutos"), or whole
 * hours rounded up above 90 minutes ("3 horas").
 */
export function waitText(seconds: number, language: Language): string {
  const minutes = Math.max(1, Math.ceil(seconds / SECONDS_PER_MINUTE));
  const [value, unit] = minutes > WAIT_MINUTES_MAX ? [Math.ceil(minutes / MINUTES_PER_HOUR), 'hour'] : [minutes, 'minute'];
  return new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: 'long' }).format(value);
}

/** The refusal whose wait is said in seconds (Story 9.4): it is a few seconds, and a minute would be far too long. */
const SAID_IN_SECONDS = 'limit.request_rate';

function secondsText(seconds: number, language: Language): string {
  return new Intl.NumberFormat(language, { style: 'unit', unit: 'second', unitDisplay: 'long' }).format(Math.ceil(seconds));
}

/** The params of a problem, with `wait` in words when it says how long to wait (`retryAfterSeconds`, Story 8.5). */
function withWait(params: MessageParams, code: string | null, language: Language): MessageParams {
  const seconds = params.retryAfterSeconds;
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return params;
  }
  return { ...params, wait: code === SAID_IN_SECONDS ? secondsText(seconds, language) : waitText(seconds, language) };
}

/** The refusal whose `params.missing` lists the kinds a new password lacks (public contract 1.95.0). */
const PASSWORD_TOO_SIMPLE = 'request.password_too_simple';

/**
 * The params of a problem, with `missing` in words when it is the password refusal that lists the kinds lacking: each
 * kind known here, in the backend's order, joined as a list ("an uppercase letter and a number"). Unknown kinds are
 * left out; with none known `{missing}` stays unfilled and the category's text is shown.
 */
function withMissing(body: unknown, params: MessageParams, code: string | null, language: Language): MessageParams {
  if (code !== PASSWORD_TOO_SIMPLE) {
    return params;
  }
  // Only a list of known kinds fills the placeholder: never a raw value of the problem.
  const rest = Object.fromEntries(Object.entries(params).filter(([name]) => name !== 'missing'));
  const raw = isRecord(body) && isRecord(body.params) ? body.params.missing : undefined;
  const words: Readonly<Record<string, string>> = messagesFor(language).passwordStrength.missing;
  const kinds = Array.isArray(raw) ? raw.filter((kind): kind is string => typeof kind === 'string' && Object.hasOwn(words, kind)) : [];
  if (kinds.length === 0) {
    return rest;
  }
  const list = new Intl.ListFormat(language, { style: 'long', type: 'conjunction' }).format(kinds.map((kind) => words[kind] ?? kind));
  return { ...rest, missing: list };
}

/**
 * The text for a backend problem detail (`category`, `code`, `params`): the code's own text, else
 * its category's text, else the generic `server` text. A code or category is never shown. A problem that says how long
 * to wait (`params.retryAfterSeconds`, Story 8.5) fills `{wait}` with it in words, a too-simple password fills
 * `{missing}` with the kinds it lacks in words, and a `limit` one (Story 9.3) says its
 * value and use with their units and fills `{reset}` with when it resets.
 */
export function errorText(body: unknown, language: Language): string {
  const errors = messagesFor(language).errors;
  const generic = errors.categories.server;
  const fields = problemFields(body);
  const { category, code } = fields;
  const waiting = withWait(withMissing(body, fields.params, code, language), code, language);
  const params = category === 'limit' ? limitParams(waiting, language) : waiting;
  if (category === null || !Object.hasOwn(errors.categories, category)) {
    return generic;
  }
  const known = category as keyof typeof errors.categories;
  const categoryText = interpolate(errors.categories[known], params);
  const reasons: Readonly<Record<string, string>> = errors.codes[known];
  const reason = code?.startsWith(`${known}.`) ? code.slice(known.length + 1) : null;
  if (reason === null || !Object.hasOwn(reasons, reason)) {
    return categoryText;
  }
  const suspended: Readonly<Record<string, string>> = messagesFor(language).usage.suspended;
  if (known === 'limit' && Object.hasOwn(suspended, reason) && typeof fields.params.value === 'number' && isSuspended({ value: fields.params.value })) {
    return suspended[reason] ?? categoryText;
  }
  const text = interpolate(reasons[reason] ?? '', params);
  // A text whose placeholder the problem did not fill falls back to its category's text.
  return UNFILLED.test(text) || text === '' ? categoryText : text;
}

/**
 * The text for a failed material's code (Story 1.15: `material.failure`, such as `ingestion.password_required`): the
 * code's own text, else its category's, else the generic one. The code itself is never shown.
 */
export function failureText(code: string | undefined, language: Language): string {
  const category = code?.split('.')[0] ?? '';
  return errorText({ category, code }, language);
}
