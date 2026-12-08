import type { Scarf } from '../../pipeline/lib/types.ts';
import type { CatalogClub, Filter, Store } from './data.ts';
import { applyFilter, associationClubs, currentClubs, FILTERS, owned, packClubs, wallItems, wished, type Pack, type WallFilter } from './data.ts';
import { FAMILIES, familiesOf } from './colours.ts';
import { addClubView } from './other-clubs-edit.ts';
import { newPackForm, packMembershipForm } from './packs-edit.ts';
import { formatDate, scarfCaption, scarfFacts } from './scarf-facts.ts';
import { html, type Html } from './html.ts';
import { href } from './router.ts';
import { uefaBadgeUrl, uefaTeamUrl } from '../../pipeline/lib/uefa-id.ts';

const photoUrl = (path: string) => `${import.meta.env.BASE_URL}photos/${path}`;
const logoUrl = (file: string) => `${import.meta.env.BASE_URL}logos/${file}`;
const uefaBadge = (id: string) => uefaBadgeUrl(id);
const uefaTeam = (id: string) => uefaTeamUrl(id);

/** Which logo a club page shows: my choice, else the UEFA badge, else the Commons file. */
export function logoChoice(c: CatalogClub): 'uefa' | 'commons' | 'url' | 'none' {
  if (c.logoSource === 'none') return 'none';
  if (c.logoSource === 'commons' && c.logo) return 'commons';
  if (c.logoSource === 'uefa' && c.uefaId) return 'uefa';
  // An address I gave by hand beats the automatic choice.
  if (c.logoUrl) return 'url';
  if (c.uefaId) return 'uefa';
  return c.logo ? 'commons' : 'none';
}

/** Shop links worth showing: found by the pipeline (unchecked by me) or confirmed/entered by me. */
const shownShop = (c: CatalogClub) =>
  c.fanshop?.url && (c.fanshop.status === 'candidate' || c.fanshop.status === 'confirmed' || c.fanshop.status === 'manual') ? c.fanshop : undefined;

function logoImg(c: CatalogClub): Html {
  const choice = logoChoice(c);
  if (choice === 'uefa') {
    // Embedded from UEFA, never copied into the repo. If UEFA moves it, fall back to the Commons file or hide.
    return html`<img class="logo" src="${uefaBadge(c.uefaId!)}" alt="${c.name} badge" referrerpolicy="no-referrer"
      ${c.logo ? html`data-fallback="${logoUrl(c.logo.file)}"` : ''}>`;
  }
  if (choice === 'commons') return html`<img class="logo" src="${logoUrl(c.logo!.file)}" alt="${c.name} logo">`;
  // Embedded from the address I gave (a club site), never copied into the repo; hidden if it stops loading.
  if (choice === 'url') return html`<img class="logo" src="${c.logoUrl!}" alt="${c.name} logo" referrerpolicy="no-referrer">`;
  return html``;
}

function logoCredit(c: CatalogClub): Html {
  const choice = logoChoice(c);
  if (choice === 'uefa') {
    return html`<p class="muted credit">Badge: <a href="${uefaTeam(c.uefaId!)}" rel="noopener" target="_blank">UEFA</a>, shown from uefa.com; © the club.</p>`;
  }
  if (choice === 'commons' && c.logo) {
    return html`<p class="muted credit">Logo: <a href="${c.logo.sourceUrl}" rel="noopener" target="_blank">${c.logo.commonsFile}</a>
      ${c.logo.author && `by ${c.logo.author}, `}${c.logo.license}, via Wikimedia Commons</p>`;
  }
  if (choice === 'url') {
    return html`<p class="muted credit">Logo: <a href="${c.logoUrl!}" rel="noopener" target="_blank">${new URL(c.logoUrl!).host}</a>, shown from there; © the club.</p>`;
  }
  return html``;
}

/** Tooltip for the colours, saying where they come from. */
function colorsTitle(c: CatalogClub): string {
  if (c.colors?.names?.length) return `Colours: ${c.colors.names.join(', ')}`;
  if (c.colors?.source === 'kit') return 'Home kit colours (Wikipedia)';
  return 'Club colours';
}

