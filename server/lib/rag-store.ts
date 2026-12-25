// Modified from databricks/app-templates rag-chat: the corpus is the user's own notes.
import type { AppKitWithLakebase } from './types';

// pgvector may live outside `public`, so the type and operator are schema-qualified.
let vectorSchema = 'public';

export async function setupRagTables(appkit: AppKitWithLakebase) {
  try {
    await appkit.lakebase.query('CREATE EXTENSION IF NOT EXISTS vector');
  } catch (err) {
    if ((err as { code?: string }).code !== '42501') throw err;
  }
  const { rows } = await appkit.lakebase.query(
    `SELECT quote_ident(n.nspname) AS schema FROM pg_extension e
     JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'vector'`
  );
  if (rows.length === 0) throw new Error('[rag] pgvector extension is not installed');
  vectorSchema = rows[0].schema as string;
  await appkit.lakebase.query('CREATE SCHEMA IF NOT EXISTS rag');
  await appkit.lakebase.query(`
    CREATE TABLE IF NOT EXISTS rag.chunks (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      note_id UUID NOT NULL REFERENCES notes.notes(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      embedding ${vectorSchema}.vector(1024) NOT NULL
    )
  `);
}

/** Swaps all chunks of one note in a single statement, so readers never see a half-indexed note. */
export async function replaceChunks(
  appkit: AppKitWithLakebase,
  noteId: string,
  chunks: { content: string; embedding: number[] }[]
) {
  await appkit.lakebase.query(
    `WITH old AS (DELETE FROM rag.chunks WHERE note_id = $1)
     INSERT INTO rag.chunks (note_id, content, embedding)
     SELECT $1, c->>'content', (c->>'embedding')::${vectorSchema}.vector
     FROM jsonb_array_elements($2::jsonb) AS c`,
    [noteId, JSON.stringify(chunks)]
  );
}

export async function retrieveSimilar(
  appkit: AppKitWithLakebase,
  userId: string,
  queryEmbedding: number[],
  limit = 5
) {
  const { rows } = await appkit.lakebase.query(
    `SELECT c.content, n.id AS note_id, n.title,
            1 - (c.embedding OPERATOR(${vectorSchema}.<=>) $1::${vectorSchema}.vector) AS similarity
     FROM rag.chunks c JOIN notes.notes n ON n.id = c.note_id
     WHERE n.user_id = $2
     ORDER BY c.embedding OPERATOR(${vectorSchema}.<=>) $1::${vectorSchema}.vector
     LIMIT $3`,
    [JSON.stringify(queryEmbedding), userId, limit]
  );
  return rows as { content: string; note_id: string; title: string; similarity: number }[];
}
