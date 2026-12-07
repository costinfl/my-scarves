import { noEnrichment, type Enrichment } from './catalog.ts';
import type { OtherClub } from './other-clubs.ts';
import type { Association, Club, LeagueImportResult, LeagueInfo, Pack, Scarf, Stadium } from './types.ts';

export interface CoverageInput {
  season: string;
  associations: Association[];
  leagues: LeagueInfo[];
  clubs: Club[];
  stadiums: Stadium[];
  report: Record<string, LeagueImportResult[]>;
  enrichment?: Enrichment;
  /** My collection, to list clubs that stay on the site only because I own a scarf of them or put them in a pack. */
  scarves?: Scarf[];
  packs?: Pack[];
  /** My list of other clubs (data/manual/other-clubs.json). */
  otherClubs?: OtherClub[];
}

/** Markdown coverage report: one row per association, then per-league detail for review. */
export function coverageMarkdown({ season, associations, leagues, clubs, stadiums, report, enrichment = noEnrichment, scarves = [], packs = [], otherClubs = [] }: CoverageInput): string {
  const stadiumById = new Map(stadiums.map((s) => [s.qid, s]));
  const current = clubs.filter((c) => c.leagues.some((m) => m.season === season));
  // Wikidata's venue first; the Wikipedia infobox ground only when Wikidata has none.
  const primary = (c: Club): Stadium | undefined => (c.stadiumIds[0] ? stadiumById.get(c.stadiumIds[0]) : enrichment.grounds[c.qid]);
  const hasCoords = (c: Club) => primary(c)?.lat !== undefined;
  const pct = (n: number, total: number) => (total === 0 ? '-' : `${n} (${Math.round((100 * n) / total)}%)`);

  const out: string[] = [`# Coverage report, season ${season}`, ''];
  out.push('Counts are clubs with a current tier 1/2 membership. "Missing" columns count clubs lacking the field. Stadium: Wikidata venue, else the ground linked in the Wikipedia infobox.', '');
  out.push('| Association | Clubs | Expected | No stadium | No coordinates | No logo | No website |');
  out.push('|---|---:|---:|---:|---:|---:|---:|');

  const imported = associations.filter((a) => report[a.code]);
  for (const a of imported) {
    const cs = current.filter((c) => c.association === a.code);
    const expected = leagues.filter((l) => l.association === a.code).reduce((n, l) => n + (l.participants ?? 0), 0);
    out.push(
      `| ${a.code} ${a.name} | ${cs.length} | ${expected || '?'} | ${pct(cs.filter((c) => !primary(c)).length, cs.length)} | ` +
        `${pct(cs.filter((c) => !hasCoords(c)).length, cs.length)} | ${pct(cs.filter((c) => !c.logoFile).length, cs.length)} | ` +
        `${pct(cs.filter((c) => !c.officialWebsite).length, cs.length)} |`,
    );
  }
  out.push('', `Not imported yet: ${associations.length - imported.length} of ${associations.length} associations.`, '');

  const e = enrichment;
  out.push('## Enrichment', '');
  out.push('Counts of clubs that have the field. Logo: UEFA badge / Commons file. Colours: Wikidata official colours / Wikipedia home kit (used when Wikidata has none).', '');
  out.push('| Association | Clubs | Logo | Colours | Blurb | Stadium address | Fan shop candidate |');
  out.push('|---|---:|---:|---:|---:|---:|---:|');
  for (const a of imported) {
    const cs = current.filter((c) => c.association === a.code);
    const has = (f: (c: Club) => boolean) => pct(cs.filter(f).length, cs.length);
    const count = (f: (c: Club) => boolean) => cs.filter(f).length;
    out.push(
      `| ${a.code} ${a.name} | ${cs.length} | ${count((c) => !!e.uefa[c.qid])} / ${count((c) => !!e.logos[c.qid])} | ${count((c) => !!e.colors[c.qid])} / ${count((c) => !e.colors[c.qid] && !!e.kits[c.qid])} | ` +
        `${has((c) => !!e.blurbs[c.qid])} | ${has((c) => !!e.addresses[c.stadiumIds[0] ?? e.grounds[c.qid]?.qid ?? ''])} | ` +
        `${has((c) => e.fanshops[c.qid]?.status === 'candidate')} |`,
    );
  }
  out.push('');

  out.push('## Leagues', '');
  out.push('Membership source: "season" = the season\'s participant list on Wikidata (exact); "wikipedia" = the team table of the season\'s Wikipedia article; "open" = P118 memberships without end date (can include relegated clubs).', '');
  out.push('| League | Tier | Status | Source | Clubs found | Wikidata P1132 | Difference |');
  out.push('|---|---:|---|---|---:|---:|---:|');
  for (const a of imported) {
    for (const r of report[a.code] ?? []) {
      const info = leagues.find((l) => l.qid === r.league);
      const found = current.filter((c) => c.leagues.some((m) => m.season === season && m.league === r.league)).length;
      const diff = info?.participants ? found - info.participants : undefined;
      out.push(
        `| ${a.code} ${r.name} (${r.league}) | ${info?.tier ?? '?'} | ${r.status} | ${r.source === 'season' ? 'season' : r.source === 'wikipedia' ? `[wikipedia](${r.sourceUrl})` : 'open'} | ${found} | ${info?.participants ?? '?'} | ` +
          `${diff === undefined ? '?' : diff > 0 ? `+${diff}` : diff} |`,
      );
    }
  }

  for (const a of imported) {
    for (const r of report[a.code] ?? []) {
      const info = leagues.find((l) => l.qid === r.league);
      const members = current
        .filter((c) => c.leagues.some((m) => m.season === season && m.league === r.league))
        .map((c) => c.name)
        .sort((x, y) => x.localeCompare(y));
      if (!info?.participants || members.length === info.participants) continue;
      out.push(
        '',
        `<details><summary>${a.code} ${r.name}: ${members.length} found, ${info.participants} expected</summary>`,
        '',
        members.join(', '),
        '',
        '</details>',
      );
    }
  }

  const issues: string[] = [];
  for (const c of current) {
    const tiers = new Set(c.leagues.filter((m) => m.season === season).map((m) => m.tier));
    if (tiers.size > 1) issues.push(`- ${c.association} ${c.name} (${c.qid}): current member of both tiers`);
  }
  for (const c of current) {
    if (c.stadiumIds.length > 1) {
      const names = c.stadiumIds.map((id) => stadiumById.get(id)?.name ?? id).join(', ');
      issues.push(`- ${c.association} ${c.name} (${c.qid}): several home venues (${names}); first one shown, set stadiumIds in overrides.json to choose`);
    }
    if (!primary(c)) issues.push(`- ${c.association} ${c.name} (${c.qid}): no home venue (P115)`);
    else if (c.stadiumIds.length === 0) issues.push(`- ${c.association} ${c.name} (${c.qid}): no home venue (P115) on Wikidata; using ${primary(c)!.name} from the Wikipedia infobox`);
    else if (!hasCoords(c)) issues.push(`- ${c.association} ${c.name} (${c.qid}): stadium ${primary(c)!.name} has no coordinates`);
  }
  for (const a of imported) {
    for (const r of report[a.code] ?? []) {
      for (const x of r.excluded) issues.push(`- ${a.code} ${r.name}: excluded ${x}`);
    }
  }
  for (const c of current) {
    const home = enrichment.homes[c.qid];
    if (typeof home === 'string') issues.push(`- ${c.association} ${c.name} (${c.qid}): plays abroad, home association ${home}`);
    else if (Array.isArray(home)) issues.push(`- ${c.association} ${c.name} (${c.qid}): located in several countries (${home.join(', ')}); home left unset`);
  }
  out.push('', ...keptOutsideLeagues({ season, clubs, scarves, packs, otherClubs }), '', ...otherClubsSection({ season, clubs, otherClubs, enrichment }))
  out.push('', '## To review', '', ...(issues.length ? issues.sort() : ['Nothing.']), '');
  return out.join('\n');
}

