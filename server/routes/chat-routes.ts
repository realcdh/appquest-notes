// Modified from databricks/app-templates rag-chat: answers from the user's own notes.
import { streamText, createUIMessageStream, pipeUIMessageStreamToResponse } from 'ai';
import { z } from 'zod';
import { generateEmbeddings } from '../lib/embeddings';
import { retrieveSimilar } from '../lib/rag-store';
import { getChatForUser, appendMessage } from '../lib/chat-store';
import { authenticateUser } from '../lib/auth';
import { modelServing } from '../lib/model-serving';
import type { AppKitWithLakebase } from '../lib/types';

interface RagSource {
  index: number;
  content: string;
  similarity: number;
  noteId: string;
  title: string;
}

const MAX_HISTORY_MESSAGES = 200;
const MAX_TEXT_LENGTH = 20000;

// Clients may only send user/assistant turns; system prompts are added server-side.
// Assistant messages echo back non-text parts (data-sources, step-start), so parts stay loose.
// History is trimmed rather than rejected so long chats can continue.
const ChatRequest = z.object({
  chatId: z.guid(),
  messages: z
    .array(
      z.looseObject({
        role: z.enum(['user', 'assistant']),
        parts: z.array(z.looseObject({ type: z.string().max(100), text: z.string().optional() })).max(100),
      })
    )
    .min(1),
});

const SYSTEM_PROMPT = `You are the assistant of a personal notes app. Answer only from the numbered notes below and cite them like [1].
If the notes do not contain the answer, say so. Answer in the language of the question.`;

export function setupChatRoutes(appkit: AppKitWithLakebase) {
  appkit.server.extend((app) => {
    app.post('/api/chat', async (req, res) => {
      const userId = authenticateUser(req, res);
      if (!userId) return;

      const parsed = ChatRequest.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid chat request' });
        return;
      }
      const { chatId } = parsed.data;
      // The last user message is stored, so its text parts together must fit the limit.
      const lastUserRequestMsg = parsed.data.messages.filter((m) => m.role === 'user').pop();
      const lastUserTextLength = (lastUserRequestMsg?.parts ?? [])
        .filter((p) => p.type === 'text')
        .reduce((total, p) => total + (p.text?.length ?? 0), 0);
      if (lastUserTextLength > MAX_TEXT_LENGTH) {
        res.status(400).json({ error: 'Message too long' });
        return;
      }
      const messages = parsed.data.messages.slice(-MAX_HISTORY_MESSAGES);

      const coreMessages = messages.map((m) => ({
        role: m.role,
        content: m.parts
          .filter((p) => p.type === 'text')
          .map((p) => (p.text ?? '').slice(0, MAX_TEXT_LENGTH))
          .join(''),
      }));

      try {
        const chat = await getChatForUser(appkit, chatId, userId);
        if (!chat) {
          res.status(404).json({ error: 'Chat not found' });
          return;
        }

        const lastUserMsg = coreMessages.filter((m) => m.role === 'user').pop();
        if (lastUserMsg) {
          await appendMessage(appkit, { chatId, userId, role: 'user', content: lastUserMsg.content });
        }

        // Single retrieval pass, reused for the system prompt and the sources shown in the UI.
        let sources: RagSource[] = [];
        if (lastUserMsg) {
          const [embedding] = await generateEmbeddings([lastUserMsg.content]);
          const similar = await retrieveSimilar(appkit, userId, embedding, 5);
          sources = similar.map((d, i) => ({
            index: i + 1,
            content: d.content,
            similarity: d.similarity,
            noteId: d.note_id,
            title: d.title,
          }));
        }
        const context = sources.map((d) => `[${d.index}] ${d.content}`).join('\n\n') || '(no notes yet)';
        const system = `${SYSTEM_PROMPT}\n\n${context}`;

        const endpoint = process.env.DATABRICKS_ENDPOINT || 'databricks-meta-llama-3-3-70b-instruct';
        const serving = await modelServing();

        const stream = createUIMessageStream({
          execute: ({ writer }) => {
            if (sources.length > 0) {
              writer.write({ type: 'data-sources', data: sources, transient: false });
            }
            const result = streamText({
              model: serving.chat(endpoint),
              system,
              messages: coreMessages,
              maxOutputTokens: 1000,
              onFinish: async ({ text }) => {
                await appendMessage(appkit, { chatId, userId, role: 'assistant', content: text });
              },
            });
            writer.merge(result.toUIMessageStream());
          },
        });

        void pipeUIMessageStreamToResponse({ stream, response: res });
      } catch (err) {
        console.error('[chat]', (err as Error).message);
        if (!res.headersSent) res.status(502).json({ error: 'Chat request failed' });
      }
    });
  });
}
