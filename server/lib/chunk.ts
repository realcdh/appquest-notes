const MAX_CHUNK = 1000;
const BATCH = 16;

/**
 * Splits a note on blank lines (hard-splitting oversized paragraphs) into chunks.
 * Each chunk repeats the title and tags so retrieval can match on them.
 */
export function chunkNote(title: string, tags: string[], body: string): string[] {
  const header = `Title: ${title}\nTags: ${tags.join(', ') || '(none)'}\n\n`;
  const pieces = body.split(/\n\s*\n/).flatMap((p) => p.match(new RegExp(`[\\s\\S]{1,${MAX_CHUNK}}`, 'g')) ?? []);
  const chunks: string[] = [];
  let current = '';
  for (const piece of pieces) {
    if (current && current.length + piece.length > MAX_CHUNK) {
      chunks.push(header + current);
      current = '';
    }
    current += (current ? '\n\n' : '') + piece;
  }
  chunks.push(header + current);
  return chunks;
}

export async function inBatches<T, R>(items: T[], run: (batch: T[]) => Promise<R[]>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += BATCH) out.push(...(await run(items.slice(i, i + BATCH))));
  return out;
}