/**
 * Clubs I keep a scarf or a pack entry for that have no tier 1/2 membership this season (relegated, folded,
 * merged, renamed). The catalogue keeps them under their latest known league, so nothing is lost; this list
 * is where a season refresh shows me which ones to look at. Club QIDs unknown to the import are listed too.
 */
export function keptOutsideLeagues({ season, clubs, scarves, packs, otherClubs = [] }: { season: string; clubs: Club[]; scarves: Scarf[]; packs: Pack[]; otherClubs?: OtherClub[] }): string[] {
  const listed = new Set(otherClubs.map((o) => o.qid));
  const byQid = new Map(clubs.map((c) => [c.qid, c]));
  const wanted = new Map<string, string[]>();
  for (const s of scarves) wanted.set(s.clubQid, [...(wanted.get(s.clubQid) ?? []), 'scarf']);
  for (const p of packs) for (const q of p.clubs) wanted.set(q, [...(wanted.get(q) ?? []), `pack "${p.name}"`]);
  const lines: string[] = [];
  for (const [q, why] of [...wanted].sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)))) {
    if (listed.has(q)) continue; // already moved to the other clubs
    const c = byQid.get(q);
    const reason = [...new Set(why)].join(', ');
    if (!c) lines.push(`- ${q}: not in the imported clubs at all (${reason}); add it with npm run add-club -- "<name>" <CODE> --qid ${q}`);
    else if (!c.leagues.some((m) => m.season === season)) {
      const last = c.leagues.map((m) => m.season).sort().at(-1);
      lines.push(`- ${c.association} ${c.name} (${q}): not in tier 1/2 in ${season}${last ? `, last seen ${last}` : ''} (${reason}); to move it: npm run add-club -- "${c.name}" ${c.association} --qid ${q}`);
    }
  }
  return ['## Kept outside tier 1/2', '', 'Clubs I own a scarf of or put in a pack that are not in a tier 1/2 league this season. They stay on the site; nothing is lost.', '', ...(lines.length ? lines : ['None.'])];
}

/** My other clubs: which have their details, which are still pending, and which are back in an imported league. */
export function otherClubsSection({ season, clubs, otherClubs, enrichment }: { season: string; clubs: Club[]; otherClubs: OtherClub[]; enrichment: Enrichment }): string[] {
  const byQid = new Map(clubs.map((c) => [c.qid, c]));
  const lines = otherClubs.map((o) => {
    const c = byQid.get(o.qid);
    if (!c) return `- ${o.association} ${o.name} (${o.qid}): details pending (run npm run other-clubs)`;
    if (c.leagues.some((m) => m.season === season)) return `- ${o.association} ${o.name} (${o.qid}): now in an imported league this season; it can come off the list`;
    const bits = [c.stadiumIds.length ? 'venue' : 'no venue', c.logoFile || enrichment.logos[o.qid] || enrichment.uefa[o.qid] ? 'logo' : 'no logo', enrichment.blurbs[o.qid] ? 'blurb' : 'no blurb'];
    return `- ${o.association} ${o.name} (${o.qid}): ${bits.join(', ')}`;
  });
  return ['## Other clubs', '', 'Clubs on my list (data/manual/other-clubs.json) that are in no imported tier 1/2 league. The season import never drops them.', '', ...(lines.length ? lines.sort() : ['None.'])];
}
