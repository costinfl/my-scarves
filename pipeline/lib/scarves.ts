import type { Club, Scarf } from './types.ts';

export const STATUSES = ['owned', 'wishlist'] as const;
export const TYPES = ['match', 'vintage', 'supporter', 'other'] as const;

/** Lower-case, no diacritics: "Brașov" and "brasov" compare equal. */
export const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function slug(s: string): string {
  return fold(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Stable, readable id used as the photo folder name: "fc-rapid-bucuresti-2". */
export function nextScarfId(club: Pick<Club, 'name'>, existing: Scarf[]): string {
  const base = slug(club.name) || 'scarf';
  const taken = new Set(existing.map((s) => s.id));
  for (let n = 1; ; n++) {
    const id = `${base}-${n}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * Finds clubs by QID or by name. An exact (folded) name match wins over partial matches,
 * so "Rapid" doesn't also return "SC Rapid Bucharest II" when a club is called exactly "Rapid".
 */
export function findClubs(clubs: Club[], query: string): Club[] {
  const q = query.trim();
  if (/^Q\d+$/i.test(q)) return clubs.filter((c) => c.qid === q.toUpperCase());
  const fq = fold(q);
  if (!fq) return [];
  const exact = clubs.filter((c) => fold(c.name) === fq);
  if (exact.length > 0) return exact;
  const words = fq.split(/\s+/);
  return clubs.filter((c) => words.every((w) => fold(c.name).includes(w)));
}

/** "50 RON" / "49.90 EUR" -> {amount, currency}. */
export function parsePrice(s: string): { amount: number; currency: string } | undefined {
  const m = s.trim().match(/^(\d+(?:[.,]\d+)?)\s*([A-Za-z]{3})$/);
  if (!m) return undefined;
  return { amount: Number(m[1]!.replace(',', '.')), currency: m[2]!.toUpperCase() };
}

/** Thumbnail path for a photo path: "x-1/1.jpg" -> "x-1/1.thumb.jpg". */
export const thumbOf = (photo: string) => photo.replace(/\.jpg$/, '.thumb.jpg');

/** Photo sizes (longest side, px), shared by the CLI (sharp) and the site's add-scarf form (canvas). */
export const PHOTO_SIZE = 1600;
export const THUMB_SIZE = 400;

/** The scarf fields as typed by me, in the CLI or the site form. Empty strings count as not given. */
export interface ScarfInput {
  status?: string;
  type?: string;
  date?: string;
  place?: string;
  opponent?: string;
  competition?: string;
  score?: string;
  price?: string;
  condition?: string;
  notes?: string;
}

/** Checks the input and returns an error message, or undefined when it is valid. */
export function checkScarfInput(input: ScarfInput): string | undefined {
  const t = (s?: string) => s?.trim() ?? '';
  if (t(input.status) && !(STATUSES as readonly string[]).includes(t(input.status))) return `Status must be one of ${STATUSES.join(', ')}`;
  if (t(input.type) && !(TYPES as readonly string[]).includes(t(input.type))) return `Type must be one of ${TYPES.join(', ')}`;
  if (t(input.date) && !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(t(input.date))) return 'Date must look like 2024, 2024-05 or 2024-05-12';
  if (t(input.price) && !parsePrice(t(input.price))) return 'Price must look like "50 RON" or "49.90 EUR"';
  return undefined;
}

/** Builds the scarves.json entry from checked input; status defaults to owned. */
export function makeScarf(id: string, clubQid: string, input: ScarfInput, photos: string[]): Scarf {
  const t = (s?: string) => s?.trim() || undefined;
  const [date, place, price] = [t(input.date), t(input.place), t(input.price)];
  const [opponent, competition, score] = [t(input.opponent), t(input.competition), t(input.score)];
  return {
    id,
    clubQid,
    status: (t(input.status) ?? 'owned') as Scarf['status'],
    ...(t(input.type) ? { type: t(input.type) as Scarf['type'] } : {}),
    ...(date || place ? { acquired: { ...(date ? { date } : {}), ...(place ? { place } : {}) } } : {}),
    ...(opponent || competition || score
      ? { match: { ...(opponent ? { opponent } : {}), ...(competition ? { competition } : {}), ...(score ? { score } : {}) } }
      : {}),
    ...(price ? { price: parsePrice(price)! } : {}),
    ...(t(input.condition) ? { condition: t(input.condition)! } : {}),
    ...(t(input.notes) ? { notes: t(input.notes)! } : {}),
    ...(photos.length ? { photos } : {}),
  };
}

/** "50 RON": how a stored price is typed into a form. */
export const priceText = (p: Scarf['price']): string => (p ? `${p.amount} ${p.currency}` : '');

/** A stored scarf as form input: the inverse of makeScarf, used to fill the edit form. */
export function scarfInputOf(s: Scarf): ScarfInput {
  return {
    status: s.status,
    type: s.type ?? '',
    date: s.acquired?.date ?? '',
    place: s.acquired?.place ?? '',
    opponent: s.match?.opponent ?? '',
    competition: s.match?.competition ?? '',
    score: s.match?.score ?? '',
    price: priceText(s.price),
    condition: s.condition ?? '',
    notes: s.notes ?? '',
  };
}

/** The fields makeScarf writes; anything else on a stored scarf (added by hand) must survive an edit. */
const KNOWN_KEYS = ['id', 'clubQid', 'status', 'type', 'acquired', 'match', 'price', 'condition', 'notes', 'photos'];

/** JSON with sorted keys, so two scarves compare equal whatever order their keys were written in. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export interface PhotoEdit {
  /** Photo paths (as stored, "id/2.jpg") to take off the scarf and delete. Paths the scarf no longer has are ignored. */
  remove: string[];
  /** How many new photos are being added. */
  add: number;
  /**
   * The wanted order of the scarf's existing photos (the first is the cover). A photo missing from the list keeps its
   * place after the listed ones, so a photo added elsewhere since the page loaded is not lost; unknown paths are ignored.
   */
  order?: string[];
}

export interface ScarfEdit {
  scarves: Scarf[];
  scarf: Scarf;
  /** Paths of the new photos, "id/4.jpg": numbered after the highest existing one, so a name is never reused. */
  added: string[];
  /** Photo paths actually taken off the scarf (the files, and their thumbnails, are deleted). */
  removed: string[];
  /** False when the form describes the scarf as it already is. */
  changed: boolean;
}

/** The scarf's photos in the wanted order: those in `order` first, then any others in their stored order. */
function inOrder(current: string[], order: string[] = []): string[] {
  const wanted = [...new Set(order)].filter((p) => current.includes(p));
  return [...wanted, ...current.filter((p) => !wanted.includes(p))];
}

/**
 * Applies the edit form to one scarf in the list. The id and any fields I added by hand stay; every field the form
 * knows is replaced by what was typed (an emptied field is removed, like when adding). `clubQid` moves the scarf to
 * another club: the id, and so the photo folder, stay as they are.
 */
export function editScarf(scarves: Scarf[], id: string, input: ScarfInput, photos: PhotoEdit, clubQid?: string): ScarfEdit {
  const at = scarves.findIndex((s) => s.id === id);
  if (at < 0) throw new Error(`The scarf ${id} is no longer in scarves.json`);
  const before = scarves[at]!;
  const current = before.photos ?? [];
  const ordered = inOrder(current, photos.order);
  const removed = photos.remove.filter((p) => current.includes(p));
  const highest = Math.max(0, ...current.map((p) => Number(/(\d+)\.jpg$/.exec(p)?.[1] ?? 0)));
  const added = Array.from({ length: photos.add }, (_, i) => `${id}/${highest + i + 1}.jpg`);
  const extras = Object.fromEntries(Object.entries(before).filter(([k]) => !KNOWN_KEYS.includes(k)));
  const scarf: Scarf = { ...makeScarf(id, clubQid || before.clubQid, input, [...ordered.filter((p) => !removed.includes(p)), ...added]), ...extras };
  return { scarves: scarves.map((s, i) => (i === at ? scarf : s)), scarf, added, removed, changed: canonical(scarf) !== canonical(before) };
}

export interface ScarfRemoval {
  scarves: Scarf[];
  scarf: Scarf;
  /** The photo paths that went with it (the files, and their thumbnails, are deleted). */
  photos: string[];
}

/** Takes one scarf out of the list; its photos are reported so their files can be deleted in the same commit. */
export function removeScarf(scarves: Scarf[], id: string): ScarfRemoval {
  const scarf = scarves.find((s) => s.id === id);
  if (!scarf) throw new Error(`The scarf ${id} is no longer in scarves.json`);
  return { scarves: scarves.filter((s) => s !== scarf), scarf, photos: scarf.photos ?? [] };
}
