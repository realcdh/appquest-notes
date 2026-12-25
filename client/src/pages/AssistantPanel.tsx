// Modified from databricks/app-templates rag-chat ChatPage: a side panel that cites the user's notes.
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Textarea } from '@databricks/appkit-ui/react';
import { Markdown } from '../lib/Markdown';

const MAX_INPUT_LENGTH = 10000;
const MAX_HISTORY_MESSAGES = 200;

interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

interface ChatMessage {
  id: string;
  chat_id: string;
  role: string;
  content: string;
  created_at: string;
}

interface RagSource {
  index: number;
  content: string;
  similarity: number;
  noteId: string;
  title: string;
}

// One panel per page, so the active chat id lives at module level for the transport to read.
const activeChat: { id: string | null } = { id: null };

function createTransport() {
  return new DefaultChatTransport({
    api: '/api/chat',
    body: () => (activeChat.id ? { chatId: activeChat.id } : {}),
    headers: { 'Content-Type': 'application/json' },
    // The server only reads text parts of the last MAX_HISTORY_MESSAGES turns; sending
    // less keeps long chats under the server's JSON body limit.
    prepareSendMessagesRequest: ({ messages, body }) => ({
      body: {
        ...body,
        messages: messages.slice(-MAX_HISTORY_MESSAGES).map((m) => ({
          ...m,
          parts: m.parts.filter((p) => p.type === 'text'),
        })),
      },
    }),
  });
}

// Pull RAG sources out of any `data-sources` part the server attached to this
// assistant message. The server writes it via createUIMessageStream before the
// text tokens, so it's available as soon as the assistant message exists.
function extractSources(message: { parts?: unknown[] }): RagSource[] {
  return (message.parts ?? [])
    .filter((p): p is { type: string; data: RagSource[] } => {
      if (typeof p !== 'object' || p === null) return false;
      const part = p as { type?: unknown };
      return part.type === 'data-sources';
    })
    .flatMap((p) => p.data);
}

export function AssistantPanel({ onOpenNote }: { onOpenNote: (noteId: string) => void }) {
  const [transport] = useState(createTransport);
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [chatId, setChatId] = useState('');
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const { messages, setMessages, sendMessage, status, error } = useChat({ transport });
  const busy = status === 'submitted' || status === 'streaming';

  const loadChats = useCallback(async () => {
    const res = await fetch('/api/chats');
    if (res.ok) setChats((await res.json()) as ChatSession[]);
  }, []);

  useEffect(() => {
    activeChat.id = null;
    void fetch('/api/chats')
      .then((res) => (res.ok ? (res.json() as Promise<ChatSession[]>) : []))
      .then(setChats);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  const selectChat = async (id: string) => {
    setChatId(id);
    activeChat.id = id || null;
    setMessages([]);
    if (!id) return;
    const res = await fetch(`/api/chats/${id}/messages`);
    if (!res.ok || activeChat.id !== id) return;
    const saved = (await res.json()) as ChatMessage[];
    setMessages(
      saved.map((m) => ({
        id: m.id,
        role: m.role as 'user' | 'assistant',
        parts: [{ type: 'text' as const, text: m.content }],
      }))
    );
  };

  const submit = async () => {
    const text = input.trim();
    if (!text || busy) return;
    if (!activeChat.id) {
      const res = await fetch('/api/chats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: text.slice(0, 80) }),
      });
      if (!res.ok) return;
      const chat = (await res.json()) as ChatSession;
      activeChat.id = chat.id;
      setChatId(chat.id);
    }
    setInput('');
    await sendMessage({ text });
    void loadChats();
  };

  return (
    <section className="flex h-96 shrink-0 flex-col border-t p-3 lg:h-auto lg:w-96 lg:border-t-0 lg:border-l">
      <h2 className="text-sm font-semibold">Ask your notes</h2>
      <select
        className="my-2 rounded-md border bg-background p-2 text-sm"
        aria-label="Chat history"
        value={chatId}
        disabled={busy}
        onChange={(e) => void selectChat(e.target.value)}
      >
        <option value="">New chat</option>
        {chats.map((chat) => (
          <option key={chat.id} value={chat.id}>
            {chat.title}
          </option>
        ))}
      </select>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
        {messages.length === 0 && (
          <p className="text-sm text-muted-foreground">Answers come from your saved notes and cite them.</p>
        )}
        {messages.map((message) => (
          <div key={message.id} className="space-y-1">
            <p className="text-xs font-semibold uppercase text-muted-foreground">
              {message.role === 'user' ? 'You' : 'Assistant'}
            </p>
            <Markdown text={message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('')} />
            {extractSources(message).length > 0 && (
              <div className="flex flex-wrap gap-1">
                {extractSources(message).map((source) => (
                  <button
                    key={source.index}
                    className="rounded border px-2 py-1 text-xs hover:bg-muted"
                    title={source.content}
                    onClick={() => onOpenNote(source.noteId)}
                  >
                    [{source.index}] {source.title} · {(Number(source.similarity) * 100).toFixed(0)}%
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {error && <p className="text-sm text-destructive">The assistant request failed. Try again.</p>}
        <div ref={endRef} />
      </div>
      <form
        className="mt-2 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <Textarea
          className="max-h-32 min-h-10 resize-none"
          rows={1}
          value={input}
          maxLength={MAX_INPUT_LENGTH}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder="Ask about your notes..."
          aria-label="Question"
        />
        <Button type="submit" disabled={busy || !input.trim()}>
          {busy ? '...' : 'Send'}
        </Button>
      </form>
    </section>
  );
}
