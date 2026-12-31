# Write-up — GoStudio Creative Agent

## The user problems I focused on

1. **"I don't know which model or settings to pick."** Most AI media tools expose models,
   samplers and aspect-ratio grids before the user has made anything. A creative *agent*
   should invert that: the user describes a goal in plain language, and the agent plans,
   picks tools, and asks a question only when something is genuinely ambiguous. That is
   why the centre of this app is a chat with visible progress and question cards, not a
   control panel.
2. **"Generation takes time and I can't tell if it's stuck."** Image and especially video
   generation is slow. Silence reads as failure. The UI therefore streams every agent
   snapshot and renders a live progress card (queued → planning → generating → waiting
   for your answer), with a Stop button that actually cancels server-side.
3. **"I want to edit *my* photo, and then tweak the result."** Creation is iterative.
   Users can attach a photo/video/URL, continue the same conversation with follow-ups
   ("make it sunset"), or pin a generated result as the reference for the next edit.
4. **"Where did my earlier creation go?"** Past conversations — messages, media and the
   fal conversation context — are listed in a history sidebar and reopen exactly where
   the user left them.

## Features chosen for Version 1, and why

- **Streaming chat + media cards + progress** — the core loop the brief demands, and the
  thing a first-time user judges in the first 30 seconds.
- **Questions & approvals UI** — this is what makes it *agentic* rather than a prompt box
  with a spinner; it is also the feature most prototypes skip, so it differentiates.
- **Attachments (upload + URL)** — editing your own media is half of real creative work.
- **History in localStorage** — returning to past work matters; accounts can wait.
- **Cancel / resume / retry + demo mode** — graceful failure is part of the product:
  a reviewer with no fal credit can still exercise every screen, clearly labelled.

## Left for Version 2 (priority order)

Login + server-side history (creations should follow the user); model selection for power
users; saved skills/recipes for one-click repeat workflows; cost display with
confirm-before-generating (video is expensive — trust matters); sharing/export links;
dedicated audio/3D viewers; richer OpenUI question forms.

## What I learned

- **The alpha SDK's snapshot model shapes the whole UI.** `agent.stream()` yields complete
  response snapshots, not token deltas — so state is *replaced*, not appended, and
  questions, operations and artifacts all arrive inside the same snapshot. Designing
  around that (one normalisation layer, one message component) kept the client simple.
- **Defensive parsing is cheap insurance with alpha APIs.** Reading every SDK field
  through guards in `lib/normalize.ts` means a renamed field costs a one-file fix, not a
  broken chat.
- **Scoping is a feature.** Cutting login, models and skills is what bought the time to
  make questions/approvals, cancellation, resume and demo mode actually work end to end —
  and a working core loop is what users (and reviewers) remember.
