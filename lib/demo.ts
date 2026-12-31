import type { AgentSnapshot, ServerEvent, StreamRequest } from "./types";

/**
 * DEMO MODE — used only when FAL_KEY is not configured.
 *
 * It simulates the exact snapshot sequence the real fal Agent SDK yields
 * (queued -> running with an operation -> optionally waiting_for_input ->
 * finished with artifacts) so the whole UI can be reviewed and demoed
 * without fal credit. Every snapshot is flagged `demo: true` and the UI
 * shows a permanent "Demo mode" banner. As soon as FAL_KEY is set, this
 * code path is never used.
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const uid = () => Math.random().toString(36).slice(2, 10);

function demoImageDataUri(prompt: string): string {
  const label = prompt.slice(0, 60).replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#7c3aed"/><stop offset="0.55" stop-color="#db2777"/>
    <stop offset="1" stop-color="#f59e0b"/></linearGradient></defs>
  <rect width="1024" height="1024" fill="url(#g)"/>
  <circle cx="760" cy="280" r="150" fill="#ffffff" opacity="0.35"/>
  <path d="M0 820 L340 520 L560 720 L760 540 L1024 780 L1024 1024 L0 1024 Z" fill="#111827" opacity="0.55"/>
  <text x="64" y="120" font-family="sans-serif" font-size="44" font-weight="700" fill="#ffffff">DEMO IMAGE</text>
  <text x="64" y="180" font-family="sans-serif" font-size="30" fill="#ffffff" opacity="0.9">${label}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const DEMO_VIDEO =
  "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";

function base(id: string, conversationId: string): AgentSnapshot {
  return {
    id,
    status: "in_progress",
    phase: "running",
    conversationId,
    sequenceNumber: 0,
    text: "",
    artifacts: [],
    operations: [],
    pendingInputs: [],
    error: null,
    demo: true,
  };
}

function finishedSnapshot(
  id: string,
  conversationId: string,
  prompt: string,
  note?: string,
): AgentSnapshot {
  const wantsVideo = /\b(video|animate|animation|clip|reel)\b/i.test(prompt);
  const artifactId = `demo-artifact-${uid()}`;
  return {
    ...base(id, conversationId),
    status: "completed",
    phase: "finished",
    sequenceNumber: 4,
    text:
      `Here is your ${wantsVideo ? "video" : "image"} (demo mode — add a FAL_KEY ` +
      `with the AGENT preset to generate for real).` +
      (note ? `\n\n${note}` : "") +
      `\n\nWant a variation? Just ask, e.g. "make it sunset" or "9:16 for a reel".`,
    operations: [
      {
        id: `demo-op-${uid()}`,
        name: wantsVideo ? "Generating video" : "Generating image",
        kind: "generation",
        status: "completed",
      },
    ],
    artifacts: [
      {
        id: artifactId,
        mediaType: wantsVideo ? "video" : "image",
        isFinal: true,
        files: [
          wantsVideo
            ? { role: "output", url: DEMO_VIDEO, mimeType: "video/mp4" }
            : {
                role: "output",
                url: demoImageDataUri(prompt),
                mimeType: "image/svg+xml",
              },
        ],
      },
    ],
  };
}

/** Simulated agent.stream() for a new user prompt. */
export async function* demoStream(req: StreamRequest): AsyncGenerator<ServerEvent> {
  const id = `demo-response-${uid()}`;
  const conversationId = req.conversationId ?? `demo-conversation-${uid()}`;
  const prompt = req.prompt;

  yield { type: "snapshot", snapshot: { ...base(id, conversationId), status: "queued", phase: "queued", sequenceNumber: 1 } };
  await sleep(500);
  yield {
    type: "snapshot",
    snapshot: {
      ...base(id, conversationId),
      sequenceNumber: 2,
      text: "Got it — planning your creation…",
      operations: [
        { id: `demo-op-${uid()}`, name: "Planning", kind: "planning", status: "completed" },
        {
          id: `demo-op-${uid()}`,
          name: /\bvideo|animate|clip\b/i.test(prompt) ? "Generating video" : "Generating image",
          kind: "generation",
          status: "in_progress",
          progressMessage: "Demo generation in progress",
        },
      ],
    },
  };
  await sleep(900);

  // Show the questions UI when the user seems undecided.
  if (/\b(ask me|not sure|options|choose|style\?)\b/i.test(prompt)) {
    yield {
      type: "snapshot",
      snapshot: {
        ...base(id, conversationId),
        phase: "waiting_for_input",
        sequenceNumber: 3,
        text: "Before I generate, one quick question:",
        pendingInputs: [
          {
            id: `demo-input-${uid()}`,
            kind: "clarification",
            prompt: "Which style should I use?",
            questions: [
              {
                id: "style",
                text: "Pick a style",
                multiple: false,
                allowText: true,
                options: [
                  { id: "photo", label: "Photorealistic", description: "Looks like a real photo" },
                  { id: "anime", label: "Anime", description: "Illustrated, vibrant" },
                  { id: "poster", label: "Poster / graphic", description: "Bold shapes and type" },
                ],
              },
            ],
          },
        ],
      },
    };
    return; // The answer endpoint resumes the stream, like the real SDK.
  }

  const attachmentNote = req.attachments?.length
    ? `I used your ${req.attachments.length} attached file(s) as reference.`
    : undefined;
  yield {
    type: "snapshot",
    snapshot: finishedSnapshot(id, conversationId, prompt, attachmentNote),
  };
}

/** Simulated responses.answer() + responses.stream() resume. */
export async function* demoAnswerStream(
  responseId: string,
  answerSummary: string,
): AsyncGenerator<ServerEvent> {
  const conversationId = `demo-conversation-${uid()}`;
  yield {
    type: "snapshot",
    snapshot: {
      ...base(responseId, conversationId),
      sequenceNumber: 3,
      text: `Thanks — ${answerSummary}. Generating now…`,
      operations: [
        { id: `demo-op-${uid()}`, name: "Generating image", kind: "generation", status: "in_progress" },
      ],
    },
  };
  await sleep(900);
  yield {
    type: "snapshot",
    snapshot: finishedSnapshot(responseId, conversationId, answerSummary),
  };
}
