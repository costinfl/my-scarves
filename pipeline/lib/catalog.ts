import type { OtherClub } from './other-clubs.ts';
import type {
  AddressInfo,
  Association,
  BlurbInfo,
  Club,
  ClubEnrichment,
  ColorInfo,
  FanshopInfo,
  GroundInfo,
  KitInfo,
  LeagueInfo,
  LogoInfo,
  Overrides,
  Pack,
  Scarf,
  Stadium,
  UefaInfo,
} from './types.ts';
import { kitColors } from './enrich/kits.ts';

/** What the site loads: one JSON file, already merged (generated, then overrides, then collection). */
export interface Catalog {
  season: string;
  associations: Association[];
  leagues: CatalogLeague[];
  clubs: CatalogClub[];
  packs: Pack[];
}

export interface CatalogLeague {
  qid: string;
  association: string;
  tier: 1 | 2;
  name: string;
}

/** `source` is set when the ground comes from the club's Wikipedia infobox instead of Wikidata's venue statement. */
export type CatalogStadium = Stadium & { address?: AddressInfo; source?: string };

export interface CatalogClub extends ClubEnrichment {
  qid: string;
  name: string;
  association: string;
  /** League of the catalogue season, or the latest known one when `current` is false. */
  league: string;
  /** Missing for an other club: it is in no imported league. */
  tier?: 1 | 2;
  /** False for a club kept only because I have a scarf of it (relegated, or an older season), and for other clubs. */
  current: boolean;
  /** On my list of other clubs (data/manual/other-clubs.json) and in no tier 1/2 league this season. */
  other?: true;
  /** Other club whose details have not been fetched yet; shown by name until the next data update. */
  pending?: true;
  officialWebsite?: string;
  logoFile?: string;
  stadium?: CatalogStadium;
  /** Every home venue Wikidata lists (primary first), so I can pick the right one in the editor. */
  venues: CatalogStadium[];
  scarves: Scarf[];
}

export interface Enrichment {
  logos: Record<string, LogoInfo>;
  uefa: Record<string, UefaInfo>;
  colors: Record<string, ColorInfo>;
  palettes: Record<string, string[]>;
  kits: Record<string, KitInfo>;
  /** Club QID -> ground from the Wikipedia infobox, used only for clubs Wikidata lists no venue for. */
  grounds: Record<string, GroundInfo>;
  /** Club QID -> home association code, or a list of candidates when ambiguous (ignored here). */
  homes: Record<string, string | string[]>;
  blurbs: Record<string, BlurbInfo>;
  addresses: Record<string, AddressInfo>;
  fanshops: Record<string, FanshopInfo>;
}

export const noEnrichment: Enrichment = { logos: {}, uefa: {}, colors: {}, palettes: {}, kits: {}, grounds: {}, blurbs: {}, addresses: {}, fanshops: {}, homes: {} };

export interface CatalogInput {
  associations: Association[];
  leagues: LeagueInfo[];
  clubs: Club[];
  stadiums: Stadium[];
  enrichment?: Enrichment;
  overrides: Overrides;
  scarves: Scarf[];
  packs?: Pack[];
  /** My list of clubs outside the imported leagues. */
  otherClubs?: OtherClub[];
}

type EnrichedClub = Club & ClubEnrichment;