/** Two-colour swatch in the club colours; nothing when the colours are unknown. */
function swatch(c: CatalogClub): Html {
  if (!c.colors) return html``;
  const second = c.colors.secondary ?? c.colors.primary;
  return html`<span class="swatch" style="--c1:${c.colors.primary};--c2:${second}" title="${colorsTitle(c)}"></span>`;
}

/**
 * The club colours drawn as a bar scarf, fringes included. One known colour gives bars in two shades of it
 * (the CSS darkens --c1 when --c2 is missing); unknown colours give a neutral grey scarf.
 */
function scarfBand(c: CatalogClub, cls = ''): Html {
  const style = c.colors ? `--c1:${c.colors.primary}${c.colors.secondary ? `;--c2:${c.colors.secondary}` : ''}` : '';
  return html`<span class="scarf-band ${cls}" style="${style}" title="${colorsTitle(c)}" aria-hidden="true"></span>`;
}

const thumbUrl = (path: string) => photoUrl(path.replace(/\.jpg$/, '.thumb.jpg'));

const progress = (clubs: CatalogClub[]) => html`<span class="progress">${clubs.filter(owned).length} of ${clubs.length}</span>`;

function badge(c: CatalogClub): Html {
  if (owned(c)) return html`<span class="badge owned">owned</span>`;
  if (wished(c)) return html`<span class="badge wish">wishlist</span>`;
  return html``;
}

function filterBar(filter: Filter): Html {
  return html`<div class="filters" role="group" aria-label="Filter clubs">
    ${FILTERS.map((f) => html`<button type="button" data-filter="${f}" aria-pressed="${f === filter ? 'true' : 'false'}">${f}</button>`)}
  </div>`;
}

function clubList(clubs: CatalogClub[], store: Store, filter: Filter = 'all', showLeague = false): Html {
  const shown = applyFilter(clubs, filter);
  if (shown.length === 0) return html`<p class="muted">${clubs.length === 0 ? 'No clubs.' : `No ${filter} clubs here.`}</p>`;
  return html`<ul class="clubs">
    ${shown.map((c) => {
      const thumb = c.scarves.find((s) => s.status === 'owned' && s.photos?.length)?.photos?.[0];
      return html`<li>
        ${thumb && html`<img class="mini" src="${thumbUrl(thumb)}" alt="" loading="lazy">`}
        ${swatch(c)}<a href="${href.club(c.qid)}">${c.name}</a> ${badge(c)}
        <span class="muted">${showLeague ? `${store.league.get(c.league)?.name ?? ''} · ` : ''}${c.pending ? 'details pending' : (c.stadium?.name ?? 'stadium unknown')}</span>
      </li>`;
    })}
  </ul>`;
}

function crumbs(...items: [string, string?][]): Html {
  return html`<nav class="crumbs">
    <a href="${href.home()}">All countries</a>
    ${items.map(([label, link]) => (link ? html` › <a href="${link}">${label}</a>` : html` › <span>${label}</span>`))}
  </nav>`;
}

export function homeView(store: Store): Html {
  const { catalog } = store;
  const clubs = currentClubs(store);
  const pending = 55 - catalog.associations.length;
  return html`
    <h1>My scarves <small class="muted">${progress(clubs)} clubs</small></h1>
    <p class="muted">Tier 1 and 2 clubs, season ${catalog.season}. <a href="${href.stats()}">Stats</a> · <a href="${href.progressMap()}">Progress map</a></p>
    <ul class="cards">
      ${catalog.associations.map((a) => {
        const mine = associationClubs(store, a.code);
        return html`<li><a class="card" href="${href.association(a.code)}">
          <strong>${a.name}</strong><span class="muted">${a.code}</span>${progress(mine)}
        </a></li>`;
      })}
    </ul>
    ${pending > 0 && html`<p class="muted">${pending} more associations to import.</p>`}
  `;
}

