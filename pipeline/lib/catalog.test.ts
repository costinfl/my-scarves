import { describe, expect, it } from 'vitest';
import { buildCatalog, type CatalogInput, noEnrichment } from './catalog.ts';

const input: CatalogInput = {
  associations: [
    { code: 'ROU', name: 'Romania', notes: null },
    { code: 'ALB', name: 'Albania', notes: null },
  ],
  leagues: [
    { qid: 'Q1', association: 'ROU', tier: 1, label: 'Liga I', participants: 16 },
    { qid: 'Q2', association: 'ROU', tier: 2, label: 'Liga II' },
  ],
  clubs: [
    {
      qid: 'Q10',
      name: 'Rapid',
      association: 'ROU',
      leagues: [
        { league: 'Q1', tier: 1, season: '2026-27' },
        { league: 'Q2', tier: 2, season: '2025-26' },
      ],
      officialWebsite: 'https://rapid.ro',
      stadiumIds: ['Q90'],
    },
    { qid: 'Q11', name: 'Old Club', association: 'ROU', leagues: [{ league: 'Q2', tier: 2, season: '2025-26' }], stadiumIds: [] },
  ],
  stadiums: [{ qid: 'Q90', name: 'Giulești', lat: 44.45, lon: 26.07 }],
  overrides: { Q10: { name: 'FC Rapid 1923', officialWebsite: '' } },
  scarves: [
    { id: 's1', clubQid: 'Q10', status: 'owned' },
    { id: 's2', clubQid: 'Q99', status: 'wishlist' },
  ],
};

