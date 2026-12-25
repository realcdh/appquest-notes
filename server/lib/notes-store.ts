import type { AppKitWithLakebase } from './types';

export interface Note {
  id: string;
  title: string;
  body: string;
  tags: string[];
  updated_at: string;
}

const COLUMNS = 'id, title, body, tags, updated_at';

export async function setupNoteTables(appkit: AppKitWithLakebase) {
  await appkit.lakebase.query('CREATE SCHEMA IF NOT EXISTS notes');
  await appkit.lakebase.query(`
    CREATE TABLE IF NOT EXISTS notes.notes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL DEFAULT '',
      tags TEXT[] NOT NULL DEFAULT '{}',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

export async function listNotes(appkit: AppKitWithLakebase, userId: string) {
  const { rows } = await appkit.lakebase.query(
    `SELECT ${COLUMNS} FROM notes.notes WHERE user_id = $1 ORDER BY updated_at DESC`,
    [userId]
  );
  return rows;
}

/** Inserts when `id` is null, otherwise updates the caller's own note. Returns null if not found. */
export async function saveNote(
  appkit: AppKitWithLakebase,
  userId: string,
  id: string | null,
  note: { title: string; body: string; tags: string[] }
) {
  const params = [userId, note.title, note.body, note.tags];
  const { rows } = await appkit.lakebase.query(
    id
      ? `UPDATE notes.notes SET title = $2, body = $3, tags = $4, updated_at = NOW()
         WHERE user_id = $1 AND id = $5 RETURNING ${COLUMNS}`
      : `INSERT INTO notes.notes (user_id, title, body, tags) VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
    id ? [...params, id] : params
  );
  return (rows[0] as unknown as Note | undefined) ?? null;
}

export async function deleteNote(appkit: AppKitWithLakebase, userId: string, id: string) {
  const { rows } = await appkit.lakebase.query('DELETE FROM notes.notes WHERE user_id = $1 AND id = $2 RETURNING id', [
    userId,
    id,
  ]);
  return rows.length > 0;
}