export function associationView(store: Store, code: string, filter: Filter, canEdit = false): Html {
  const a = store.association.get(code);
  if (!a) return notFoundView();
  const leagues = store.catalog.leagues.filter((l) => l.association === code).sort((x, y) => x.tier - y.tier);
  const former = store.catalog.clubs.filter((c) => c.association === code && !c.current);
  const abroad = store.catalog.clubs.filter((c) => c.home === code && c.current);
  return html`
    ${crumbs([a.name])}
    <h1>${a.name}</h1>
    ${a.notes && html`<p class="muted">${a.notes}</p>`}
    ${filterBar(filter)}
    ${leagues.map((l) => {
      const clubs = store.clubsByLeague.get(l.qid) ?? [];
      return html`<section>
        <h2><a href="${href.league(l.qid)}">${l.name}</a> <small class="muted">tier ${l.tier} · ${progress(clubs)}</small></h2>
        ${clubList(clubs, store, filter)}
      </section>`;
    })}
    ${abroad.length > 0 &&
    html`<section>
      <h2>${a.name} clubs in other leagues</h2>
      ${clubList(abroad, store, filter, true)}
    </section>`}
    ${leagues.length === 0 && abroad.length === 0 && html`<p class="muted">No tier 1 or 2 league.</p>`}
    ${(former.length > 0 || canEdit) &&
    html`<section>
      <h2>Other clubs <small class="muted">not in tier 1 or 2 this season</small></h2>
      ${clubList(former, store, filter)}
      ${canEdit && html`<p><a href="${href.addClub(a.code)}">Add a club to ${a.name}'s other clubs</a></p>`}
    </section>`}
  `;
}

export function leagueView(store: Store, qid: string, filter: Filter): Html {
  const l = store.league.get(qid);
  const a = l && store.association.get(l.association);
  if (!l || !a) return notFoundView();
  const clubs = store.clubsByLeague.get(qid) ?? [];
  return html`
    ${crumbs([a.name, href.association(a.code)], [l.name])}
    <h1>${l.name} <small class="muted">${progress(clubs)}</small></h1>
    ${filterBar(filter)}
    ${clubList(clubs, store, filter)}
  `;
}

function scarfDetails(s: Scarf, canEdit: boolean): Html {
  return html`<li class="scarf">
    <p><span class="badge ${s.status === 'owned' ? 'owned' : 'wish'}">${s.status}</span> ${scarfFacts(s).join(' · ')}
      ${canEdit && html`<a class="edit-link" href="${href.editScarf(s.id)}">Edit</a>`}</p>
    ${s.notes && html`<p>${s.notes}</p>`}
    ${s.photos?.length &&
    html`<div class="photos">
      ${s.photos.map((p) => html`<a href="${photoUrl(p)}" target="_blank"><img src="${thumbUrl(p)}" alt="Scarf photo" loading="lazy"></a>`)}
    </div>`}
  </li>`;
}

