import type { Entity } from '../entities.ts';
import { getJson } from '../http.ts';
import type { ColorInfo, KitInfo } from '../types.ts';

const hexParam = (wikitext: string, name: string): string | undefined => {
  const m = wikitext.match(new RegExp(`\\|\\s*${name}\\s*=\\s*#?([0-9a-f]{6}|[0-9a-f]{3})\\s*(?=\\||\\n|}}|$)`, 'i'));
  if (!m) return undefined;
  const hex = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return `#${hex.toUpperCase()}`;
};

/**
 * Home kit colours from the club infobox (body1 = shirt, shorts1, socks1), when given as hex.
 * Only the first kit (home); named colours and empty fields count as missing. An all-white kit is
 * skipped: it is usually just the base under a kit image (Universitatea Craiova plays in blue).
 */
export function parseKit(wikitext: string): Omit<KitInfo, 'source'> | undefined {
  const body = hexParam(wikitext, 'body1');
  if (!body) return undefined;
  const shorts = hexParam(wikitext, 'shorts1');
  const socks = hexParam(wikitext, 'socks1');
  if ([body, shorts, socks].every((c) => c === undefined || c === '#FFFFFF')) return undefined;
  return { body, ...(shorts ? { shorts } : {}), ...(socks ? { socks } : {}) };
}

/** Shirt colour first, then the first of shorts and socks that differs from it. */
export function kitColors(kit: KitInfo): ColorInfo {
  const secondary = [kit.shorts, kit.socks].find((c) => c && c !== kit.body);
  return { primary: kit.body, ...(secondary ? { secondary } : {}), source: 'kit', sourceUrl: kit.source };
}

/** Section 0 of the club's English Wikipedia article (the infobox), cached like the blurbs. Shared by the kits and grounds stages. */
export async function fetchInfobox(entity: Entity | undefined, opts: { refresh?: boolean } = {}): Promise<{ title: string; wikitext: string; url: string } | undefined> {
  const title = entity?.sitelinks.enwiki?.title;
  if (!title) return undefined;
  const page = await getJson<{ parse?: { title: string; wikitext: string } }>(
    `https://en.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&prop=wikitext&section=0&redirects=1&page=${encodeURIComponent(title)}`,
    { cache: true, maxAgeDays: 90, refresh: opts.refresh, minIntervalMs: 200 },
  );
  if (!page?.parse) return undefined;
  const { title: real, wikitext } = page.parse;
  return { title: real, wikitext, url: `https://en.wikipedia.org/wiki/${encodeURIComponent(real.replace(/ /g, '_'))}` };
}

export async function fetchKit(entity: Entity | undefined, opts: { refresh?: boolean } = {}): Promise<KitInfo | undefined> {
  const box = await fetchInfobox(entity, opts);
  const kit = box && parseKit(box.wikitext);
  return kit && box ? { ...kit, source: box.url } : undefined;
}
