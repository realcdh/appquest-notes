import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Input, Textarea } from '@databricks/appkit-ui/react';
import { Download, FilePlus, Plus, Trash2, X } from 'lucide-react';
import { Markdown } from '../lib/Markdown';
import { AssistantPanel } from './AssistantPanel';

interface Note {
  id: string;
  title: string;
  body: string;
  tags: string[];
}

interface Draft {
  id: string | null;
  title: string;
  body: string;
  tags: string[];
}

const EMPTY: Draft = { id: null, title: '', body: '', tags: [] };

function download(note: Draft) {
  const url = URL.createObjectURL(new Blob([`# ${note.title}\n\n${note.body}\n`], { type: 'text/markdown' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${note.title.replace(/[\\/:*?"<>|]+/g, '_') || 'note'}.md`;
  link.click();
  URL.revokeObjectURL(url);
}

export function NotesPage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [newTag, setNewTag] = useState('');

  const loadNotes = useCallback(
    () =>
      fetch('/api/notes').then(async (res) => {
        if (res.ok) setNotes((await res.json()) as Note[]);
        else setStatus('Could not load notes');
      }),
    []
  );

  useEffect(() => {
    void loadNotes();
  }, [loadNotes]);

  const allTags = [...new Set(notes.flatMap((n) => n.tags))].sort();
  const needle = search.trim().toLowerCase();
  const visible = notes.filter(
    (n) =>
      (!tagFilter || n.tags.includes(tagFilter)) &&
      (!needle || `${n.title}\n${n.body}`.toLowerCase().includes(needle))
  );

  const edit = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
    setStatus('');
  };

  const open = (next: Draft) => {
    if (dirty && !window.confirm('Discard unsaved changes?')) return;
    setDraft(next);
    setDirty(false);
    setStatus('');
  };

  const addTag = (tag: string) => {
    const clean = tag.trim();
    if (clean && !draft.tags.includes(clean)) edit({ tags: [...draft.tags, clean] });
    setNewTag('');
  };

  const save = async () => {
    if (saving || !draft.title.trim()) return;
    setSaving(true);
    setStatus('Saving and indexing...');
    const sent = draft;
    const res = await fetch(sent.id ? `/api/notes/${sent.id}` : '/api/notes', {
      method: sent.id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: sent.title, body: sent.body, tags: sent.tags }),
    });
    setSaving(false);
    if (!res.ok) {
      setStatus(((await res.json().catch(() => ({}))) as { error?: string }).error ?? 'Save failed');
      return;
    }
    const { note, indexed } = (await res.json()) as { note: Note; indexed: boolean };
    // Keep anything typed while the request was in flight.
    setDraft((current) => {
      if (current !== sent) return { ...current, id: note.id };
      setDirty(false);
      return note;
    });
    setStatus(indexed ? 'Saved. The assistant can use this note now.' : 'Saved, but indexing failed. Save again.');
    void loadNotes();
  };

  const remove = async () => {
    if (!draft.id || !window.confirm(`Delete "${draft.title}"? This cannot be undone.`)) return;
    const res = await fetch(`/api/notes/${draft.id}`, { method: 'DELETE' });
    if (!res.ok) return setStatus('Delete failed');
    setDraft(EMPTY);
    setDirty(false);
    void loadNotes();
  };

  const openById = (id: string) => {
    const note = notes.find((n) => n.id === id);
    if (note) open(note);
  };

  return (
    <div
      className="flex h-screen flex-col bg-background text-foreground lg:flex-row"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === 's') {
          e.preventDefault();
          void save();
        }
      }}
    >
      <aside className="flex max-h-56 shrink-0 flex-col gap-2 border-b p-3 lg:max-h-none lg:w-64 lg:border-r lg:border-b-0">
        <h1 className="text-base font-semibold">Lake Notes</h1>
        <Button className="justify-start gap-2" variant="outline" onClick={() => open(EMPTY)}>
          <FilePlus className="h-4 w-4" />
          New note
        </Button>
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search notes..."
          aria-label="Search notes"
        />
        {allTags.length > 0 && (
          <div className="flex flex-wrap gap-1" aria-label="Filter by tag">
            {allTags.map((tag) => (
              <button key={tag} onClick={() => setTagFilter(tagFilter === tag ? null : tag)}>
                <Badge variant={tagFilter === tag ? 'default' : 'outline'}>{tag}</Badge>
              </button>
            ))}
          </div>
        )}
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto">
          {visible.map((note) => (
            <li key={note.id}>
              <button
                className={`w-full rounded-md px-2 py-2 text-left text-sm hover:bg-muted ${
                  draft.id === note.id ? 'bg-muted font-medium' : ''
                }`}
                onClick={() => open(note)}
              >
                <span className="block truncate">{note.title}</span>
                <span className="block truncate text-xs text-muted-foreground">{note.tags.join(' · ')}</span>
              </button>
            </li>
          ))}
          {visible.length === 0 && <li className="px-2 py-4 text-xs text-muted-foreground">No notes</li>}
        </ul>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="min-w-48 flex-1 font-medium"
            value={draft.title}
            maxLength={200}
            onChange={(e) => edit({ title: e.target.value })}
            placeholder="Note title"
            aria-label="Note title"
          />
          <Button onClick={() => void save()} disabled={saving || !draft.title.trim() || !dirty}>
            Save
          </Button>
          <Button variant="outline" size="sm" aria-label="Export markdown" onClick={() => download(draft)}>
            <Download className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" aria-label="Delete note" disabled={!draft.id} onClick={() => void remove()}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {draft.tags.map((tag) => (
            <Badge key={tag} className="gap-1">
              {tag}
              <button aria-label={`Remove tag ${tag}`} onClick={() => edit({ tags: draft.tags.filter((t) => t !== tag) })}>
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              addTag(newTag);
            }}
          >
            <Input
              className="h-7 w-32"
              value={newTag}
              maxLength={40}
              onChange={(e) => setNewTag(e.target.value)}
              placeholder="New tag"
              aria-label="New tag"
            />
            <Button type="submit" variant="ghost" size="sm" aria-label="Add tag">
              <Plus className="h-4 w-4" />
            </Button>
          </form>
          {allTags
            .filter((t) => !draft.tags.includes(t))
            .map((tag) => (
              <button key={tag} onClick={() => addTag(tag)} title="Attach existing tag">
                <Badge variant="outline">+ {tag}</Badge>
              </button>
            ))}
        </div>
        <p className="h-4 text-xs text-muted-foreground" role="status">
          {status || (dirty ? 'Unsaved changes' : '')}
        </p>
        <div className="grid min-h-0 flex-1 grid-rows-2 gap-2 md:grid-cols-2 md:grid-rows-1">
          <Textarea
            className="h-full resize-none overflow-y-auto font-mono text-sm"
            value={draft.body}
            maxLength={20000}
            onChange={(e) => edit({ body: e.target.value })}
            placeholder="Write in Markdown..."
            aria-label="Markdown editor"
          />
          <div className="min-h-0 overflow-y-auto rounded-md border p-3" aria-label="Preview">
            <Markdown text={draft.body || '*Preview*'} />
          </div>
        </div>
      </main>

      <AssistantPanel onOpenNote={openById} />
    </div>
  );
}
