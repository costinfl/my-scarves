import { sparql, parsePoint, qid } from '../wikidata.ts';
import { resolveTitles } from '../season-page.ts';
import type { GroundInfo } from '../types.ts';

/**
 * Articles linked from the `ground` (or `stadium`) parameter of a club infobox, in the order written.
 * Plain text without a link yields nothing: it would have to be matched by name, which means guessing.
 */
export function parseGround(wikitext: string): string[] {
  const m = wikitext.match(/^\|\s*(?:ground|stadium)\s*=[ \t]*([\s\S]*?)(?=\n\s*\|[\w ]+\s*=|\n}}|$)/im);
  if (!m) return [];
  const value = m[1]!.replace(/<ref[\s\S]*?(?:<\/ref>|\/>)/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const titles = [...value.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)]
    .map((l) => l[1]!.trim().replace(/_/g, ' '))
    .filter((t) => t && !/^(file|image|category):/i.test(t));
  return [...new Set(titles)];
}

/**
 * Of these Wikidata items, the ones that are sports venues, with name, coordinates and capacity.
 * "Sports venue" is checked by the label of an ancestor class (P31/P279*), never by a remembered QID,
 * so a link to a town or a league in the ground field is rejected.
 */
export async function venueFacts(qids: string[], opts: { refresh?: boolean } = {}): Promise<Map<string, Omit<GroundInfo, 'source'>>> {
  const out = new Map<string, Omit<GroundInfo, 'source'>>();
  const unique = [...new Set(qids)].sort();
  for (let i = 0; i < unique.length; i += 100) {
    const rows = await sparql(
      `SELECT ?s ?sLabel ?coord ?cap WHERE {
  VALUES ?s { ${unique.slice(i, i + 100).map((q) => `wd:${q}`).join(' ')} }
  FILTER EXISTS { ?s wdt:P31/wdt:P279* ?c . ?c rdfs:label ?cl . FILTER(STR(?cl) = "sports venue") }
  OPTIONAL { ?s wdt:P625 ?coord }
  OPTIONAL { ?s wdt:P1083 ?cap }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}`,
      opts,
    );
    for (const r of rows) {
      const id = qid(r.s);
      if (!id) continue;
      const point = parsePoint(r.coord);
      const capacity = Number(r.cap);
      const prev = out.get(id);
      out.set(id, {
        qid: id,
        name: r.sLabel ?? prev?.name ?? id,
        ...(point ?? prev ?? {}),
        // Several capacity statements: keep the largest, as the Wikidata path does.
        ...(Number.isFinite(capacity) && capacity > (prev?.capacity ?? 0) ? { capacity } : prev?.capacity ? { capacity: prev.capacity } : {}),
      });
    }
  }
  return out;
}

/** Candidate titles -> the first one Wikidata confirms is a sports venue. */
export async function resolveGrounds(
  candidates: Map<string, { titles: string[]; source: string }>,
  opts: { refresh?: boolean } = {},
): Promise<Map<string, GroundInfo>> {
  const byTitle = await resolveTitles([...new Set([...candidates.values()].flatMap((c) => c.titles))], opts);
  const facts = await venueFacts([...byTitle.values()], opts);
  const out = new Map<string, GroundInfo>();
  for (const [club, { titles, source }] of candidates) {
    for (const t of titles) {
      const f = byTitle.has(t) ? facts.get(byTitle.get(t)!) : undefined;
      if (f) {
        out.set(club, { ...f, source });
        break;
      }
    }
  }
  return out;
}
