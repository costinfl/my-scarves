// The pure part of "other clubs": the list, picking a club among search hits, and the SPARQL query and row mapping for
// describing candidates. No Node or browser APIs, so the add-club CLI and the site's phone form share it.
import type { Association } from './types.ts';

const QID = /^Q[0-9]+$/;
const isQid = (s: string) => QID.test(s);
const qidOf = (uri: string | undefined) => {
  const id = uri?.slice(uri.lastIndexOf('/') + 1);
  return id && isQid(id) ? id : undefined;
};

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

/** The SPARQL that keeps the given items that are association football clubs (by ancestor class LABEL, not a remembered QID). */
export const describeClubsQuery = (qids: string[]): string => `SELECT ?item ?itemLabel ?itemDescription ?country ?countryLabel ?inception ?dissolved ?enwiki WHERE {
  VALUES ?item { ${[...new Set(qids)].map((q) => `wd:${q}`).join(' ')} }
  FILTER EXISTS { ?item wdt:P31/wdt:P279* ?c . ?c rdfs:label ?cl . FILTER(STR(?cl) = "association football club") }
  OPTIONAL { ?item wdt:P17 ?country }
  OPTIONAL { ?item wdt:P571 ?inception }
  OPTIONAL { ?item wdt:P576 ?dissolved }
  OPTIONAL { ?enwiki schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`;

/** Flat {variable: value} rows of that query -> one candidate per club, in the order of `qids` (the search ranking). */
export function candidatesFromRows(rows: Record<string, string>[], qids: string[]): Candidate[] {
  const out = new Map<string, Candidate>();
  for (const r of rows) {
    const id = qidOf(r.item);
    if (!id) continue;
    const c = out.get(id) ?? { qid: id, label: r.itemLabel ?? id, countries: [], countryNames: [] };
    if (r.itemDescription) c.description = r.itemDescription;
    const country = qidOf(r.country);
    if (country && !c.countries.includes(country)) {
      c.countries.push(country);
      c.countryNames.push(r.countryLabel ?? country);
    }
    if (r.inception) c.inception = r.inception.slice(0, 4);
    if (r.dissolved) c.dissolved = r.dissolved.slice(0, 4);
    if (r.enwiki) c.enwiki = r.enwiki;
    out.set(id, c);
  }
  return qids.flatMap((q) => out.get(q) ?? []).filter((c, i, all) => all.findIndex((x) => x.qid === c.qid) === i);
}

/** A readable line per candidate, for me to choose from. */
export const describeCandidate = (c: Candidate): string =>
  `${c.qid}  ${c.label}${c.description ? ` (${c.description})` : ''}${c.countryNames.length ? `, ${c.countryNames.join('/')}` : ''}` +
  `${c.inception ? `, founded ${c.inception}` : ''}${c.dissolved ? `, dissolved ${c.dissolved}` : ''}${c.enwiki ? '' : ', no English Wikipedia article'}`;