export function clubView(store: Store, qid: string, canEdit = false): Html {
  const c = store.club.get(qid);
  const l = c && store.league.get(c.league);
  const a = c && store.association.get(c.association);
  // An other club is in no imported league, so it has no league page; it hangs under its country.
  if (!c || !a || (!l && !c.other)) return notFoundView();
  const s = c.stadium;
  const hasCoords = s?.lat !== undefined && s.lon !== undefined;
  return html`
    ${crumbs([a.name, href.association(a.code)], ...(l ? [[l.name, href.league(l.qid)] as [string, string]] : []), [c.name])}
    ${c.colors && scarfBand(c, 'club-band')}
    <header class="club-head">
      ${logoImg(c)}
      <div>
        <h1>${c.name} ${badge(c)}</h1>
        <p class="muted">${l?.name ?? 'Other clubs'} · ${a.name}${c.home && ` · from ${store.association.get(c.home)?.name ?? c.home}`}${!c.current && !c.other && ' · not in tier 1 or 2 this season'}
          ${canEdit && html` · <a href="${href.edit(c.qid)}">Edit</a> · <a href="${href.addScarf(c.qid)}">Add a scarf</a>`}</p>
        ${packChips(store.packsOf.get(c.qid) ?? [])}
      </div>
    </header>
    ${canEdit && packMembershipForm(c, store.catalog.packs)}
    ${c.pending && html`<p class="pending">Details pending: the logo, colours, stadium and text arrive with the next data update. Your scarves are already here.</p>`}
    ${c.blurb &&
    html`<p class="blurb">${c.blurb.text}
      <small class="muted">From <a href="${c.blurb.source}" rel="noopener" target="_blank">Wikipedia</a>, CC BY-SA 4.0${c.blurb.status === 'draft' && ' · draft'}</small></p>`}

    <section>
      <h2>My scarves</h2>
      ${c.scarves.length === 0
        ? html`<p class="muted">No scarf yet.${canEdit && html` <a href="${href.addScarf(c.qid)}">Add one</a>.`}</p>`
        : html`<ul class="scarves">${c.scarves.map((s) => scarfDetails(s, canEdit))}</ul>`}
    </section>

    <section>
      <h2>Stadium</h2>
      ${s
        ? html`<p><strong>${s.name}</strong>${s.capacity !== undefined && html` · ${s.capacity.toLocaleString('en')} seats`}</p>
            ${s.source && html`<p class="muted">Not on Wikidata for this club: ground taken from its <a href="${s.source}" rel="noopener" target="_blank">Wikipedia</a> article.</p>`}
            ${s.address && html`<p>${s.address.text}${s.address.osmUrl && html` · <a href="${s.address.osmUrl}" rel="noopener" target="_blank">OpenStreetMap</a>`}</p>`}
            ${hasCoords
              ? html`<div id="club-map" class="map small"></div>
                  <p class="muted">${s.lat!.toFixed(4)}, ${s.lon!.toFixed(4)}</p>`
              : html`<p class="muted">No coordinates on Wikidata yet.</p>`}`
        : html`<p class="muted">${c.pending ? 'Not fetched yet.' : 'No home stadium on Wikidata or in the Wikipedia infobox yet.'}</p>`}
    </section>

    <section>
      <h2>Links</h2>
      <ul>
        ${shownShop(c) &&
        html`<li><a href="${shownShop(c)!.url}" rel="noopener" target="_blank">${shownShop(c)!.status === 'candidate' ? 'Fan shop' : 'Official fan shop'}</a>
          ${shownShop(c)!.status === 'candidate' && html`<small class="muted">found automatically, not yet checked</small>`}</li>`}
        ${c.officialWebsite && html`<li><a href="${c.officialWebsite}" rel="noopener" target="_blank">Official website</a></li>`}
        <li><a href="https://www.wikidata.org/wiki/${c.qid}" rel="noopener" target="_blank">Wikidata ${c.qid}</a></li>
      </ul>
      ${logoCredit(c)}
      ${c.colors?.source === 'kit' &&
      c.colors.sourceUrl &&
      html`<p class="muted credit">Colours: home kit in the <a href="${c.colors.sourceUrl}" rel="noopener" target="_blank">Wikipedia</a> infobox.</p>`}
    </section>
  `;
}

export function statsView(store: Store): Html {
  const clubs = currentClubs(store);
  const all = store.catalog.clubs;
  const scarves = all.flatMap((c) => c.scarves.map((s) => ({ ...s, club: c })));
  const ownedScarves = scarves.filter((s) => s.status === 'owned');
  const pct = (n: number, d: number) => (d === 0 ? '0%' : `${Math.round((100 * n) / d)}%`);

  const spent = new Map<string, number>();
  for (const s of ownedScarves) if (s.price) spent.set(s.price.currency, (spent.get(s.price.currency) ?? 0) + s.price.amount);

  const recent = ownedScarves
    .filter((s) => s.acquired?.date)
    .sort((x, y) => y.acquired!.date!.localeCompare(x.acquired!.date!))
    .slice(0, 10);

  return html`
    ${crumbs(['Stats'])}
    <h1>Stats</h1>
    <ul class="tiles">
      <li><strong>${clubs.filter(owned).length}</strong> of ${clubs.length} tier 1/2 clubs (${pct(clubs.filter(owned).length, clubs.length)})</li>
      <li><strong>${ownedScarves.length}</strong> scarves owned</li>
      <li><strong>${scarves.length - ownedScarves.length}</strong> on the wishlist</li>
      <li><strong>${store.catalog.associations.filter((a) => clubs.some((c) => c.association === a.code && owned(c))).length}</strong> of ${store.catalog.associations.length} countries started</li>
    </ul>

    <h2>By league</h2>
    <div class="table-wrap"><table class="stats">
      <thead><tr><th>League</th><th>Owned</th><th>Wishlist</th><th>Clubs</th><th>Done</th></tr></thead>
      <tbody>
        ${store.catalog.associations.map((a) =>
          store.catalog.leagues
            .filter((l) => l.association === a.code)
            .sort((x, y) => x.tier - y.tier)
            .map((l) => {
              const lc = store.clubsByLeague.get(l.qid) ?? [];
              const o = lc.filter(owned).length;
              return html`<tr>
                <td><a href="${href.league(l.qid)}">${l.name}</a> <span class="muted">${a.code}</span></td>
                <td>${o}</td><td>${lc.filter(wished).length}</td><td>${lc.length}</td><td>${pct(o, lc.length)}</td>
              </tr>`;
            }),
        )}
      </tbody>
    </table></div>

    ${spent.size > 0 && html`<p>Spent: ${[...spent].map(([cur, n]) => `${n.toFixed(2).replace(/\.00$/, '')} ${cur}`).join(', ')}</p>`}

    ${recent.length > 0 &&
    html`<h2>Latest</h2>
      <ul>${recent.map((s) => html`<li>${formatDate(s.acquired!.date!)} · <a href="${href.club(s.club.qid)}">${s.club.name}</a>${s.type && ` · ${s.type}`}</li>`)}</ul>`}
  `;
}

