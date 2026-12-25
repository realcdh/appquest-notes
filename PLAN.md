# Plan

Base: `rag-chat` AppKit template (Lakebase + pgvector + streaming chat).

| Step | Change | State |
|---|---|---|
| 1 | Notes table and API, per user | done |
| 2 | Markdown editor and preview | done |
| 3 | Tags: create, attach, filter | done |
| 4 | RAG over notes: re-index on save, cascade on delete, cited answers | done |
| 5 | Search and Markdown export | done |

Template changes: seed corpus and AI Gateway path removed (Model Serving
endpoints used directly), chat page replaced by a side panel next to the editor.
