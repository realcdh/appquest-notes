# Lake Notes

Markdown notes with tags and an assistant that answers from your own notes.
Built on Databricks Apps (AppKit), Lakebase Postgres with pgvector, and
Databricks Model Serving.

## Features

1. Markdown editor with preview
2. Tags: create, attach, filter
3. RAG assistant: each save re-indexes the note, so the next answer uses it; answers cite the source notes
4. Search and Markdown export

## How it works

- `notes.notes` holds notes (tags as `TEXT[]`), scoped to the signed-in user
- On save the note is chunked, embedded and written to `rag.chunks` (`vector(1024)`)
- A question is embedded, the closest chunks of that user's notes are retrieved, and a chat model answers with `[n]` citations
- Deleting a note removes its chunks (`ON DELETE CASCADE`)

## Run

Needs the Databricks CLI (authenticated) and a Lakebase project.

```bash
npm install
cp .env.example .env   # fill in your values
npm run dev
```

Deploy:

```bash
export BUNDLE_VAR_postgres_branch=projects/<project>/branches/production
export BUNDLE_VAR_postgres_database=<database resource name>
npm run deploy
```

Models are set in `app.yaml` (chat: Llama 3.3 70B Instruct, embeddings: Qwen3 Embedding 0.6B).

## License

Original code: MIT (`LICENSE`). Template files: Databricks License (`LICENSE-DATABRICKS`, `NOTICE`).
