// Adds a club to my "other clubs" list (data/manual/other-clubs.json) and fetches its details.
// Usage: npm run add-club -- "Fleetwood Town" ENG
//        npm run add-club -- "Brescia" ITA --qid Q123456      (when the name matches more than one club)
//        [--note "Hagi played here"] [--list-only]           (list-only: do not fetch details now)
// The name is looked up on Wikidata; the club must be an association football club. It never guesses: when
// more than one club fits it prints them and writes nothing, and I choose by QID.
// This is my own tool, like add-scarf; the import and enrichment pipeline never writes data/manual.
import { parseArgs } from 'node:util';
import { seasonFor } from './lib/clubs.ts';
import { readJson, writeJson } from './lib/json.ts';
import { addOtherClub, checkOtherClubs, describeCandidate, describeClubs, fetchOtherClubs, pickCandidate, searchClubs, type OtherClub } from './lib/other-clubs.ts';
import { paths } from './lib/paths.ts';
import type { Association, Club, Stadium } from './lib/types.ts';
import { isQid } from './lib/wikidata.ts';

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: { qid: { type: 'string' }, note: { type: 'string' }, 'list-only': { type: 'boolean', default: false }, refresh: { type: 'boolean', default: false } },
});
const [name, code] = [positionals[0]?.trim(), positionals[1]?.toUpperCase()];
const associations = readJson<Association[]>(paths.associations, []);
const association = associations.find((a) => a.code === code);
if (!name || !association) {
  console.error(code && !association ? `Unknown association code: ${code}` : 'Usage: npm run add-club -- "Fleetwood Town" ENG [--qid Q...] [--note "..."] [--list-only]');
  process.exit(2);
}
if (opts.qid !== undefined && !isQid(opts.qid)) {
  console.error(`"${opts.qid}" is not a Wikidata QID (like Q1234).`);
  process.exit(2);
}

const candidates = opts.qid ? await describeClubs([opts.qid], { refresh: opts.refresh }) : await searchClubs(name, { refresh: opts.refresh });
const pick = opts.qid ? pickCandidate(candidates, name) : pickCandidate(candidates, name, association.country);
if (pick.status !== 'found') {
  console.error(
    pick.status === 'none'
      ? `No association football club on Wikidata matches "${name}"${opts.qid ? ` with QID ${opts.qid}` : ''}. Nothing written.`
      : `More than one club fits "${name}". Nothing written. Run again with --qid:\n${pick.candidates.map((c) => `  ${describeCandidate(c)}`).join('\n')}`,
  );
  process.exit(3);
}

const entry: OtherClub = { qid: pick.candidate.qid, name: pick.candidate.label, association: association.code, ...(opts.note ? { note: opts.note } : {}) };
const before = readJson<OtherClub[]>(paths.otherClubs, []);
const previous = before.find((c) => c.qid === entry.qid);
const list = addOtherClub(before, { ...previous, ...entry });
const problems = checkOtherClubs(list, associations);
if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(2);
}
writeJson(paths.otherClubs, list);
console.log(`${previous ? 'Updated' : 'Added'}: ${describeCandidate(pick.candidate)} -> ${association.name} (data/manual/other-clubs.json)`);

if (!opts['list-only']) {
  const result = await fetchOtherClubs([entry], { clubs: readJson<Club[]>(paths.clubs, []), stadiums: readJson<Stadium[]>(paths.stadiums, []) }, seasonFor(new Date()), { refresh: opts.refresh });
  writeJson(paths.clubs, result.clubs);
  writeJson(paths.stadiums, result.stadiums);
  const club = result.clubs.find((c) => c.qid === entry.qid);
  console.log(club ? `Details: ${club.stadiumIds.length} venue(s), ${club.officialWebsite ?? 'no website'}, ${club.logoFile ? 'logo' : 'no logo'}.` : 'No details found on Wikidata yet.');
  console.log(`Next: npm run enrich -- ${association.code}   (logo, colours, blurb, address), then npm run catalog.`);
}