export function buildCatalog({ associations, leagues, clubs: importedClubs, stadiums, enrichment = noEnrichment, overrides, scarves, packs = [], otherClubs = [] }: CatalogInput): Catalog {
  // A listed club the data does not have yet is shown by its name only ("pending"), so scarves of it keep working.
  const imported = new Set(importedClubs.map((c) => c.qid));
  const pending = new Set(otherClubs.filter((o) => !imported.has(o.qid)).map((o) => o.qid));
  const clubs: Club[] = [
    ...importedClubs,
    ...otherClubs.filter((o) => pending.has(o.qid)).map((o) => ({ qid: o.qid, name: o.name, association: o.association, leagues: [], stadiumIds: [] })),
  ];
  const listed = new Map(otherClubs.map((o) => [o.qid, o]));
  const merged: EnrichedClub[] = clubs.map((c) =>
    applyOverride<EnrichedClub>(
      {
        ...c,
        ...(enrichment.logos[c.qid] ? { logo: enrichment.logos[c.qid] } : {}),
        ...(enrichment.uefa[c.qid] ? { uefaId: enrichment.uefa[c.qid]!.id } : {}),
        // Wikidata's official colours win; the Wikipedia home kit fills the gap.
        ...(enrichment.colors[c.qid] ? { colors: enrichment.colors[c.qid] } : enrichment.kits[c.qid] ? { colors: kitColors(enrichment.kits[c.qid]!) } : {}),
        ...(enrichment.palettes[c.qid]?.length ? { palette: enrichment.palettes[c.qid] } : {}),
        ...(typeof enrichment.homes[c.qid] === 'string' ? { home: enrichment.homes[c.qid] as string } : {}),
        // Wikidata's venue wins; the infobox ground only fills a gap.
        ...(c.stadiumIds.length === 0 && enrichment.grounds[c.qid] ? { stadiumIds: [enrichment.grounds[c.qid]!.qid] } : {}),
        ...(enrichment.blurbs[c.qid] ? { blurb: enrichment.blurbs[c.qid] } : {}),
        ...(enrichment.fanshops[c.qid] ? { fanshop: enrichment.fanshops[c.qid] } : {}),
      },
      overrides[c.qid],
    ),
  );
  // Latest season present in the data, not today's date, so the build is reproducible.
  const season = merged.flatMap((c) => c.leagues.map((m) => m.season)).sort().at(-1) ?? '';
  const wikidataVenues = new Set(stadiums.map((s) => s.qid));
  const stadiumById = new Map(
    [...stadiums, ...Object.values(enrichment.grounds).filter((g) => !wikidataVenues.has(g.qid))].map((s) => [
      s.qid,
      applyOverride<CatalogStadium>({ ...s, ...(enrichment.addresses[s.qid] ? { address: enrichment.addresses[s.qid] } : {}) }, overrides[s.qid]),
    ]),
  );
  const leagueByQid = new Map(leagues.map((l) => [l.qid, l]));

  const inPack = new Set(packs.flatMap((p) => p.clubs));
  const catalogClubs: CatalogClub[] = [];
  for (const c of merged) {
    const known = c.leagues.filter((m) => leagueByQid.has(m.league));
    const currentMembership = known.filter((m) => m.season === season).sort((a, b) => a.tier - b.tier)[0];
    const clubScarves = scarves.filter((s) => s.clubQid === c.qid);
    // A club stays in the catalogue after relegation if I own a scarf of it or put it in a pack.
    const kept = clubScarves.length > 0 || inPack.has(c.qid);
    // My list wins over "kept in its last league", but an imported league this season wins over my list.
    const other = listed.has(c.qid) && !currentMembership;
    const membership = other
      ? undefined
      : (currentMembership ?? (kept ? [...known].sort((a, b) => b.season.localeCompare(a.season))[0] : undefined));
    if (!membership && !other) continue;
    const stadium = c.stadiumIds[0] ? stadiumById.get(c.stadiumIds[0]) : undefined;
    // The association on my list is the one I chose, whatever the import last said.
    const association = other ? listed.get(c.qid)!.association : c.association;
    catalogClubs.push({
      qid: c.qid,
      name: c.name,
      association,
      league: membership ? membership.league : `other:${association}`,
      ...(membership ? { tier: membership.tier } : {}),
      current: membership !== undefined && membership === currentMembership,
      ...(other ? { other: true as const } : {}),
      ...(other && pending.has(c.qid) ? { pending: true as const } : {}),
      ...(c.officialWebsite ? { officialWebsite: c.officialWebsite } : {}),
      ...(c.logoFile ? { logoFile: c.logoFile } : {}),
      ...(c.logo ? { logo: c.logo } : {}),
      ...(c.uefaId ? { uefaId: c.uefaId } : {}),
      ...(c.logoSource ? { logoSource: c.logoSource } : {}),
      // Only https: a typo or a plain http address would be blocked or leak as mixed content.
      ...(c.logoUrl?.startsWith('https://') ? { logoUrl: c.logoUrl } : {}),
      ...(c.colors ? { colors: c.colors } : {}),
      ...(c.palette ? { palette: c.palette } : {}),
      ...(c.home && c.home !== association ? { home: c.home } : {}),
      ...(c.blurb ? { blurb: c.blurb } : {}),
      // The page shows only candidate/confirmed/manual shops; the editor also needs to see the rest.
      ...(c.fanshop ? { fanshop: c.fanshop } : {}),
      ...(stadium ? { stadium } : {}),
      venues: c.stadiumIds.flatMap((id) => {
        const v = stadiumById.get(id);
        return v ? [v] : [];
      }),
      scarves: clubScarves,
    });
  }

  // An association appears if clubs play in its leagues or if it is home to clubs playing abroad (LIE).
  const shownQids = new Set(catalogClubs.map((c) => c.qid));
  const usedCodes = new Set(catalogClubs.flatMap((c) => [c.association, ...(c.home ? [c.home] : [])]));
  return {
    season,
    associations: associations.filter((a) => usedCodes.has(a.code)),
    leagues: leagues
      .filter((l) => usedCodes.has(l.association))
      .map(({ qid, association, tier, label }) => ({ qid, association, tier, name: label })),
    clubs: catalogClubs.sort((a, b) => a.name.localeCompare(b.name)),
    // Only clubs the site can show; build-catalog warns about the others.
    packs: packs.map((p) => ({ ...p, clubs: [...new Set(p.clubs)].filter((q) => shownQids.has(q)) })),
  };
}

/** Overrides win, but an empty override value (null, "", []) is ignored rather than erasing. */
function applyOverride<T extends object>(item: T, override: object | undefined): T {
  if (!override) return item;
  const result = structuredClone(item) as Record<string, unknown>;
  for (const [key, value] of Object.entries(override)) {
    if (value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) continue;
    result[key] = value;
  }
  return result as T;
}
