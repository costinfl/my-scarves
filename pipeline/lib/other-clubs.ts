// "Other clubs": clubs I want in the catalogue that are not in an imported tier 1/2 league (relegated, folded,
// merged, or in a league the import does not cover). My list is data/manual/other-clubs.json; the pipeline only
// reads it. Details of each listed club (website, logo, venue) are fetched into data/generated/ like for any club.
import { getJson } from './http.ts';
import { CLUBS_IN_LEAGUE, mergeClubs, mergeStadiums, parseLeagueRows } from './clubs.ts';
import { isQid, qid, sparql } from './wikidata.ts';
import type { Association, Club, SeedLeague, Stadium } from './types.ts';

/** One line of data/manual/other-clubs.json. The Wikidata QID is the key, as everywhere else. */
export interface OtherClub {
  qid: string;
  /** For me to read; the site shows the Wikidata label unless overrides.json says otherwise. */
  name: string;
  association: string;
  note?: string;
}

/** Sorted by association and name, so the file diffs cleanly. A QID listed twice keeps the last entry. */
export function addOtherClub(list: OtherClub[], entry: OtherClub): OtherClub[] {
  return [...list.filter((c) => c.qid !== entry.qid), entry].sort((a, b) => a.association.localeCompare(b.association) || a.name.localeCompare(b.name));
}

/** Problems with the list, as readable lines (bad QID, unknown association, a club listed twice). */
export function checkOtherClubs(list: OtherClub[], associations: Association[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const c of list) {
    if (!isQid(c.qid)) problems.push(`${c.name}: "${c.qid}" is not a Wikidata QID`);
    if (!associations.some((a) => a.code === c.association)) problems.push(`${c.name}: unknown association ${c.association}`);
    if (seen.has(c.qid)) problems.push(`${c.name}: ${c.qid} is listed twice`);
    seen.add(c.qid);
  }
  return problems;
}

export interface Candidate {
  qid: string;
  label: string;
  description?: string;
  /** Wikidata QIDs of the countries (P17), when it has any. */
  countries: string[];
  countryNames: string[];
  inception?: string;
  dissolved?: string;
  enwiki?: string;
}

export type Pick = { status: 'found'; candidate: Candidate } | { status: 'ambiguous'; candidates: Candidate[] } | { status: 'none' };

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * Picks the club a name means, or says it cannot. Never guesses: it narrows by the association's country and by an
 * exact label match, and when more than one club is left it returns them all for me to choose by QID.
 */
export function pickCandidate(candidates: Candidate[], name: string, country?: string): Pick {
  let pool = candidates;
  if (pool.length === 0) return { status: 'none' };
  if (country) {
    const inCountry = pool.filter((c) => c.countries.includes(country));
    if (inCountry.length > 0) pool = inCountry;
  }
  if (pool.length > 1) {
    const exact = pool.filter((c) => norm(c.label) === norm(name));
    if (exact.length > 0) pool = exact;
  }
  return pool.length === 1 ? { status: 'found', candidate: pool[0]! } : { status: 'ambiguous', candidates: pool };
}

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
  const rows = await sparql(
    `SELECT ?item ?itemLabel ?itemDescription ?country ?countryLabel ?inception ?dissolved ?enwiki WHERE {
  VALUES ?item { ${[...new Set(qids)].map((q) => `wd:${q}`).join(' ')} }
  FILTER EXISTS { ?item wdt:P31/wdt:P279* ?c . ?c rdfs:label ?cl . FILTER(STR(?cl) = "association football club") }
  OPTIONAL { ?item wdt:P17 ?country }
  OPTIONAL { ?item wdt:P571 ?inception }
  OPTIONAL { ?item wdt:P576 ?dissolved }
  OPTIONAL { ?enwiki schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`,
    opts,
  );
  const out = new Map<string, Candidate>();
  for (const r of rows) {
    const id = qid(r.item);
    if (!id) continue;
    const c = out.get(id) ?? { qid: id, label: r.itemLabel ?? id, countries: [], countryNames: [] };
    if (r.itemDescription) c.description = r.itemDescription;
    const country = qid(r.country);
    if (country && !c.countries.includes(country)) {
      c.countries.push(country);
      c.countryNames.push(r.countryLabel ?? country);
    }
    if (r.inception) c.inception = r.inception.slice(0, 4);
    if (r.dissolved) c.dissolved = r.dissolved.slice(0, 4);
    if (r.enwiki) c.enwiki = r.enwiki;
    out.set(id, c);
  }
  // Keep the order of the input (the search ranking).
  return qids.flatMap((q) => out.get(q) ?? []).filter((c, i, all) => all.findIndex((x) => x.qid === c.qid) === i);
}

/** A readable line per candidate, for me to choose from. */
export const describeCandidate = (c: Candidate): string =>
  `${c.qid}  ${c.label}${c.description ? ` (${c.description})` : ''}${c.countryNames.length ? `, ${c.countryNames.join('/')}` : ''}` +
  `${c.inception ? `, founded ${c.inception}` : ''}${c.dissolved ? `, dissolved ${c.dissolved}` : ''}${c.enwiki ? '' : ', no English Wikipedia article'}`;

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
