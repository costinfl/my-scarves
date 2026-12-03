import { describe, expect, it } from 'vitest';
import type { Scarf } from '../../pipeline/lib/types.ts';
import { acquiredLine, formatDate, matchLine, scarfCaption, scarfFacts } from './scarf-facts.ts';

const scarf = (extra: Partial<Scarf> = {}): Scarf => ({ id: 's-1', clubQid: 'Q1', status: 'owned', ...extra });

describe('formatDate', () => {
  it.each([
    ['2024-05-12', '12 May 2024'],
    ['2024-05-02', '2 May 2024'],
    ['2024-05', 'May 2024'],
    ['2024', '2024'],
    ['2024-13', '2024-13'], // not a month: shown as typed
    ['last summer', 'last summer'],
  ])('%s -> %s', (input, shown) => expect(formatDate(input)).toBe(shown));
});

describe('scarf facts', () => {
  it('words where and when I got it', () => {
    expect(acquiredLine(scarf({ acquired: { date: '2024-05-12', place: 'Giulești' } }))).toBe('Got at Giulești, 12 May 2024');
    expect(acquiredLine(scarf({ acquired: { date: '2024' } }))).toBe('Got 2024');
    expect(acquiredLine(scarf({ acquired: { place: 'club shop' } }))).toBe('Got at club shop');
    expect(acquiredLine(scarf())).toBeUndefined();
  });

  it('words the game, with an en dash in a plain score', () => {
    expect(matchLine(scarf({ match: { opponent: 'Dinamo', competition: 'Liga I', score: '2-1' } }))).toBe('vs Dinamo, Liga I, 2–1');
    expect(matchLine(scarf({ match: { score: '3:3 (4-5 pens)' } }))).toBe('3:3 (4-5 pens)');
    expect(matchLine(scarf())).toBeUndefined();
  });

  it('lists the facts in reading order and skips what is missing', () => {
    const full = scarf({
      type: 'match',
      acquired: { date: '2024-05-12', place: 'Giulești' },
      match: { opponent: 'Dinamo', competition: 'Liga I' },
      price: { amount: 50, currency: 'RON' },
      condition: 'good',
    });
    expect(scarfFacts(full)).toEqual(['Match scarf', 'Got at Giulești, 12 May 2024', 'Game: vs Dinamo, Liga I', '50 RON', 'Condition: good']);
    expect(scarfFacts(scarf())).toEqual([]);
  });

  it('gives a wall tile one short line', () => {
    expect(scarfCaption(scarf({ acquired: { place: 'Giulești' }, match: { opponent: 'Dinamo' } }))).toBe('Giulești · vs Dinamo');
    expect(scarfCaption(scarf({ acquired: { date: '2024' } }))).toBeUndefined();
  });
});
