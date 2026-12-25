import type { Request, Response } from 'express';
import { z } from 'zod';
import { authenticateUser } from '../lib/auth';
import { chunkNote, inBatches } from '../lib/chunk';
import { generateEmbeddings } from '../lib/embeddings';
import { deleteNote, listNotes, saveNote } from '../lib/notes-store';
import { replaceChunks } from '../lib/rag-store';
import type { AppKitWithLakebase } from '../lib/types';

const NoteBody = z.object({
  title: z.string().trim().min(1).max(200),
  body: z.string().max(20000),
  tags: z.array(z.string().trim().min(1).max(40)).max(10),
});

export function setupNoteRoutes(appkit: AppKitWithLakebase) {
  async function save(req: Request, res: Response, id: string | null) {
    const userId = authenticateUser(req, res);
    if (!userId) return;
    const parsed = NoteBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'A title is required (max 200 chars, 10 tags, 20,000 chars of body)' });
      return;
    }
    try {
      const tags = [...new Set(parsed.data.tags)];
      const note = await saveNote(appkit, userId, id, { ...parsed.data, tags });
      if (!note) {
        res.status(404).json({ error: 'Note not found' });
        return;
      }
      // Index before answering, so the assistant sees this version on the very next question.
      let indexed = true;
      try {
        const chunks = chunkNote(note.title, note.tags, note.body);
        const embeddings = await inBatches(chunks, generateEmbeddings);
        await replaceChunks(
          appkit,
          note.id,
          chunks.map((content, i) => ({ content, embedding: embeddings[i] }))
        );
      } catch (err) {
        indexed = false;
        console.error('[notes:index]', (err as Error).message);
      }
      res.status(id ? 200 : 201).json({ note, indexed });
    } catch (err) {
      console.error('[notes:save]', (err as Error).message);
      res.status(500).json({ error: 'Failed to save note' });
    }
  }

  const validId = (req: Request, res: Response) => {
    const ok = z.guid().safeParse(req.params.noteId).success;
    if (!ok) res.status(400).json({ error: 'Invalid note id' });
    return ok;
  };

  appkit.server.extend((app) => {
    app.get('/api/notes', async (req, res) => {
      const userId = authenticateUser(req, res);
      if (!userId) return;
      try {
        res.json(await listNotes(appkit, userId));
      } catch (err) {
        console.error('[notes:list]', (err as Error).message);
        res.status(500).json({ error: 'Failed to list notes' });
      }
    });
    app.post('/api/notes', (req, res) => save(req, res, null));
    app.put('/api/notes/:noteId', async (req, res) => {
      if (validId(req, res)) await save(req, res, req.params.noteId);
    });
    app.delete('/api/notes/:noteId', async (req, res) => {
      const userId = authenticateUser(req, res);
      if (!userId || !validId(req, res)) return;
      try {
        const ok = await deleteNote(appkit, userId, req.params.noteId);
        res.status(ok ? 204 : 404).end();
      } catch (err) {
        console.error('[notes:delete]', (err as Error).message);
        res.status(500).json({ error: 'Failed to delete note' });
      }
    });
  });
}