export function wallView(store: Store, f: WallFilter): Html {
  const all = wallItems(store.catalog.clubs, { country: '', colour: '', pack: '' });
  const items = wallItems(store.catalog.clubs, f, store.pack);
  // Offer only the choices that match at least one scarf.
  const countries = store.catalog.associations.filter((a) => all.some(({ club }) => (club.home ?? club.association) === a.code));
  const colours = FAMILIES.filter((fam) => all.some(({ club }) => familiesOf(club.colors).includes(fam)));
  return html`
    ${crumbs(['Wall'])}
    <h1>Scarf wall <small class="muted">${items.length} of ${all.length}</small></h1>
    ${all.length === 0
      ? html`<p class="muted">No scarves yet. Open a club page and use <em>Add a scarf</em>, or run <code>npm run add-scarf</code>.</p>`
      : html`<p class="wall-filters">
            <label>Country <select id="wall-country">
              <option value="">All</option>
              ${countries.map((a) => html`<option value="${a.code}" ${a.code === f.country ? 'selected' : ''}>${a.name}</option>`)}
            </select></label>
            <label>Colour <select id="wall-colour">
              <option value="">All</option>
              ${colours.map((fam) => html`<option value="${fam}" ${fam === f.colour ? 'selected' : ''}>${fam}</option>`)}
            </select></label>
            ${store.catalog.packs.length > 0 &&
            html`<label>Pack <select id="wall-pack">
              <option value="">All</option>
              ${store.catalog.packs.map((p) => html`<option value="${p.id}" ${p.id === f.pack ? 'selected' : ''}>${p.name}</option>`)}
            </select></label>`}
          </p>
          ${items.length === 0
            ? html`<p class="muted">No scarves match.</p>`
            : html`<ul class="wall">
                ${items.map(({ scarf, club }) => {
                  const photo = scarf.photos?.[0];
                  return html`<li><a href="${href.club(club.qid)}">
                    ${photo ? html`<img src="${thumbUrl(photo)}" alt="Scarf of ${club.name}" loading="lazy">` : scarfBand(club, 'tile-band')}
                    ${scarfBand(club, 'thin')}
                    <strong>${club.name}</strong>
                    <span class="muted">${club.home ?? club.association}${scarf.acquired?.date && ` · ${formatDate(scarf.acquired.date)}`}</span>
                    ${scarfCaption(scarf) && html`<span class="muted caption" title="${scarfFacts(scarf).join(' · ')}">${scarfCaption(scarf)}</span>`}
                  </a></li>`;
                })}
              </ul>`}`}
  `;
}

function packChips(packs: Pack[]): Html {
  if (packs.length === 0) return html``;
  return html`<p class="pack-chips">${packs.map((p) => html`<a class="pack-chip" href="${href.pack(p.id)}">${p.name}</a>`)}</p>`;
}

