/**
 * Dice (Story 6.3): the one place for the rules of a roll. It reads a formula, draws each die from the browser's
 * cryptographically secure source and works out the total. It is pure (no request, no storage), so a roll works with
 * no connection once the page has loaded. Story 6.4's backend check copies these rules.
 *
 * The grammar: a sum of terms joined by `+` or `-`, each term a product of factors joined by `*`, such as "1d8+2d6+3",
 * "4d6-1", "d20" or "2d6*3+1d4".
 * - A factor is a dice group `[N]dS` (an omitted N means 1) or a whole number. A term is one factor or several
 *   multiplied (2026-12-10: "2d6*3", "2*1d8", "1d4*1d6"); multiplication comes before addition and subtraction, as in
 *   arithmetic, and there are no parentheses. Terms come in any order and any number: a number may come first
 *   ("3+1d6"), a term may be subtracted ("2d6-1d4"), and several numbers are allowed and kept as written ("1d6+2+3").
 * - The first term has no sign, and at least one dice group is needed.
 * - S is any whole number from 2 to 1000 (2026-12-10: a d2, a d3, a d7 or a d30 rolls too, not only the seven dice of
 *   the first version); N runs from 1 to 100 and a number from 0 to 1000, with at most 100 dice in all. The number of
 *   terms is not capped, so "2d12+5+4d6+1d8+1d6" reads.
 * - The largest total a formula could reach (every die at its highest, every term added) is at most one billion
 *   ({@link MAX_TOTAL}): a limit of size, so that a product never leaves the whole numbers both sides compute exactly.
 * - Numbers are written without leading zeros ("02d6", "2d06" and "2d6+03" are refused; "0" alone is a number).
 * - White space (any, tabs and line breaks too) may stand only at either end and around a `+`, `-` or `*`
 *   (" 2D6 + 3 "). It is refused inside a factor: between two digits ("1d10 0", "2d6+1 0", "1 2d6"), between a digit and
 *   `d` ("1 d12") and between `d` and a digit ("1d 12").
 * - `D` reads as `d`. The normalised form (no white space, the count written: "1d20") is what is shown.
 */

/** The dice that have a button, in the order the roller shows them. A formula takes any die from d2 to d1000. */
export const DICE = [2, 3, 4, 6, 8, 10, 12, 20, 100] as const;
/** A die's number of sides: a whole number from {@link MIN_SIDES} to {@link MAX_SIDES}. */
export type Sides = number;

/** The fewest and the most sides of a die. The most is a limit of size, not of any game system. */
export const MIN_SIDES = 2;
export const MAX_SIDES = 1000;

/** The most dice in one group, and in one formula. */
export const MAX_DICE = 100;
/** The largest number written in a formula (added, subtracted or multiplied). */
export const MAX_MODIFIER = 1000;
/** The largest total a formula may be able to reach: every die at its highest and every term added. */
export const MAX_TOTAL = 1_000_000_000;

export type DiceFactor = { readonly kind: 'dice'; readonly count: number; readonly sides: Sides };
export type NumberFactor = { readonly kind: 'number'; readonly value: number };
export type Factor = DiceFactor | NumberFactor;
/** A term: its sign, and its factors multiplied together (one factor when nothing is multiplied). */
export type Term = { readonly sign: 1 | -1; readonly factors: readonly Factor[] };

/** A formula that reads: its normalised text and its terms, in order. */
export type Formula = { readonly text: string; readonly terms: readonly Term[] };

/** A roll: the formula's normalised text, each die's result in the formula's order, and the total. */
export type Roll = { readonly formula: string; readonly results: readonly number[]; readonly total: number };

/** A source of uniform whole numbers from 0 to 2^32 - 1. */
export type RandomSource = () => number;

const UINT32_RANGE = 2 ** 32;

/** One `Uint32` from `crypto.getRandomValues`, the default source. Never `Math.random`. */
export function cryptoUint32(): number {
  const buffer = globalThis.crypto.getRandomValues(new Uint32Array(1));
  // Never undefined; NaN would make drawDie throw rather than give a biased face.
  return buffer.at(0) ?? Number.NaN;
}

/**
 * One die from 1 to `sides`, without modulo bias: a value at or above the largest multiple of `sides` under 2^32 is
 * thrown away and another is drawn (rejection sampling).
 */
