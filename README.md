# GoStudio Creative Agent

An AI creative agent chat app built on the **fal Agent SDK** (`@fal-ai/client@1.11.0-alpha.4`),
in the spirit of fal.ai/agent and pollo.ai/agent. Describe what you want; the agent plans the
work, asks questions when something is unclear, runs image/video generation, and shows the
results in the thread. Attach your own photo/video/URL to edit it, refine results with
follow-ups, and return to past conversations from the history sidebar.

Built for the GoStudio.ai Product Engineering Intern assignment.

## Version 1 — what ships live

1. **Chat thread with streaming agent replies** — a server route proxies `agent.stream()`
   to the browser as Server-Sent Events; `FAL_KEY` never reaches the browser.
2. **Media cards + live progress** — generated images, a video player, audio playback and
   download/open links, plus a progress card driven by the snapshot `phase` and
   `operations` (queued → running → waiting for input → finished).
3. **Attach media** — upload an image/video/audio file (uploaded to fal storage server-side)
   or paste a media URL; sent to the agent as `input_image` / `input_file` for editing.
4. **Agent questions & approvals** — when the agent pauses (`waiting_for_input`), its
   clarification questions (options + optional free text) and approve/reject requests are
   rendered as forms and answered via `responses.answer()`, then streaming resumes.
5. **Conversation history** — list, reopen, start new and delete conversations, persisted
   in `localStorage` (messages, media URLs, fal `conversation_id`, response ids).
6. **Follow-up refinement** — follow-ups continue the same fal conversation ("make it
   sunset"), and any generated artifact can be pinned as a reference (`fal.input_artifact`)
   for the next edit.
7. **Graceful failure** — no key configured → clear setup banner + clearly-labelled demo
   mode that simulates responses so the UI can be reviewed without credit (auto-off when a
   key is present); errors show a retry; running tasks can be cancelled
   (`responses.cancel()`); an interrupted stream can be resumed (`responses.stream()`).
8. **First-run UX** — example prompt chips (image, video, questions, edit), empty state,
   mobile-responsive layout with a collapsible history drawer.

## Version 2 — what I would pick up next (priority order)

1. **Login + server-side history** — creations should follow the user across devices, not
   live in one browser's localStorage.
2. **Model selection** — power users care which image/video model runs; the SDK exposes
   model/settings APIs for this.
3. **Saved skills / recipes** — one-click reusable workflows ("product photo → reel") are
   the fastest path to repeat value.
4. **Cost display + confirm-before-generating** — video is expensive; showing estimated
   cost builds trust (the SDK returns usage/cost data).
5. **Sharing / export** — public links and one-click download of a whole conversation.
6. **Dedicated audio & 3D UI** — waveforms and a 3D viewer instead of generic file cards.
7. **OpenUI forms** — richer agent questions than option lists (sliders, colour pickers).

## Setup

Requirements: **Node.js 22.22+** and npm.

```bash
git clone <this-repo-url>
cd gostudio-creative-agent
npm install
cp .env.example .env.local   # then add your FAL_KEY (see below)
npm run dev                  # http://localhost:3000
```

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `FAL_KEY` | For real generation | fal API key with the **AGENT** preset (create one at https://fal.ai/dashboard/keys and add a small amount of credit). Server-side only — never prefix with `NEXT_PUBLIC_`, never commit it. |

Without `FAL_KEY` the app still runs in **demo mode**: the banner says so, responses are
simulated locally, and no credit is spent. This is deliberate, so anyone can review the
full UI (including the questions flow — try the "Ask me style options…" example) before
adding a key.

### Run / build

```bash
npm run dev         # development server
npm run build       # production build
npm run start       # serve the production build
npm run typecheck   # TypeScript check
```

## How it works

```
Browser (app/page.tsx)
  │  POST /api/agent/stream   { prompt, conversationId, attachments, referenceArtifactId }
  │  POST /api/agent/answer   { responseId, inputRequestId, answer }
  │  POST /api/agent/cancel   { responseId }
  │  POST /api/agent/resume   { responseId }
  │  POST /api/upload         multipart file -> fal storage URL
  ▼
Next.js route handlers (app/api/**, Node runtime, FAL_KEY stays here)
  │  agent.stream({ conversation?, input: [{ role: "user", content: [...] }],
  │                 fal: { on_ambiguity: "ask" } })
  │  responses.answer() -> responses.stream()   (questions / approvals)
  │  responses.cancel() / responses.stream()    (cancel / resume)
  ▼
fal Agent SDK  (@fal-ai/client, createFalClient().agent)
```

Key design decisions:

- **Snapshots, not deltas.** `agent.stream()` yields *complete* response snapshots, so the
  UI replaces the assistant message state on every event instead of appending tokens.
- **Normalisation layer (`lib/normalize.ts`).** The SDK is alpha; the browser only ever
  sees a small stable shape (`lib/types.ts`). All raw SDK fields are read defensively, so
  an alpha rename degrades to "less UI" instead of a crash, and only one file changes.
- **SSE over fetch.** `EventSource` cannot POST a JSON body, so the browser reads the
  `text/event-stream` response with `fetch` + `ReadableStream`.
- **localStorage history.** No accounts in V1 (see trade-offs); the fal `conversation_id`
  is persisted so follow-ups keep full agent context across reloads.
- **Demo mode is a first-class path**, not a mock hidden in the UI: `lib/demo.ts` emits the
  same snapshot sequence as the real SDK, flagged `demo: true`.

## Project structure

```
app/
  page.tsx                 chat UI, history, composer, SSE client
  components/MediaCard.tsx image/video/audio cards, download, "Refine this"
  components/PendingInput.tsx  clarification questions + approval forms
  api/agent/stream|answer|cancel|resume/route.ts   fal agent proxy routes
  api/upload/route.ts      attachment upload to fal storage
  api/health/route.ts      tells the UI whether demo mode is on (never the key)
lib/
  types.ts                 stable UI-facing types
  normalize.ts             defensive SDK-snapshot -> UI-shape conversion
  fal.ts                   server-only fal client + configured check
  demo.ts                  simulated agent for key-less review
  sse.ts                   async generator -> SSE response helper
```

See **WRITEUP.md** for the one-page product write-up and **EXPLAIN.md** for a code
walkthrough (architecture, request lifecycle, and likely review questions).

## Trade-offs

- **Depth over breadth:** the core loop (prompt → progress → media → refine) plus
  questions/approvals and history, done well, instead of login/models/skills done thinly.
- **localStorage over a database:** zero setup for reviewers and no auth surface to secure
  in a 1–2 day build; the cost is single-device history (first V2 item).
- **Plain CSS over a component library:** full control of the look, no dependency risk,
  and every style is explainable in review.
- **Demo mode over a hard failure:** a reviewer without fal credit can still evaluate the
  whole product; it is labelled everywhere so it can never be mistaken for real output.
