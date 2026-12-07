// Fetches the details of the clubs in data/manual/other-clubs.json into data/generated/ (clubs.json, stadiums.json).
// Usage: npm run other-clubs [-- ENG ROU ...] [--refresh]     (no codes = every listed club)
// Reads my list and never writes to it; safe to run in the season refresh and on demand.
import { parseArgs } from 'node:util';
import { seasonFor } from './lib/clubs.ts';
import { readJson, writeJson } from './lib/json.ts';
import { checkOtherClubs, fetchOtherClubs, type OtherClub } from './lib/other-clubs.ts';
import { paths } from './lib/paths.ts';
import type { Association, Club, Stadium } from './lib/types.ts';

const { values: opts, positionals } = parseArgs({ allowPositionals: true, options: { refresh: { type: 'boolean', default: false } } });
const codes = positionals.map((c) => c.toUpperCase());

const list = readJson<OtherClub[]>(paths.otherClubs, []);
const problems = checkOtherClubs(list, readJson<Association[]>(paths.associations, []));
if (problems.length > 0) {
  console.error(`data/manual/other-clubs.json has problems:\n${problems.map((p) => `  ${p}`).join('\n')}`);
  process.exit(2);
}
const chosen = list.filter((c) => codes.length === 0 || codes.includes(c.association));
if (chosen.length === 0) {
  console.log('No other clubs listed for these associations.');
  process.exit(0);
}

const result = await fetchOtherClubs(chosen, { clubs: readJson<Club[]>(paths.clubs, []), stadiums: readJson<Stadium[]>(paths.stadiums, []) }, seasonFor(new Date()), { refresh: opts.refresh });
writeJson(paths.clubs, result.clubs);
writeJson(paths.stadiums, result.stadiums);
console.log(`Other clubs: ${chosen.length - result.missing.length} of ${chosen.length} fetched.`);
for (const m of result.missing) console.warn(`  ${m.association} ${m.name} (${m.qid}): Wikidata has no usable record (not an association football club, or no label)`);
console.log('Run "npm run enrich -- <codes>" to add logos, colours, blurbs and addresses.');