describe('buildCatalog', () => {
  const catalog = buildCatalog(input);

  it('uses the latest season and drops clubs without a membership in it', () => {
    expect(catalog.season).toBe('2026-27');
    expect(catalog.clubs.map((c) => c.qid)).toEqual(['Q10']);
  });

  it('applies overrides after generated data, ignoring empty override values', () => {
    expect(catalog.clubs[0]).toMatchObject({ name: 'FC Rapid 1923', officialWebsite: 'https://rapid.ro' });
  });

  it('attaches the primary stadium and the collection last', () => {
    expect(catalog.clubs[0]!.stadium).toEqual({ qid: 'Q90', name: 'Giulești', lat: 44.45, lon: 26.07 });
    expect(catalog.clubs[0]!.scarves).toEqual([{ id: 's1', clubQid: 'Q10', status: 'owned' }]);
  });

  it('keeps a non-current club when I have a scarf of it, flagged and with its latest league', () => {
    const withOld = buildCatalog({ ...input, scarves: [...input.scarves, { id: 's3', clubQid: 'Q11', status: 'owned' }] });
    expect(withOld.clubs.find((c) => c.qid === 'Q11')).toMatchObject({ current: false, league: 'Q2', tier: 2 });
    expect(withOld.clubs.find((c) => c.qid === 'Q10')).toMatchObject({ current: true, league: 'Q1' });
  });

  it('keeps pack clubs that left tier 1/2, and drops unknown or repeated QIDs from packs', () => {
    const withPack = buildCatalog({ ...input, packs: [{ id: 'lions', name: 'Lion teams', clubs: ['Q11', 'Q10', 'Q11', 'Q404'] }] });
    expect(withPack.clubs.find((c) => c.qid === 'Q11')).toMatchObject({ current: false, league: 'Q2' });
    expect(withPack.packs).toEqual([{ id: 'lions', name: 'Lion teams', clubs: ['Q11', 'Q10'] }]);
    expect(catalog.packs).toEqual([]);
  });

  it('merges enrichment, then overrides by club or stadium QID', () => {
    const enriched = buildCatalog({
      ...input,
      enrichment: {
        logos: {},
        uefa: { Q10: { id: '59039' } },
        colors: { Q10: { primary: '#800032', source: 'wikidata' } },
        palettes: { Q10: ['#FDFDFD', '#A4333A'] },
        kits: { Q10: { body: '#FFFFFF', source: 'https://en.wikipedia.org/wiki/Rapid' } },
        grounds: {},
        blurbs: { Q10: { text: 'Draft.', source: 'https://en.wikipedia.org/wiki/Rapid', status: 'draft' } },
        addresses: { Q90: { text: 'Strada Giulești 18, București' } },
        fanshops: { Q10: { status: 'none', checkedAt: '2026-10-10' } },
        homes: {},
      },
      overrides: {
        Q10: { blurb: { text: 'Reviewed.', source: 'https://en.wikipedia.org/wiki/Rapid', status: 'reviewed' } },
        Q90: { address: { text: 'Calea Giulești 18' } },
      },
    });
    const rapid = enriched.clubs.find((c) => c.qid === 'Q10')!;
    expect(rapid.colors?.primary).toBe('#800032');
    expect(rapid.blurb).toMatchObject({ text: 'Reviewed.', status: 'reviewed' });
    expect(rapid.stadium?.address?.text).toBe('Calea Giulești 18');
    expect(rapid.fanshop?.status).toBe('none');
    expect(rapid.uefaId).toBe('59039');
    expect(rapid.palette).toEqual(['#FDFDFD', '#A4333A']);
    expect(rapid.venues).toEqual([rapid.stadium]);
  });

  it('uses the Wikipedia home kit only when Wikidata has no official colours', () => {
    const kit = { body: '#800032', shorts: '#800032', socks: '#FFFFFF', source: 'https://en.wikipedia.org/wiki/Rapid' };
    const withKit = buildCatalog({ ...input, enrichment: { ...noEnrichment, kits: { Q10: kit } } });
    expect(withKit.clubs.find((c) => c.qid === 'Q10')!.colors).toEqual({
      primary: '#800032',
      secondary: '#FFFFFF',
      source: 'kit',
      sourceUrl: 'https://en.wikipedia.org/wiki/Rapid',
    });
  });

  it('fills a missing Wikidata venue from the infobox ground, but never replaces one', () => {
    const ground = { qid: 'Q500', name: 'Arena', capacity: 5000, source: 'https://en.wikipedia.org/wiki/Club' };
    const withGround = buildCatalog({
      ...input,
      clubs: input.clubs.map((c) => (c.qid === 'Q11' ? { ...c, stadiumIds: [] } : c)),
      scarves: [...input.scarves, { id: 's3', clubQid: 'Q11', status: 'owned' }],
      enrichment: { ...noEnrichment, grounds: { Q11: ground, Q10: { ...ground, qid: 'Q501' } } },
    });
    const q11 = withGround.clubs.find((c) => c.qid === 'Q11')!;
    expect(q11.stadium).toEqual(ground); // source stays on it, for the credit line
    expect(q11.venues).toEqual([ground]);
    expect(withGround.clubs.find((c) => c.qid === 'Q10')!.stadium?.qid).toBe('Q90'); // Wikidata wins
    // a manual override on the ground still applies
    const edited = buildCatalog({ ...input, clubs: input.clubs.map((c) => (c.qid === 'Q11' ? { ...c, stadiumIds: [] } : c)), scarves: [{ id: 's3', clubQid: 'Q11', status: 'owned' }], enrichment: { ...noEnrichment, grounds: { Q11: ground } }, overrides: { Q500: { capacity: 6000 } } });
    expect(edited.clubs.find((c) => c.qid === 'Q11')!.stadium?.capacity).toBe(6000);
  });

  it('marks clubs playing abroad and lists their home association even without own leagues', () => {
    const withHome = buildCatalog({
      ...input,
      associations: [...input.associations, { code: 'LIE', name: 'Liechtenstein', notes: null }],
      enrichment: { ...noEnrichment, homes: { Q10: 'LIE', Q11: ['ALB', 'LIE'] } },
    });
    expect(withHome.clubs.find((c) => c.qid === 'Q10')!.home).toBe('LIE');
    expect(withHome.associations.map((a) => a.code)).toEqual(['ROU', 'LIE']);
  });

  it('keeps only associations that have clubs, and league labels as names', () => {
    expect(catalog.associations.map((a) => a.code)).toEqual(['ROU']);
    expect(catalog.leagues).toEqual([
      { qid: 'Q1', association: 'ROU', tier: 1, name: 'Liga I' },
      { qid: 'Q2', association: 'ROU', tier: 2, name: 'Liga II' },
    ]);
  });

  it('passes on a logo address only when it is https', () => {
    const logo = (logoUrl: string) => buildCatalog({ ...input, overrides: { Q10: { logoUrl } } }).clubs[0]!;
    expect(logo('https://club.example/logo.png').logoUrl).toBe('https://club.example/logo.png');
    expect(logo('http://club.example/logo.png').logoUrl).toBeUndefined();
    expect(logo('javascript:alert(1)').logoUrl).toBeUndefined();
  });

  describe('other clubs', () => {
    const mine = { qid: 'Q500', name: 'Fleetwood Town', association: 'ALB' };
    const withOther = (otherClubs: CatalogInput['otherClubs'], extra: Partial<CatalogInput> = {}) => buildCatalog({ ...input, otherClubs, ...extra });

    it('shows a listed club without details as pending, under the association I chose, and keeps its scarves', () => {
      const c = withOther([mine], { scarves: [...input.scarves, { id: 's5', clubQid: 'Q500', status: 'owned' }] });
      expect(c.clubs.find((x) => x.qid === 'Q500')).toMatchObject({
        name: 'Fleetwood Town',
        association: 'ALB',
        league: 'other:ALB',
        current: false,
        other: true,
        pending: true,
        venues: [],
        scarves: [{ id: 's5' }],
      });
      expect(c.associations.map((a) => a.code)).toContain('ALB');
    });

    it('is not pending once its details are in the clubs, and then uses them', () => {
      const c = withOther([mine], { clubs: [...input.clubs, { qid: 'Q500', name: 'Fleetwood Town F.C.', association: 'ENG', leagues: [], stadiumIds: ['Q91'] }], stadiums: [...input.stadiums, { qid: 'Q91', name: 'Highbury', capacity: 5327 }] });
      const club = c.clubs.find((x) => x.qid === 'Q500')!;
      expect(club).toMatchObject({ name: 'Fleetwood Town F.C.', association: 'ALB', other: true, stadium: { name: 'Highbury' } });
      expect(club.pending).toBeUndefined();
    });

    it('moves a relegated club I kept to the other clubs once I list it, and leaves it in its league otherwise', () => {
      const scarves = [...input.scarves, { id: 's3', clubQid: 'Q11', status: 'owned' as const }];
      expect(withOther([], { scarves }).clubs.find((x) => x.qid === 'Q11')).toMatchObject({ league: 'Q2', tier: 2, current: false });
      expect(withOther([{ qid: 'Q11', name: 'Old Club', association: 'ROU' }], { scarves }).clubs.find((x) => x.qid === 'Q11')).toMatchObject({ league: 'other:ROU', current: false, other: true });
    });

    it('lets an imported league of this season win over my list', () => {
      expect(withOther([{ qid: 'Q10', name: 'Rapid', association: 'ROU' }]).clubs.find((x) => x.qid === 'Q10')).toMatchObject({ league: 'Q1', tier: 1, current: true });
      expect(withOther([{ qid: 'Q10', name: 'Rapid', association: 'ROU' }]).clubs.find((x) => x.qid === 'Q10')!.other).toBeUndefined();
    });
  });
});