export function drawDie(sides: Sides, random: RandomSource = cryptoUint32): number {
  if (!Number.isInteger(sides) || sides < MIN_SIDES || sides > MAX_SIDES) {
    throw new RangeError(`A die has from ${MIN_SIDES} to ${MAX_SIDES} sides.`);
  }
  const limit = UINT32_RANGE - (UINT32_RANGE % sides);
  for (;;) {
    const value = random();
    if (!Number.isInteger(value) || value < 0 || value >= UINT32_RANGE) {
      throw new RangeError('The random source must give whole numbers from 0 to 2^32 - 1.');
    }
    if (value < limit) {
      return (value % sides) + 1;
    }
  }
}

function isDigit(character: string | undefined): boolean {
  return character !== undefined && character >= '0' && character <= '9';
}

/** A number written with no leading zero and within `min` and `max`, else null. */
function readNumber(digits: string, min: number, max: number): number | null {
  if (digits === '' || digits.length > String(max).length || (digits.length > 1 && digits.startsWith('0'))) {
    return null;
  }
  const value = Number(digits);
  return value >= min && value <= max ? value : null;
}

function sidesOf(digits: string): Sides | null {
  return readNumber(digits, MIN_SIDES, MAX_SIDES);
}

/** A term's normalised text: its sign (none for the first), then its factors, "NdS" or a number, joined by "*". */
function termText(term: Term, first: boolean): string {
  const body = term.factors.map((factor) => (factor.kind === 'dice' ? `${factor.count}d${factor.sides}` : String(factor.value))).join('*');
  if (first) {
    return body;
  }
  return (term.sign === 1 ? '+' : '-') + body;
}

function isSpace(character: string | undefined): boolean {
  return character !== undefined && /^\s$/.test(character);
}

function skipSpace(source: string, from: number): number {
  let at = from;
  while (isSpace(source[at])) {
    at += 1;
  }
  return at;
}

function skipDigits(source: string, from: number): number {
  let at = from;
  while (isDigit(source[at])) {
    at += 1;
  }
  return at;
}

/** The factor written at `from` (no white space inside it) and where it ends, or null when none reads there. */
function readFactor(source: string, from: number): { readonly factor: Factor; readonly end: number } | null {
  const digitsEnd = skipDigits(source, from);
  const digits = source.slice(from, digitsEnd);
  if (source[digitsEnd] !== 'd') {
    const value = readNumber(digits, 0, MAX_MODIFIER);
    return value === null ? null : { factor: { kind: 'number', value }, end: digitsEnd };
  }
  const sidesEnd = skipDigits(source, digitsEnd + 1);
  const count = digits === '' ? 1 : readNumber(digits, 1, MAX_DICE);
  const sides = sidesOf(source.slice(digitsEnd + 1, sidesEnd));
  return count === null || sides === null ? null : { factor: { kind: 'dice', count, sides }, end: sidesEnd };
}

/** The dice groups of a formula's terms, in the formula's order, each with its term's sign. */
function diceOf(terms: readonly Term[]): { readonly sign: 1 | -1; readonly first: boolean; readonly group: DiceFactor }[] {
  return terms.flatMap((term) => {
    const groups = term.factors.filter((factor) => factor.kind === 'dice');
    return groups.map((group, index) => ({ sign: term.sign, first: index === 0, group }));
  });
}

/**
 * Whether the formula's largest possible total is within {@link MAX_TOTAL}. Each product is checked as it grows, so no
 * number here passes 10^14 and every step is exact.
 */
function withinTotal(terms: readonly Term[]): boolean {
  let sum = 0;
  for (const term of terms) {
    let product = 1;
    for (const factor of term.factors) {
      product *= factor.kind === 'dice' ? factor.count * factor.sides : factor.value;
      if (product > MAX_TOTAL) {
        return false;
      }
    }
    sum += product;
    if (sum > MAX_TOTAL) {
      return false;
    }
  }
  return true;
}

