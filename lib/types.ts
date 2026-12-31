/**
 * Shared types between the browser UI and our server routes.
 *
 * The fal Agent SDK is in alpha, so the browser never consumes raw SDK
 * objects. The server normalises every SDK snapshot into the small,
 * stable shape below (see lib/normalize.ts). If fal renames a field in a
 * future alpha, only the normaliser has to change.
 */

export type MediaKind = "image" | "video" | "audio" | "file";

export interface MediaFile {
  role: string;
  url: string;
  mimeType: string;
}

export interface Artifact {
  id: string;
  mediaType: MediaKind;
  files: MediaFile[];
  isFinal: boolean;
}

export interface Operation {
  id: string;
  name: string;
  kind: string;
  status: string; // queued | in_progress | completed | failed | cancelled
  progressMessage?: string;
  error?: string;
}

export interface QuestionOption {
  id: string;
  label: string;
  description?: string;
}

export interface Question {
  id: string;
  text: string;
  multiple: boolean;
  options: QuestionOption[];
  allowText: boolean;
}

export type PendingInput =
  | {
      id: string;
      kind: "clarification";
      prompt: string;
      questions: Question[];
    }
  | {
      id: string;
      kind: "approval";
      prompt: string;
      acceptedAnswers: Array<"approve" | "reject">;
    };

/** One complete snapshot of an agent response (replace, never append). */
export interface AgentSnapshot {
  id: string;
  status: string; // queued | in_progress | completed | incomplete | failed | cancelled
  phase: string; // queued | running | waiting_for_input | cancelling | finished
  conversationId: string | null;
  sequenceNumber: number;
  text: string;
  artifacts: Artifact[];
  operations: Operation[];
  pendingInputs: PendingInput[];
  error: string | null;
  demo: boolean;
}

export interface Attachment {
  url: string;
  mimeType: string;
  name: string;
}

/** Body of POST /api/agent/stream */
export interface StreamRequest {
  prompt: string;
  conversationId?: string | null;
  attachments?: Attachment[];
  /** fal artifact id from an earlier generation, to refine/edit it. */
  referenceArtifactId?: string | null;
}

export type AnswerPayload =
  | {
      kind: "answers";
      answers: Array<{
        question_id: string;
        selected_option_ids: string[];
        text?: string;
      }>;
    }
  | { kind: "approval"; decision: "approve" | "reject" };

/** Events our server sends to the browser over SSE. */
export type ServerEvent =
  | { type: "snapshot"; snapshot: AgentSnapshot }
  | { type: "error"; message: string }
  | { type: "done" };
