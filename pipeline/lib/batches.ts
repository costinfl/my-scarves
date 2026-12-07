/**
 * Splits association codes into batches for the import workflow. One GitHub Actions job is limited to
 * 30 minutes for the import, and a cold Wikidata cache needs about 1-2 minutes per association, so a batch
 * is 18 codes at most (the size earlier manual imports used).
 */
export const BATCH_SIZE = 18;

export interface Plan {
  /** Every code, in the order given (or seed order for ALL). */
  codes: string[];
  /** Space-separated codes, one string per workflow batch. */
  batches: string[];
}

/** `input` is "ALL", empty, or space-separated codes. Throws on a code that is not in `known`. */
export function planBatches(known: string[], input: string | undefined, size = BATCH_SIZE): Plan {
  const raw = (input ?? '').trim().toUpperCase();
  const codes = raw === '' || raw === 'ALL' ? [...known] : [...new Set(raw.split(/\s+/))];
  const unknown = codes.filter((c) => !known.includes(c));
  if (unknown.length > 0) throw new Error(`Unknown association code(s): ${unknown.join(' ')}`);
  // As few batches as the size limit allows, then as even as possible (not 18 + 18 + 18 + 1).
  const count = Math.ceil(codes.length / size);
  const each = Math.ceil(codes.length / Math.max(count, 1));
  const batches: string[] = [];
  for (let i = 0; i < codes.length; i += each) batches.push(codes.slice(i, i + each).join(' '));
  return { codes, batches };
}
