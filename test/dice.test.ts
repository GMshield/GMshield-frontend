import { afterEach, describe, expect, it, vi } from 'vitest';

import { DICE, MAX_SIDES, MAX_TOTAL, MIN_SIDES, cryptoUint32, drawDie, parseFormula, resultsText, roll, rollSentence, singleDie, type RandomSource, type Sides } from '@/dice';

/** A source that gives `values` in turn, then fails: every draw a test makes is one it planned. */
function scripted(values: readonly number[]): RandomSource & { readonly calls: () => number } {
  let next = 0;
  const source = () => {
    const value = values[next];
    if (value === undefined) {
      throw new Error('The scripted source ran out.');
    }
    next += 1;
    return value;
  };
  return Object.assign(source, { calls: () => next });
}

const SENTENCE = '{formula}: {dice}, total {total}';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the dice (Story 6.3)', () => {
  it('with a button are d2, d3, d4, d6, d8, d10, d12, d20 and d100, in that order', () => {
    expect(DICE).toEqual([2, 3, 4, 6, 8, 10, 12, 20, 100]);
  });

  it('any die from d2 to d1000 is drawn, each face once from an enumerating source; no other number of sides is', () => {
    expect([MIN_SIDES, MAX_SIDES]).toEqual([2, 1000]);
    for (const sides of [2, 3, 5, 7, 30, 1000]) {
      const source = scripted(Array.from({ length: sides }, (_, value) => value));
      expect(Array.from({ length: sides }, () => drawDie(sides, source))).toEqual(Array.from({ length: sides }, (_, index) => index + 1));
    }
    for (const sides of [0, 1, 1001, 2.5, -6, Number.NaN]) {
      expect(() => drawDie(sides, () => 0), String(sides)).toThrow(RangeError);
    }
  });

  it('every face of every die can occur: a source enumerating 0 to S-1 gives each face from 1 to S once', () => {
    for (const sides of DICE) {
      const source = scripted(Array.from({ length: sides }, (_, value) => value));
      const faces = Array.from({ length: sides }, () => drawDie(sides, source));
      expect(faces).toEqual(Array.from({ length: sides }, (_, index) => index + 1));
    }
  });

  it('every face of every die can occur from the top of the accepted range too, and never outside 1 to S', () => {
    for (const sides of DICE) {
      const limit = 2 ** 32 - (2 ** 32 % sides);
      const source = scripted(Array.from({ length: sides }, (_, index) => limit - sides + index));
      const faces = Array.from({ length: sides }, () => drawDie(sides, source));
      expect(faces).toEqual(Array.from({ length: sides }, (_, index) => index + 1));
    }
  });

  it('20,000 real draws per die from crypto.getRandomValues stay within 1 to S and cover every face', () => {
    const random = vi.spyOn(Math, 'random');
    for (const sides of DICE) {
      // One check per die, not four per draw: 560,000 expect calls ran past the 10 s timeout on a loaded runner.
      const seen = new Set<number>();
      const outside: number[] = [];
      for (let draw = 0; draw < 20_000; draw += 1) {
        const face = drawDie(sides);
        if (!Number.isInteger(face) || face < 1 || face > sides) {
          outside.push(face);
        }
        seen.add(face);
      }
      expect(outside).toEqual([]);
      expect(seen.size).toBe(sides);
    }
    expect(random).not.toHaveBeenCalled();
  });

  it('draws from crypto.getRandomValues, one Uint32 at a time', () => {
    const getRandomValues = vi.spyOn(globalThis.crypto, 'getRandomValues');
    const value = cryptoUint32();
    expect(getRandomValues).toHaveBeenCalledTimes(1);
    expect(getRandomValues.mock.calls[0]?.[0]).toBeInstanceOf(Uint32Array);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThan(2 ** 32);
  });

  it('throws away a value that would bias the draw (rejection sampling) and draws again', () => {
    for (const sides of DICE.filter((d) => 2 ** 32 % d !== 0)) {
      const limit = 2 ** 32 - (2 ** 32 % sides);
      // Every value from the limit up is refused; the next accepted value decides.
      const source = scripted([limit, 2 ** 32 - 1, 0]);
      expect(drawDie(sides, source)).toBe(1);
      expect(source.calls()).toBe(3);
    }
    // A die that divides 2^32 has no biased value: the largest one is its top face.
    for (const sides of [4, 8] as const) {
      const source = scripted([2 ** 32 - 1]);
      expect(drawDie(sides, source)).toBe(sides);
    }
  });

  it('refuses a source that gives anything but a Uint32', () => {
    for (const bad of [-1, 2 ** 32, 0.5, Number.NaN]) {
      expect(() => drawDie(6, scripted([bad]))).toThrow(RangeError);
    }
  });
});

