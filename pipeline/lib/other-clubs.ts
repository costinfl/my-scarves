// "Other clubs": clubs I want in the catalogue that are not in an imported tier 1/2 league (relegated, folded,
// merged, or in a league the import does not cover). My list is data/manual/other-clubs.json; the pipeline only
// reads it. Details of each listed club (website, logo, venue) are fetched into data/generated/ like for any club.
import { getJson } from './http.ts';
import { candidatesFromRows, describeClubsQuery, type Candidate, type OtherClub } from './other-clubs-core.ts';
import { CLUBS_IN_LEAGUE, mergeClubs, mergeStadiums, parseLeagueRows } from './clubs.ts';
import { sparql } from './wikidata.ts';
import type { Club, SeedLeague, Stadium } from './types.ts';

export * from './other-clubs-core.ts';

interface SearchResponse {
  search?: { id: string; label?: string; description?: string }[];
}

/** Football clubs among Wikidata's search hits for a name. "Football club" is checked by an ancestor class LABEL, not a remembered QID. */
export async function searchClubs(name: string, opts: { refresh?: boolean } = {}): Promise<Candidate[]> {
  const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: 'wbsearchentities', search: name, language: 'en', uselang: 'en', type: 'item', limit: '15', format: 'json' })}`;
  const hits = (await getJson<SearchResponse>(url, { cache: true, maxAgeDays: 7, refresh: opts.refresh, minIntervalMs: 500 }))?.search ?? [];
  return describeClubs(hits.map((h) => h.id), opts);
}

/** The given items that are association football clubs (by class label), with what I need to tell them apart. */
export async function describeClubs(qids: string[], opts: { refresh?: boolean } = {}): Promise<Candidate[]> {
  if (qids.length === 0) return [];
  return candidatesFromRows(await sparql(describeClubsQuery(qids), opts), qids);
}

/**
 * Details of the listed clubs like the import gets them (website, logo, venues), but dissolved clubs are kept and
 * no league membership is added: an "other club" is in no imported league. Merged into the existing generated data.
 */
export async function fetchOtherClubs(
  list: OtherClub[],
  existing: { clubs: Club[]; stadiums: Stadium[] },
  season: string,
  opts: { refresh?: boolean } = {},
): Promise<{ clubs: Club[]; stadiums: Stadium[]; missing: OtherClub[] }> {
  if (list.length === 0) return { ...existing, missing: [] };
  const rows = await sparql(CLUBS_IN_LEAGUE('', list.map((c) => c.qid), { keepDissolved: true }), opts);
  // parseLeagueRows wants a league; it is only used to fill the membership, which is dropped below.
  const placeholder: SeedLeague = { association: list[0]!.association, tier: 2, name: '', qid: 'Q0' };
  const parsed = parseLeagueRows(rows, placeholder, season);
  const listed = new Map(list.map((c) => [c.qid, c]));
  const incoming = parsed.clubs.map((c) => ({ ...c, association: listed.get(c.qid)?.association ?? c.association, leagues: [] }));
  const found = new Set(incoming.map((c) => c.qid));
  return {
    clubs: mergeClubs(existing.clubs, incoming, [], season),
    stadiums: mergeStadiums(existing.stadiums, parsed.stadiums),
    missing: list.filter((c) => !found.has(c.qid)),
  };
}
