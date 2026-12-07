import { describe, expect, it } from 'vitest';
import type { Club } from './types.ts';
import { keptOutsideLeagues } from './coverage.ts';

const club = (qid: string, name: string, season: string): Club => ({ qid, name, association: 'ROU', leagues: [{ league: 'Q1', tier: 2, season }], stadiumIds: [] });

describe('keptOutsideLeagues', () => {
  const clubs = [club('Q1', 'Rapid', '2026-27'), club('Q2', 'Gloria Buzău', '2024-25')];

  it('lists clubs I own or packed that are not in a league this season, and unknown QIDs', () => {
    const lines = keptOutsideLeagues({
      season: '2026-27',
      clubs,
      scarves: [
        { id: 's1', clubQid: 'Q1', status: 'owned' },
        { id: 's2', clubQid: 'Q2', status: 'owned' },
        { id: 's3', clubQid: 'Q9', status: 'owned' },
      ],
      packs: [{ id: 'p', name: 'Favourites', clubs: ['Q2', 'Q1'] }],
    });
    expect(lines.slice(4)).toEqual([
      '- ROU Gloria Buzău (Q2): not in tier 1/2 in 2026-27, last seen 2024-25 (scarf, pack "Favourites")',
      '- Q9: not in the imported clubs at all (scarf)',
    ]);
  });

  it('says so when nothing is outside', () => {
    expect(keptOutsideLeagues({ season: '2026-27', clubs, scarves: [{ id: 's1', clubQid: 'Q1', status: 'owned' }], packs: [] }).at(-1)).toBe('None.');
  });
});
