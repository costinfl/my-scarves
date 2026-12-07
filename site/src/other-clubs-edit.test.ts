import { describe, expect, it } from 'vitest';
import { addToList, lookupClubs } from './other-clubs-edit.ts';

const assoc = [{ code: 'ENG', name: 'England', notes: null }];
const fleetwood = { qid: 'Q48941', name: 'Fleetwood Town F.C.', association: 'ENG' };

describe('addToList', () => {
  it('starts a file, keeps it sorted, and does not repeat a club', () => {
    const first = addToList('', fleetwood, assoc);
    expect(JSON.parse(first)).toEqual([fleetwood]);
    expect(first.endsWith('\n')).toBe(true);
    const two = JSON.parse(addToList(first, { qid: 'Q18274', name: 'F.C. United of Manchester', association: 'ENG' }, assoc));
    expect(two.map((c: { qid: string }) => c.qid)).toEqual(['Q18274', 'Q48941']);
    expect(JSON.parse(addToList(JSON.stringify(two), { ...fleetwood, note: 'League Two' }, assoc)).filter((c: { qid: string }) => c.qid === 'Q48941')).toEqual([{ ...fleetwood, note: 'League Two' }]);
  });
  it('refuses an unknown association or a bad QID', () => {
    expect(() => addToList('', { ...fleetwood, association: 'XXX' }, assoc)).toThrow(/unknown association/);
    expect(() => addToList('', { ...fleetwood, qid: 'nope' }, assoc)).toThrow(/QID/);
  });
});

/** A fake Wikidata: the search returns these ids, the query these rows. */
function fakeWikidata(ids: string[], rows: Record<string, { value: string }>[], status = 200): typeof fetch {
  return (async (url: string | URL | Request) => {
    const u = String(url);
    if (status !== 200) return new Response('busy', { status });
    if (u.startsWith('https://www.wikidata.org/w/api.php')) return Response.json({ search: ids.map((id) => ({ id })) });
    if (u.startsWith('https://query.wikidata.org/sparql')) return Response.json({ results: { bindings: rows } });
    throw new Error(`unexpected request ${u}`);
  }) as typeof fetch;
}
const row = (id: string, label: string, country = 'Q145') => ({
  item: { value: `http://www.wikidata.org/entity/${id}` },
  itemLabel: { value: label },
  country: { value: `http://www.wikidata.org/entity/${country}` },
  countryLabel: { value: 'United Kingdom' },
});

describe('lookupClubs', () => {
  it('finds the one club and asks nothing of Wikidata but two simple GETs', async () => {
    const pick = await lookupClubs('Fleetwood Town', 'Q145', fakeWikidata(['Q48941'], [row('Q48941', 'Fleetwood Town F.C.')]));
    expect(pick).toMatchObject({ status: 'found', candidate: { qid: 'Q48941', label: 'Fleetwood Town F.C.' } });
  });
  it('lists the clubs when it cannot tell, and says when there are none', async () => {
    const two = await lookupClubs('Brescia', 'Q38', fakeWikidata(['Q6651', 'Q3600568'], [row('Q6651', 'Brescia Calcio', 'Q38'), row('Q3600568', 'ACF Brescia Calcio Femminile', 'Q38')]));
    expect(two).toMatchObject({ status: 'ambiguous', candidates: [{ qid: 'Q6651' }, { qid: 'Q3600568' }] });
    expect(await lookupClubs('Nothing', undefined, fakeWikidata([], []))).toEqual({ status: 'none' });
    expect(await lookupClubs('A town', undefined, fakeWikidata(['Q1'], []))).toEqual({ status: 'none' });
  });
  it('fails loudly when Wikidata is busy, so nothing is guessed', async () => {
    await expect(lookupClubs('x', undefined, fakeWikidata([], [], 429))).rejects.toThrow(/429/);
  });
});
