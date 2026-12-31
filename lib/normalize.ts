import type {
  AgentSnapshot,
  Artifact,
  MediaKind,
  Operation,
  PendingInput,
} from "./types";

/**
 * Defensive normalisation of fal Agent SDK snapshots.
 *
 * Verified against @fal-ai/client@1.11.0-alpha.4 types:
 * - AgentResponseView: { id, status, output, output_text, artifacts,
 *   final_artifacts, pending_inputs, error, fal: { conversation_id, phase,
 *   sequence_number, pending_input_ids, final_artifact_ids } }
 * - output items are messages / operations / artifacts / input_requests.
 * - artifacts: { id, kind, media_type, files: [{ role, url, mime_type }] }
 * - pending inputs: clarification { questions[] } or approval
 *   { target, accepted_answers }.
 *
 * Everything is read through `unknown` + small guards so that an alpha
 * shape change degrades to "less UI" instead of crashing the chat.
 */

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback = ""): string =>
  typeof v === "string" ? v : fallback;
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function mediaKindFromMime(mime: string): MediaKind {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  return "file";
}

function normalizeArtifact(raw: unknown, finalIds: Set<string>): Artifact | null {
  if (!isObj(raw)) return null;
  const files = arr(raw.files)
    .filter(isObj)
    .map((f) => ({
      role: str(f.role, "output"),
      url: str(f.url),
      mimeType: str(f.mime_type, "application/octet-stream"),
    }))
    .filter((f) => f.url.length > 0);
  if (files.length === 0) return null;

  const declared = str(raw.media_type);
  const mediaType: MediaKind =
    declared === "image" || declared === "video" || declared === "audio"
      ? declared
      : mediaKindFromMime(files[0].mimeType);

  const id = str(raw.id);
  return { id, mediaType, files, isFinal: finalIds.has(id) };
}

function normalizeOperation(raw: unknown): Operation | null {
  if (!isObj(raw)) return null;
  const progress = isObj(raw.progress) ? raw.progress : null;
  const error = isObj(raw.error) ? str(raw.error.message) : "";
  return {
    id: str(raw.id),
    name: str(raw.name, str(raw.kind, "Working")),
    kind: str(raw.kind),
    status: str(raw.status, "in_progress"),
    progressMessage: progress ? str(progress.message) || undefined : undefined,
    error: error || undefined,
  };
}

function normalizePendingInput(raw: unknown): PendingInput | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id);
  const prompt = str(raw.prompt, "The agent needs your input.");

  if (raw.kind === "approval") {
    const accepted = arr(raw.accepted_answers).filter(
      (a): a is "approve" | "reject" => a === "approve" || a === "reject",
    );
    return {
      id,
      kind: "approval",
      prompt,
      acceptedAnswers: accepted.length ? accepted : ["approve", "reject"],
    };
  }

  // Default: clarification questions.
  const questions = arr(raw.questions)
    .filter(isObj)
    .map((q) => ({
      id: str(q.id),
      text: str(q.text),
      multiple: q.multiple === true,
      allowText: q.allow_text === true,
      options: arr(q.options)
        .filter(isObj)
        .map((o) => ({
          id: str(o.id),
          label: str(o.label),
          description: str(o.description) || undefined,
        })),
    }))
    .filter((q) => q.id && q.text);

  if (questions.length === 0) return null;
  return { id, kind: "clarification", prompt, questions };
}

/** Extract readable text from output messages if output_text is missing. */
function textFromOutput(output: unknown[]): string {
  const parts: string[] = [];
  for (const item of output) {
    if (!isObj(item) || item.type !== "message") continue;
    for (const block of arr(item.content)) {
      if (!isObj(block)) continue;
      if (block.type === "output_text") parts.push(str(block.text));
      // Unknown fal.block kinds carry a readable fallback_text.
      else if (block.type === "fal.block") parts.push(str(block.fallback_text));
    }
  }
  return parts.filter(Boolean).join("\n\n");
}

export function normalizeSnapshot(raw: unknown, demo = false): AgentSnapshot {
  const r: Obj = isObj(raw) ? raw : {};
  const fal: Obj = isObj(r.fal) ? r.fal : {};
  const output = arr(r.output);

  const finalIds = new Set(
    arr(fal.final_artifact_ids).filter((v): v is string => typeof v === "string"),
  );
  // Prefer the derived `artifacts` view; fall back to scanning `output`.
  const rawArtifacts = arr(r.artifacts).length
    ? arr(r.artifacts)
    : output.filter((i) => isObj(i) && i.type === "fal.artifact");
  const artifacts = rawArtifacts
    .map((a) => normalizeArtifact(a, finalIds))
    .filter((a): a is Artifact => a !== null);

  const operations = output
    .filter((i) => isObj(i) && i.type === "fal.operation")
    .map(normalizeOperation)
    .filter((o): o is Operation => o !== null);

  const rawPending = arr(r.pending_inputs).length
    ? arr(r.pending_inputs)
    : output.filter(
        (i) => isObj(i) && i.type === "fal.input_request" && i.status === "pending",
      );
  const pendingInputs = rawPending
    .map(normalizePendingInput)
    .filter((p): p is PendingInput => p !== null);

  const error = isObj(r.error) ? str(r.error.message) : "";

  return {
    id: str(r.id),
    status: str(r.status, "in_progress"),
    phase: str(fal.phase, "running"),
    conversationId: str(fal.conversation_id) || null,
    sequenceNumber: typeof fal.sequence_number === "number" ? fal.sequence_number : 0,
    text: str(r.output_text) || textFromOutput(output),
    artifacts,
    operations,
    pendingInputs,
    error: error || null,
    demo,
  };
}