describe('a formula (Story 6.3)', () => {
  it.each([
    ['d20', '1d20'],
    ['2d6+3', '2d6+3'],
    ['1d8-2', '1d8-2'],
    [' 2D6 + 3 ', '2d6+3'],
    ['1d8+2d6-1', '1d8+2d6-1'],
    ['4d6-1', '4d6-1'],
    ['1d8+2d6+3', '1d8+2d6+3'],
    ['d100', '1d100'],
    ['100d6', '100d6'],
    ['1d6+1000', '1d6+1000'],
    ['1d6+0', '1d6+0'],
    ['3+1d6', '3+1d6'],
    ['2d6-1d4', '2d6-1d4'],
    ['60d6+40d4', '60d6+40d4'],
    ['\t1d12\n', '1d12'],
    ['\t2d6\n-\t1 ', '2d6-1'],
    ['1d6+2+3', '1d6+2+3'],
    // 2026-12-10: any die from d2 to d1000, and Dalton's long formula.
    ['d2', '1d2'],
    ['d3', '1d3'],
    ['3d3+1', '3d3+1'],
    ['1d7', '1d7'],
    ['2d30', '2d30'],
    ['1d1000', '1d1000'],
    ['2d12+5+4d6+1d8+1d6', '2d12+5+4d6+1d8+1d6'],
    [' 2D12 + 5 + 4d6 + 1d8 + 1d6 ', '2d12+5+4d6+1d8+1d6'],
    // 2026-12-10: multiplication, before addition and subtraction.
    ['2d6*3', '2d6*3'],
    ['3*2d6', '3*2d6'],
    ['d8*2+3', '1d8*2+3'],
    ['1d4*1d6', '1d4*1d6'],
    ['2d6*3*2-1d4*2+5', '2d6*3*2-1d4*2+5'],
    [' 2D6 * 3 + 1 ', '2d6*3+1'],
    ['\t2d6\n*\t3 ', '2d6*3'],
    ['2d6*0', '2d6*0'],
    ['3*4+1d6', '3*4+1d6'],
    ['100d1000*1000*10', '100d1000*1000*10'],
  ])('reads %j as %j', (text, normalised) => {
    expect(parseFormula(text)?.text).toBe(normalised);
  });

  it.each([
    ['1d1'],
    ['1d0'],
    ['1d1001'],
    ['1d03'],
    ['abc'],
    [''],
    ['   '],
    ['60d6+41d4'],
    ['101d6'],
    ['0d6'],
    ['+2d6'],
    ['-2d6'],
    ['2d6+'],
    ['3'],
    ['3+4'],
    ['2d'],
    ['d'],
    ['2d6++3'],
    ['2d6+3d'],
    ['2d6*'],
    ['*2d6'],
    ['2d6**3'],
    ['2d6*+3'],
    ['2d6*-3'],
    ['3*4'],
    ['2d6x3'],
    ['2d6×3'],
    ['2d6/2'],
    ['(2d6+3)*2'],
    ['2d6*1001'],
    ['2d6* 1 0'],
    // The largest total it could reach passes one billion.
    ['100d1000*1000*11'],
    ['1d6+1000*1000*1000'],
    ['1d6+1000*1000*500+1000*1000*500'],
    ['2d6+1001'],
    ['02d6'],
    ['2d06'],
    ['2d6+03'],
    ['1d20d6'],
    ['2x6'],
    ['1e2d6'],
    ['2d6 3'],
    ['１d6'],
    ['1d10 0'],
    ['1 2d6'],
    ['2d6+1 0'],
    ['1 d12'],
    ['1d 12'],
    ['\t1 d 12\n'],
    ['2 d6'],
    ['2d 6+3'],
  ])('refuses %j', (text) => {
    expect(parseFormula(text)).toBeNull();
  });

  it('keeps each term with its sign and kind', () => {
    expect(parseFormula('1d8+2d6-1')?.terms).toEqual([
      { sign: 1, factors: [{ kind: 'dice', count: 1, sides: 8 }] },
      { sign: 1, factors: [{ kind: 'dice', count: 2, sides: 6 }] },
      { sign: -1, factors: [{ kind: 'number', value: 1 }] },
    ]);
  });

  it('keeps the factors of a product together in their term', () => {
    expect(parseFormula('2d6*3-2*1d4+5')?.terms).toEqual([
      { sign: 1, factors: [{ kind: 'dice', count: 2, sides: 6 }, { kind: 'number', value: 3 }] },
      { sign: -1, factors: [{ kind: 'number', value: 2 }, { kind: 'dice', count: 1, sides: 4 }] },
      { sign: 1, factors: [{ kind: 'number', value: 5 }] },
    ]);
    expect(MAX_TOTAL).toBe(1_000_000_000);
  });
});

