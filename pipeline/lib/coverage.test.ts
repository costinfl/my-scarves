import { describe, expect, it } from 'vitest';
import type { Club } from './types.ts';
import { keptOutsideLeagues, otherClubsSection } from './coverage.ts';
import { noEnrichment } from './catalog.ts';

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
      '- ROU Gloria Buzău (Q2): not in tier 1/2 in 2026-27, last seen 2024-25 (scarf, pack "Favourites"); to move it: npm run add-club -- "Gloria Buzău" ROU --qid Q2',
      '- Q9: not in the imported clubs at all (scarf); add it with npm run add-club -- "<name>" <CODE> --qid Q9',
    ]);
  });

  it('says so when nothing is outside', () => {
    expect(keptOutsideLeagues({ season: '2026-27', clubs, scarves: [{ id: 's1', clubQid: 'Q1', status: 'owned' }], packs: [] }).at(-1)).toBe('None.');
  });
});

describe('other clubs in the report', () => {
  const clubs = [club('Q1', 'Rapid', '2026-27'), club('Q2', 'Gloria Buzău', '2024-25')];

  it('does not ask me to move a club that is already on my list, and tells me how to move the others', () => {
    const scarves = [{ id: 's2', clubQid: 'Q2', status: 'owned' as const }];
    expect(keptOutsideLeagues({ season: '2026-27', clubs, scarves, packs: [] }).at(-1)).toContain('npm run add-club -- "Gloria Buzău" ROU --qid Q2');
    expect(keptOutsideLeagues({ season: '2026-27', clubs, scarves, packs: [], otherClubs: [{ qid: 'Q2', name: 'Gloria Buzău', association: 'ROU' }] }).at(-1)).toBe('None.');
  });

  it('lists each listed club as pending, with its details, or back in a league', () => {
    const lines = otherClubsSection({
      season: '2026-27',
      clubs: [{ ...club('Q2', 'Gloria Buzău', '2024-25'), leagues: [], stadiumIds: ['Q90'] }, club('Q1', 'Rapid', '2026-27')],
      otherClubs: [
        { qid: 'Q2', name: 'Gloria Buzău', association: 'ROU' },
        { qid: 'Q1', name: 'Rapid', association: 'ROU' },
        { qid: 'Q3', name: 'Brescia', association: 'ITA' },
      ],
      enrichment: noEnrichment,
    });
    expect(lines.slice(4)).toEqual([
      '- ITA Brescia (Q3): details pending (run npm run other-clubs)',
      '- ROU Gloria Buzău (Q2): venue, no logo, no blurb',
      '- ROU Rapid (Q1): now in an imported league this season; it can come off the list',
    ]);
  });
});