function packProgress(store: Store, p: Pack): Html {
  const clubs = packClubs(store, p);
  const done = clubs.filter(owned).length;
  const complete = clubs.length > 0 && done === clubs.length;
  return html`<span class="pack-progress">
    <meter min="0" max="${Math.max(clubs.length, 1)}" value="${done}" aria-label="${done} of ${clubs.length} owned"></meter>
    ${done} of ${clubs.length}${complete && html` <span class="badge owned">complete</span>`}
  </span>`;
}

export function packsView(store: Store, canEdit = false): Html {
  const { packs } = store.catalog;
  return html`
    ${crumbs(['Packs'])}
    <h1>Packs</h1>
    ${packs.length === 0
      ? html`<p class="muted">No packs yet. A pack is a themed group of clubs from any country, kept in
          <code>data/collection/packs.json</code>:</p>
          <pre>[{ "id": "lions", "name": "Lion teams", "description": "A lion on the badge",
   "clubs": ["Q19447", "Q9616"] }]</pre>
          <p class="muted">The club QID is in the Wikidata link at the bottom of every club page.
          ${canEdit ? 'Or create one below, then add clubs from their pages (Packs, under the club name).' : html`With a GitHub token (<a href="${href.settings()}">Settings</a>) you can create packs here.`}</p>`
      : html`<ul class="pack-list">
          ${packs.map((p) => html`<li>
            <a href="${href.pack(p.id)}"><strong>${p.name}</strong></a>
            ${p.description && html`<span class="muted">${p.description}</span>`}
            ${packProgress(store, p)}
          </li>`)}
        </ul>`}
    ${canEdit && newPackForm()}
  `;
}