describe('a roll (Story 6.3)', () => {
  it('a die button: "1d20", one result, the total equal to it', () => {
    const result = roll(singleDie(20), scripted([16]));
    expect(result).toEqual({ formula: '1d20', results: [17], total: 17 });
  });

  it('"2d6+3": two results from 1 to 6, the total their sum plus 3', () => {
    const formula = parseFormula('2d6+3');
    expect(formula).not.toBeNull();
    const result = roll(formula!, scripted([3, 4]));
    expect(result).toEqual({ formula: '2d6+3', results: [4, 5], total: 12 });
  });

  it('"1d8-2": the total is the result minus 2, below 1 when it rolls low', () => {
    expect(roll(parseFormula('1d8-2')!, scripted([0])).total).toBe(-1);
  });

  it('"1d8+2d6-1": one 1-8 and two 1-6 results, in the formula\'s order, the total their sum minus 1', () => {
    expect(roll(parseFormula('1d8+2d6-1')!, scripted([7, 5, 0]))).toEqual({ formula: '1d8+2d6-1', results: [8, 6, 1], total: 14 });
  });

  it('a subtracted dice group counts against the total', () => {
    expect(roll(parseFormula('2d6-1d4')!, scripted([5, 5, 3])).total).toBe(8);
  });

  it('rolls stay within their dice\'s ranges with the real source', () => {
    for (let index = 0; index < 200; index += 1) {
      const result = roll(parseFormula('1d8+2d6-1')!);
      expect(result.results).toHaveLength(3);
      expect(result.results[0]).toBeGreaterThanOrEqual(1);
      expect(result.results[0]).toBeLessThanOrEqual(8);
      for (const face of result.results.slice(1)) {
        expect(face).toBeGreaterThanOrEqual(1);
        expect(face).toBeLessThanOrEqual(6);
      }
      expect(result.total).toBe(result.results.reduce((sum, face) => sum + face, 0) - 1);
    }
  });

  it('"2d12+5+4d6+1d8+1d6": eight dice in the formula\'s order, the total their sum plus 5', () => {
    const result = roll(parseFormula('2d12+5+4d6+1d8+1d6')!, scripted([6, 2, 0, 3, 5, 1, 4, 1]));
    expect(result).toEqual({ formula: '2d12+5+4d6+1d8+1d6', results: [7, 3, 1, 4, 6, 2, 5, 2], total: 35 });
  });

  it('multiplies before it adds: a dice group is worth the sum of its dice, a term the product of its factors', () => {
    // 2d6 = 4 + 5 = 9, times 3 = 27.
    expect(roll(parseFormula('2d6*3')!, scripted([3, 4]))).toEqual({ formula: '2d6*3', results: [4, 5], total: 27 });
    expect(roll(parseFormula('3*2d6')!, scripted([3, 4])).total).toBe(27);
    // 1d8 = 5, times 2 = 10, plus 3 = 13: not (5 + 3) * 2.
    expect(roll(parseFormula('1d8*2+3')!, scripted([4])).total).toBe(13);
    expect(roll(parseFormula('3+1d8*2')!, scripted([4])).total).toBe(13);
    // Two dice groups multiplied: 1d4 = 3, 1d6 = 5.
    expect(roll(parseFormula('1d4*1d6')!, scripted([2, 4]))).toEqual({ formula: '1d4*1d6', results: [3, 5], total: 15 });
    // 2d6*3*2 = 9*6 = 54; 1d4*2 = 4*2 = 8, subtracted; plus 5.
    expect(roll(parseFormula('2d6*3*2-1d4*2+5')!, scripted([3, 4, 3]))).toEqual({ formula: '2d6*3*2-1d4*2+5', results: [4, 5, 4], total: 51 });
    expect(roll(parseFormula('2d6*0+1')!, scripted([3, 4])).total).toBe(1);
    // The largest formula allowed stays exact.
    expect(roll(parseFormula('100d1000*1000*10')!, () => 999).total).toBe(MAX_TOTAL);
  });

  it('a d2 and a d3 roll within their sides', () => {
    expect(roll(parseFormula('2d2+3d3')!, scripted([0, 1, 0, 1, 2]))).toEqual({ formula: '2d2+3d3', results: [1, 2, 1, 2, 3], total: 9 });
  });

  it('each die button\'s formula reads back as itself', () => {
    for (const sides of DICE) {
      expect(parseFormula(singleDie(sides as Sides).text)).toEqual(singleDie(sides));
    }
  });
});

