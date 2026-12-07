// Used by the import workflow: turns "ALL" or a list of codes into batches and writes them to $GITHUB_OUTPUT.
// Usage: INPUT="ROU ENG" node pipeline/plan-batches.ts   (INPUT empty or ALL means every association)
import { appendFileSync } from 'node:fs';
import { planBatches } from './lib/batches.ts';
import { readJson } from './lib/json.ts';
import { paths } from './lib/paths.ts';
import type { Association } from './lib/types.ts';

try {
  const known = readJson<Association[]>(paths.associations, []).map((a) => a.code);
  const { codes, batches } = planBatches(known, process.env.INPUT);
  console.log(`${codes.length} associations in ${batches.length} batch(es):\n${batches.join('\n')}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `batches=${JSON.stringify(batches)}\ncodes=${codes.join(' ')}\n`);
} catch (e) {
  console.error(`::error::${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
