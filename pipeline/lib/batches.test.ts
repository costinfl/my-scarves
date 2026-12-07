import { describe, expect, it } from 'vitest';
import { planBatches } from './batches.ts';

const known = ['ALB', 'AND', 'ARM', 'AUT', 'AZE'];

describe('planBatches', () => {
  it('takes every association for ALL or an empty input, split into batches', () => {
    expect(planBatches(known, 'ALL', 2).batches).toEqual(['ALB AND', 'ARM AUT', 'AZE']);
    expect(planBatches(known, '', 5).batches).toEqual(['ALB AND ARM AUT AZE']);
    expect(planBatches(known, undefined, 5).codes).toEqual(known);
  });
  it('balances the batches instead of leaving a tiny last one', () => {
    const sizes = planBatches(Array.from({ length: 55 }, (_, i) => `C${i}`), 'ALL').batches.map((b) => b.split(' ').length);
    expect(sizes).toEqual([14, 14, 14, 13]);
  });
  it('normalises case, spacing and repeats', () => {
    expect(planBatches(known, ' and  arm AND ').codes).toEqual(['AND', 'ARM']);
  });
  it('refuses codes it does not know', () => {
    expect(() => planBatches(known, 'ALB XXX')).toThrow(/XXX/);
  });
});
