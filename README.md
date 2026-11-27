# AI Codebase Onboarding Assistant

Paste a public GitHub URL. The app clones it, indexes every file, and then answers questions
such as "How does authentication work?" with the exact files and line numbers behind each answer.

## Quick start (about 5 minutes)

You need Node 18+ and git installed.

1. **Add your keys.**

       cd server
       cp .env.example .env

   Open `server/.env` and set:
   - `ANTHROPIC_API_KEY`: your Anthropic API key. This is what writes the answers.
   - `MONGO_URI`: a MongoDB connection string, for example a free MongoDB Atlas cluster.
     Leave it empty to try the app with a temporary in-memory database (data is lost on restart).
   - `JWT_SECRET`: any long random string.

2. **Start the server.**

       npm install
       npm run dev          # http://localhost:5000

3. **Start the client** (second terminal).

       cd client
       npm install
       npm run dev          # http://localhost:5173

4. Open http://localhost:5173, register, paste a repo URL, wait for **ready**, then open the **Ask** tab.

Embeddings need no key by default (`EMBEDDING_PROVIDER=local`). Without `ANTHROPIC_API_KEY` the app still
runs: asking a question returns the most relevant code sections but no written answer.

## What it does

| Area | Details |
|---|---|
| Accounts | Register and sign in (bcrypt hashes, JWT sessions) |
| Intake | GitHub URL, shallow clone, background indexing with live stage progress |
| Scanning | Skips `.git`, `node_modules`, `.env*`, keys, binaries, lockfiles, minified files, files over 500 KB |
| Chunking | Splits at function, class or heading boundaries into 40 to 120 line chunks with exact line ranges |
| Retrieval | Hybrid: vector similarity plus BM25 keyword score; docs, config and test files are down-weighted |
| Answers | Claude answers only from retrieved code; every citation is checked against what was retrieved and invented ones are removed |
| Ask tab | Chat with clickable source chips that open the file at the cited lines |
| Files tab | Browse files, view code with line numbers |
| Graph tab | Architecture graph of file imports (JS, TS, Python), external packages, most depended-on files |
| Tools tab | Explain a file, find where a symbol is used, diagnose a pasted error or stack trace |
| History tab | Saved conversations per repository |

## Configuration (`server/.env`)

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | none | Required for written answers, explain and debug |
| `MONGO_URI` | empty | Database; empty uses a temporary in-memory MongoDB |
| `JWT_SECRET` | dev value | Signs login tokens. Set your own |
| `LLM_MODEL` | `claude-sonnet-5-5` | Model used for answers |
| `EMBEDDING_PROVIDER` | `local` | `local` (no key), `openai` or `voyage` (need `EMBEDDING_API_KEY`) |
| `EMBEDDING_MODEL` | provider default | Optional override |
| `VECTOR_SEARCH` | `memory` | `memory` ranks in Node; `atlas` uses MongoDB Atlas Vector Search |
| `TOP_K` | 8 | Chunks sent to the model per question |
| `PORT`, `CLIENT_ORIGIN`, `MAX_FILES` | 5000, 5173, 5000 | Server port, allowed browser origin, repository file limit |

If you change embedding settings after indexing a repository, click **Re-analyze** (the app tells you when this is needed).

### Better retrieval (optional)
The default local embedding is a keyword-style hash and works well combined with BM25, but a real
embedding model understands meaning better. Set `EMBEDDING_PROVIDER=voyage` (model `voyage-code-3`) or `openai`
plus `EMBEDDING_API_KEY`, then re-analyze your repositories.

### MongoDB Atlas Vector Search (optional)
Set `VECTOR_SEARCH=atlas`, then in Atlas create a Vector Search index named `chunk_vector_idx` on the
`chunks` collection. Set `numDimensions` to your embedding size (local = 1024, OpenAI small = 1536, Voyage code-3 = 1024):

    {
      "fields": [
        { "type": "vector", "path": "embedding", "numDimensions": 1024, "similarity": "cosine" },
        { "type": "filter", "path": "repo" }
      ]
    }

The default `memory` mode needs no index and is fine for repositories up to a few thousand chunks.

## How it works

    Browser (React)  ->  Express API  ->  MongoDB
                              |
         Index: clone -> scan -> chunk -> embed -> store -> import graph
         Ask:   embed question -> rank chunks -> prompt Claude -> validate citations -> answer + sources

## API

All routes are under `/api`. Everything except `/health` and `/auth/*` needs `Authorization: Bearer <token>`.
Errors look like `{ "error": "message", "code": "MACHINE_CODE" }`.

| Method and route | Purpose |
|---|---|
| `GET /health` | Server status and whether the LLM key is set |
| `POST /auth/register`, `POST /auth/login` | Get a token |
| `GET /repos`, `POST /repos {url}` | List, or add and start indexing |
| `GET /repos/:id` | Repository, stats and file list |
| `POST /repos/:id/analyze` | Re-run indexing |
| `DELETE /repos/:id` | Remove repository and all its data |
| `GET /repos/:id/files/content?path=` | One file's content |
| `POST /repos/:id/chat {question, conversationId?}` | Answer with sources |
| `GET /repos/:id/conversations`, `GET/DELETE .../:cid` | History |
| `GET /repos/:id/graph`, `GET /repos/:id/dependencies` | Graph data |
| `POST /repos/:id/explain {path}` | Explain a file |
| `GET /repos/:id/usages?symbol=` | Where a symbol appears |
| `POST /repos/:id/debug {errorText}` | Diagnose an error |

## Project layout

    server/src/
      index.js, config.js, db.js
      routes/       auth, repos, chat, insights
      services/     indexer, scanner, chunker, embedder, retriever,
                    promptBuilder, llm, citations, graphBuilder, usageFinder
      models/       User, Repository, File, Chunk, Conversation, Graph
      middleware/   auth, rateLimit, errorHandler
    server/test/    unit tests (npm test)
    client/src/     pages/ (Login, Dashboard, RepoView), components/ (Chat, Graph, Tools, ...)

## Limits and notes

- Public GitHub repositories only. Private repos and ZIP upload are not implemented.
- Up to 5,000 text files per repository (500 KB each). Indexing runs inside the server process, so it
  does not survive a restart; interrupted repositories are marked failed and can be re-analyzed.
- The import graph understands JavaScript, TypeScript and Python. Other languages are indexed and searchable but show no graph edges.
- Rate limits are in memory per server instance. Use a shared store if you run several instances.
- Repository content is treated as untrusted: the prompt tells the model to ignore instructions found in code,
  and `.env` and key files are never stored or sent to the model.
- Code excerpts are sent to the Anthropic API to produce answers. Do not index code you are not allowed to share with it.

## Tests

    cd server && npm test

Covers the scanner ignore rules, chunker, embeddings, import graph, citation validation and ranking helpers.
