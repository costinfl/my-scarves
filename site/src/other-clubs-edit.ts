// Adding a club to my "other clubs" list from the browser (#/add-club/ENG): the name is looked up on Wikidata
// (its API and SPARQL endpoint allow browser requests), I confirm the club, and data/manual/other-clubs.json is
// committed. A workflow then fetches the club's details and opens a data PR; until then the site shows it as pending.
import type { Association } from '../../pipeline/lib/types.ts';
import { addOtherClub, candidatesFromRows, checkOtherClubs, describeCandidate, describeClubsQuery, pickCandidate, type Candidate, type OtherClub, type Pick } from '../../pipeline/lib/other-clubs-core.ts';
import { html, type Html } from './html.ts';

export const OTHER_CLUBS_PATH = 'data/manual/other-clubs.json';

const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';

/**
 * Football clubs on Wikidata matching a name, narrowed by the association's country and an exact label like the CLI does.
 * Only simple GET requests, so the browser sends no preflight. `fetchFn` is replaceable for tests.
 */
export async function lookupClubs(name: string, country?: string, fetchFn: typeof fetch = fetch): Promise<Pick> {
  const search = await fetchFn(`${WIKIDATA_API}?${new URLSearchParams({ action: 'wbsearchentities', search: name, language: 'en', uselang: 'en', type: 'item', limit: '15', format: 'json', origin: '*' })}`);
  if (!search.ok) throw new Error(`Wikidata search answered ${search.status}`);
  const ids = ((await search.json()) as { search?: { id: string }[] }).search?.map((h) => h.id) ?? [];
  if (ids.length === 0) return { status: 'none' };
  const res = await fetchFn(`${WIKIDATA_SPARQL}?${new URLSearchParams({ format: 'json', query: describeClubsQuery(ids) })}`, { headers: { Accept: 'application/sparql-results+json' } });
  if (!res.ok) throw new Error(`Wikidata query answered ${res.status}`);
  const bindings = ((await res.json()) as { results: { bindings: Record<string, { value: string }>[] } }).results.bindings;
  const rows = bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
  return pickCandidate(candidatesFromRows(rows, ids), name, country);
}

const parse = (text: string): OtherClub[] => (text.trim() ? (JSON.parse(text) as OtherClub[]) : []);

/** Text in, text out like packs-edit: the list with the club added (or updated), sorted; throws on a bad entry. */
export function addToList(text: string, entry: OtherClub, associations: Association[]): string {
  const list = addOtherClub(parse(text), entry);
  const problems = checkOtherClubs(list, associations);
  if (problems.length > 0) throw new Error(problems.join('; '));
  return JSON.stringify(list, null, 2) + '\n';
}

export function addClubView(association: Association): Html {
  return html`
    <form id="club-lookup-form" class="editor" data-code="${association.code}" data-country="${association.country ?? ''}">
      <p class="muted">A club outside the imported tier 1/2 leagues: relegated, folded, or in a league the site does not cover.
        It is looked up on Wikidata, so I never have to guess; its details arrive with the next data update.</p>
      <label class="row">Club name <input type="text" name="name" required placeholder="Fleetwood Town" autocomplete="off"></label>
      <label class="row">Note <input type="text" name="note" placeholder="optional, for me"></label>
      <p><button type="submit" class="primary">Find on Wikidata</button> <span id="editor-status" role="status"></span></p>
    </form>
    <div id="club-candidates" aria-live="polite"></div>
  `;
}

/** The result of a lookup: one club to confirm, several to choose from, or nothing. */
export function candidatesView(pick: Pick, name: string): Html {
  const choice = (c: Candidate) => html`<li><button type="button" class="primary" data-add-club="${c.qid}" data-label="${c.label}">Add</button> ${describeCandidate(c)}</li>`;
  if (pick.status === 'none') return html`<p class="notice">No association football club on Wikidata matches "${name}". Try the full name, or the name Wikipedia uses.</p>`;
  if (pick.status === 'found') return html`<p>This one?</p><ul class="candidates">${choice(pick.candidate)}</ul>`;
  return html`<p>More than one club fits "${name}". Pick the right one:</p><ul class="candidates">${pick.candidates.map(choice)}</ul>`;
}