describe("a roll's dice as text (2026-12-10)", () => {
  it('one dice group: its results alone, whatever the modifiers', () => {
    expect(resultsText('1d20', [17])).toBe('17');
    expect(resultsText('2d6+3', [4, 5])).toBe('4, 5');
    expect(resultsText('3+2d6-1', [4, 5])).toBe('4, 5');
  });

  it('several dice groups: each one named, in the formula\'s order, a subtracted one with its sign', () => {
    expect(resultsText('2d12+5+4d6+1d8+1d6', [7, 3, 1, 4, 6, 2, 5, 2])).toBe('2d12: 7, 3 · 4d6: 1, 4, 6, 2 · 1d8: 5 · 1d6: 2');
    expect(resultsText('2d6-1d4', [6, 6, 4])).toBe('2d6: 6, 6 · -1d4: 4');
    expect(resultsText('1d8+2d6-1', [8, 6, 1], '; ')).toBe('1d8: 8; 2d6: 6, 1');
    // A product's numbers are not repeated; the sign of a subtracted term is on its first dice group.
    expect(resultsText('2d6*3', [4, 5])).toBe('4, 5');
    expect(resultsText('2d6*3+1d4*2', [4, 5, 3])).toBe('2d6: 4, 5 · 1d4: 3');
    expect(resultsText('1d4*1d6', [3, 5])).toBe('1d4: 3 · 1d6: 5');
    expect(resultsText('2d6-2*1d4*1d6', [4, 5, 3, 5])).toBe('2d6: 4, 5 · -1d4: 3 · 1d6: 5');
  });

  it('a formula that does not read, or other dice than its own: the results alone', () => {
    expect(resultsText('abc', [1, 2])).toBe('1, 2');
    expect(resultsText('1d8+2d6', [1, 2])).toBe('1, 2');
    expect(resultsText('1d8+2d6', [])).toBe('');
  });
});

describe("a roll's sentence (Story 6.3)", () => {
  it('says the formula, the dice and the total in one sentence', () => {
    expect(rollSentence({ formula: '2d6+3', results: [4, 5], total: 12 }, SENTENCE)).toBe('2d6+3: 4, 5, total 12');
    expect(rollSentence({ formula: '1d8-2', results: [1], total: -1 }, SENTENCE)).toBe('1d8-2: 1, total -1');
    expect(rollSentence({ formula: '1d8+2d6-1', results: [8, 6, 1], total: 14 }, SENTENCE)).toBe('1d8+2d6-1: 1d8: 8; 2d6: 6, 1, total 14');
  });

  it('leaves any other placeholder as it is', () => {
    expect(rollSentence({ formula: '1d4', results: [2], total: 2 }, '{formula} {other} {total}')).toBe('1d4 {other} 2');
  });
});
