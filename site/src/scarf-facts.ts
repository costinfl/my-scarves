// How a scarf's details read on the site: "Got at Giulești, 12 May 2024 · Match: vs Dinamo · Liga I · 2–1".
// One place, so the club page, the wall and the stats list word things the same way.
import type { Scarf } from '../../pipeline/lib/types.ts';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2024-05-12" -> "12 May 2024", "2024-05" -> "May 2024", "2024" -> "2024"; anything else is shown as typed. */
export function formatDate(date: string): string {
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(date);
  if (!m) return date;
  const month = m[2] ? MONTHS[Number(m[2]) - 1] : undefined;
  if (m[2] && !month) return date;
  return [m[3] && String(Number(m[3])), month, m[1]].filter(Boolean).join(' ');
}

/** "2-1" -> "2–1" (an en dash reads better); other scores are left alone. */
const prettyScore = (score: string) => score.replace(/^(\d+)\s*[-:]\s*(\d+)$/, '$1–$2');

const TYPE_LABEL: Record<NonNullable<Scarf['type']>, string> = {
  match: 'Match scarf',
  vintage: 'Vintage',
  supporter: 'Supporter scarf',
  other: 'Other',
};

/** "vs Dinamo, Liga I, 2–1", or undefined when no game was given. Commas, so it doesn't blur into the " · " between facts. */
export function matchLine(s: Scarf): string | undefined {
  const m = s.match;
  const parts = [m?.opponent && `vs ${m.opponent}`, m?.competition, m?.score && prettyScore(m.score)].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : undefined;
}

/** Where and when I got it: "Got at Giulești, 12 May 2024". */
export function acquiredLine(s: Scarf): string | undefined {
  const { date, place } = s.acquired ?? {};
  if (!date && !place) return undefined;
  return `Got ${[place && `at ${place}`, date && formatDate(date)].filter(Boolean).join(', ')}`;
}

/** The facts of one scarf in reading order, for the club page. */
export function scarfFacts(s: Scarf): string[] {
  const game = matchLine(s);
  return [
    s.type && TYPE_LABEL[s.type],
    acquiredLine(s),
    game && `Game: ${game}`,
    s.price && `${s.price.amount} ${s.price.currency}`,
    s.condition && `Condition: ${s.condition}`,
  ].filter((f): f is string => Boolean(f));
}

/** One short line for a wall tile: where I got it and who we played. */
export function scarfCaption(s: Scarf): string | undefined {
  const parts = [s.acquired?.place, s.match?.opponent && `vs ${s.match.opponent}`].filter(Boolean);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}