/** The formula `text` reads as, or null when it does not follow the grammar. */
export function parseFormula(text: string): Formula | null {
  const source = text.replaceAll('D', 'd');
  const terms: Term[] = [];
  let sign: 1 | -1 = 1;
  let factors: Factor[] = [];
  let at = skipSpace(source, 0);
  for (;;) {
    const read = readFactor(source, at);
    if (read === null) {
      return null;
    }
    factors.push(read.factor);
    at = skipSpace(source, read.end);
    const operator = source[at];
    if (operator === '*') {
      at = skipSpace(source, at + 1);
      continue;
    }
    terms.push({ sign, factors });
    if (at >= source.length) {
      break;
    }
    if (operator !== '+' && operator !== '-') {
      return null;
    }
    sign = operator === '-' ? -1 : 1;
    factors = [];
    at = skipSpace(source, at + 1);
  }
  const dice = diceOf(terms).reduce((sum, { group }) => sum + group.count, 0);
  if (dice === 0 || dice > MAX_DICE || !withinTotal(terms)) {
    return null;
  }
  return { text: terms.map((term, index) => termText(term, index === 0)).join(''), terms };
}

/** The formula of one die of a kind, such as "1d20" (a die button). */
export function singleDie(sides: Sides): Formula {
  return { text: `1d${sides}`, terms: [{ sign: 1, factors: [{ kind: 'dice', count: 1, sides }] }] };
}

/**
 * Draws every die of `formula`, in order, and works out the total: a dice group is worth the sum of its dice, a term
 * the product of its factors, and the total the terms added up, each with its sign.
 */
export function roll(formula: Formula, random: RandomSource = cryptoUint32): Roll {
  const results: number[] = [];
  let total = 0;
  for (const term of formula.terms) {
    let product = 1;
    for (const factor of term.factors) {
      if (factor.kind === 'number') {
        product *= factor.value;
        continue;
      }
      let sum = 0;
      for (let index = 0; index < factor.count; index += 1) {
        const result = drawDie(factor.sides, random);
        results.push(result);
        sum += result;
      }
      product *= sum;
    }
    total += term.sign * product;
  }
  return { formula: formula.text, results, total };
}

/** One dice group of a roll: its name ("2d12"; "-1d4" for the first group of a subtracted term) and its own results. */
export type DiceGroup = { readonly name: string; readonly results: readonly number[] };

/**
 * A roll's results by dice group, in the formula's order, when the formula has several groups: the GM then sees which
 * die gave what. Empty for one group, for a formula that does not read, and when `results` are not the formula's dice:
 * the results are then shown alone.
 */
export function diceGroups(formula: string, results: readonly number[]): readonly DiceGroup[] {
  const groups = diceOf(parseFormula(formula)?.terms ?? []);
  const dice = groups.reduce((sum, { group }) => sum + group.count, 0);
  if (groups.length < 2 || dice !== results.length) {
    return [];
  }
  let next = 0;
  return groups.map(({ sign, first, group }) => {
    const own = results.slice(next, next + group.count);
    next += group.count;
    return { name: `${sign === -1 && first ? '-' : ''}${group.count}d${group.sides}`, results: own };
  });
}

/**
 * The dice of a roll as text. With one dice group, its results: "4, 5". With several ({@link diceGroups}), each group
 * named: "2d12: 7, 3 · 4d6: 1, 4, 6, 2 · 1d8: 5"; a subtracted group keeps its minus sign ("-1d4: 2"). The numbers
 * added or multiplied are not repeated: the formula beside it shows them.
 */
export function resultsText(formula: string, results: readonly number[], between = ' · '): string {
  const groups = diceGroups(formula, results);
  if (groups.length === 0) {
    return results.join(', ');
  }
  return groups.map((group) => `${group.name}: ${group.results.join(', ')}`).join(between);
}

/**
 * The roll as one sentence for a screen reader, from the translated `template` with `{formula}`, `{dice}` and `{total}`:
 * "2d6+3: 4, 5, total 12"; with several dice groups, "1d8+2d6: 1d8: 5; 2d6: 3, 4, total 12".
 */
export function rollSentence(result: Roll, template: string): string {
  const values: Readonly<Record<string, string>> = {
    formula: result.formula,
    dice: resultsText(result.formula, result.results, '; '),
    total: String(result.total),
  };
  return template.replace(/\{(formula|dice|total)\}/g, (placeholder, name: string) => values[name] ?? placeholder);
}