/** A sticker album: every club of the pack, owned ones in colour, missing ones greyed out. */
export function packView(store: Store, id: string): Html {
  const p = store.pack.get(id);
  if (!p) return notFoundView();
  const clubs = packClubs(store, p);
  return html`
    ${crumbs(['Packs', href.packs()], [p.name])}
    <h1>${p.name}</h1>
    ${p.description && html`<p class="muted">${p.description}</p>`}
    <p>${packProgress(store, p)}</p>
    ${clubs.length === 0
      ? html`<p class="muted">None of this pack's clubs are in the data yet.</p>`
      : html`<ul class="wall album">
          ${clubs.map((c) => {
            const photo = c.scarves.find((s) => s.status === 'owned' && s.photos?.length)?.photos?.[0];
            const picture = photo
              ? html`<img src="${thumbUrl(photo)}" alt="Scarf of ${c.name}" loading="lazy">`
              : logoChoice(c) !== 'none'
                ? html`<span class="album-logo">${logoImg(c)}</span>`
                : scarfBand(c, 'tile-band');
            return html`<li class="${owned(c) ? 'have' : 'missing'}"><a href="${href.club(c.qid)}">
              ${picture}
              ${scarfBand(c, 'thin')}
              <strong>${c.name}</strong>
              <span class="muted">${c.home ?? c.association} ${badge(c)}</span>
            </a></li>`;
          })}
        </ul>`}
  `;
}

export function searchView(store: Store, query: string, results: CatalogClub[]): Html {
  return html`
    ${crumbs([`Search: ${query}`])}
    <h1>${results.length} result${results.length === 1 ? '' : 's'} for “${query}”</h1>
    ${clubList(results, store, 'all', true)}
  `;
}

function mapTabs(mode: 'stadiums' | 'countries'): Html {
  return html`<nav class="tabs" aria-label="Map">
    <a href="${href.map()}" ${mode === 'stadiums' && html`aria-current="page"`}>Stadiums</a>
    <a href="${href.progressMap()}" ${mode === 'countries' && html`aria-current="page"`}>Countries</a>
  </nav>`;
}

const STEP_LABELS = ['none yet', 'up to 20%', '21–40%', '41–60%', '61–80%', '81–100%'];

/** Countries coloured by the share of their tier 1/2 clubs I own; the table below carries the same numbers. */
export function progressMapView(store: Store): Html {
  const rows = store.catalog.associations
    .map((a) => {
      const clubs = associationClubs(store, a.code);
      return { a, owned: clubs.filter(owned).length, total: clubs.length };
    })
    .sort((x, y) => y.owned / (y.total || 1) - x.owned / (x.total || 1) || x.a.name.localeCompare(y.a.name));
  const started = rows.filter((r) => r.owned > 0).length;
  return html`
    ${crumbs(['Map'])}
    <h1>Progress map <small class="muted">${started} of ${rows.length} countries started</small></h1>
    ${mapTabs('countries')}
    <div id="progress-map" class="map progress"></div>
    <ul class="legend" aria-label="Share of clubs owned">
      ${STEP_LABELS.map((label, step) => html`<li><span class="key prog-${step}"></span>${label}</li>`)}
    </ul>
    <details class="table-view">
      <summary>As a table</summary>
      <div class="table-wrap"><table class="stats">
        <thead><tr><th>Country</th><th>Owned</th><th>Clubs</th><th>Done</th></tr></thead>
        <tbody>
          ${rows.map((r) => html`<tr>
            <td><a href="${href.association(r.a.code)}">${r.a.name}</a></td><td>${r.owned}</td><td>${r.total}</td>
            <td>${r.total ? `${Math.round((100 * r.owned) / r.total)}%` : '–'}</td>
          </tr>`)}
        </tbody>
      </table></div>
    </details>
    <p class="muted credit">Borders: <a href="https://www.naturalearthdata.com/" rel="noopener" target="_blank">Natural Earth</a> (public domain).</p>
  `;
}

export function mapView(store: Store, onlyOwned: boolean): Html {
  const clubs = onlyOwned ? store.catalog.clubs.filter(owned) : store.catalog.clubs;
  const placed = clubs.filter((c) => c.stadium?.lat !== undefined).length;
  return html`
    ${crumbs(['Map'])}
    <h1>Stadium map</h1>
    ${mapTabs('stadiums')}
    <p>
      <label><input type="checkbox" id="only-owned" ${onlyOwned ? 'checked' : ''}> Only clubs whose scarf I own</label>
      <span class="muted"> · ${placed} of ${clubs.length} clubs placed</span>
    </p>
    <div id="map" class="map"></div>
  `;
}

export function editView(store: Store, qid: string, editor: (c: CatalogClub) => Html, canEdit: boolean, title = 'Edit'): Html {
  const c = store.club.get(qid);
  const a = c && store.association.get(c.association);
  if (!c || !a) return notFoundView();
  return html`
    ${crumbs([a.name, href.association(a.code)], [c.name, href.club(c.qid)], [title])}
    <h1>${title}: ${c.name}</h1>
    ${canEdit ? editor(c) : html`<p>Editing needs a GitHub token. <a href="${href.settings()}">Set it up in Settings</a>.</p>`}
  `;
}

export function addClubPageView(store: Store, code: string, canEdit: boolean): Html {
  const a = store.association.get(code);
  if (!a) return notFoundView();
  return html`
    ${crumbs([a.name, href.association(a.code)], ['Add a club'])}
    <h1>Add a club: ${a.name}</h1>
    ${canEdit ? addClubView(a) : html`<p>Editing needs a GitHub token. <a href="${href.settings()}">Set it up in Settings</a>.</p>`}
  `;
}

export function settingsView(config: { repo: string; branch: string } | undefined, defaults: { repo: string }): Html {
  return html`
    ${crumbs(['Settings'])}
    <h1>Settings</h1>
    <section>
      <h2>Editing</h2>
      ${config
        ? html`<p>Editing is on for <strong>${config.repo}</strong> (branch ${config.branch}) in this browser.</p>
            <p><button type="button" id="forget-token">Forget the token</button></p>`
        : html`<p>To edit club pages from this browser, create a
              <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a>:
              Repository access <em>Only select repositories</em> → ${defaults.repo}; Permissions → Repository → <em>Contents: Read and write</em>.
              Then paste it here. It is kept only in this browser and sent only to api.github.com.</p>
            <form id="token-form" class="editor">
              <label class="row">Token <input name="token" type="password" autocomplete="off" required></label>
              <label class="row">Repository <input name="repo" type="text" value="${defaults.repo}" required></label>
              <p class="actions"><button type="submit" class="primary">Check and save</button></p>
            </form>`}
      <p id="settings-status" role="status"></p>
    </section>
  `;
}

export function notFoundView(): Html {
  return html`${crumbs(['Not found'])}<h1>Not found</h1><p><a href="${href.home()}">Back to all countries</a></p>`;
}
