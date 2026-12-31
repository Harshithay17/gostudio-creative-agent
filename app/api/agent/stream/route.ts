import { getFalClient, isFalConfigured } from "@/lib/fal";
import { normalizeSnapshot } from "@/lib/normalize";
import { demoStream } from "@/lib/demo";
import { sseResponse } from "@/lib/sse";
import type { ServerEvent, StreamRequest } from "@/lib/types";

export const runtime = "nodejs";
// Generations can take minutes; don't let the platform cut the stream early.
export const maxDuration = 300;

/**
 * POST /api/agent/stream
 * Starts (or continues) an agent response and streams complete snapshots
 * to the browser as SSE. FAL_KEY stays on the server.
 */
export async function POST(request: Request) {
  let body: StreamRequest;
  try {
    body = (await request.json()) as StreamRequest;
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const prompt = body.prompt?.trim();
  if (!prompt && !body.attachments?.length) {
    return Response.json({ error: "Describe what you want to create." }, { status: 400 });
  }

  if (!isFalConfigured) {
    return sseResponse(demoStream({ ...body, prompt: prompt ?? "" }));
  }

  const agent = getFalClient().agent;

  async function* events(): AsyncGenerator<ServerEvent> {
    // Structured input: text + attached media + optional artifact reference.
    const content: Array<
      | { type: "input_text"; text: string }
      | { type: "input_image"; image_url: string }
      | { type: "input_file"; file_url: string; mime_type?: string }
      | { type: "fal.input_artifact"; artifact_id: string }
    > = [];
    if (prompt) content.push({ type: "input_text", text: prompt });
    for (const att of body.attachments ?? []) {
      if (att.mimeType.startsWith("image/")) {
        content.push({ type: "input_image", image_url: att.url });
      } else {
        content.push({ type: "input_file", file_url: att.url, mime_type: att.mimeType });
      }
    }
    if (body.referenceArtifactId && !body.referenceArtifactId.startsWith("demo-")) {
      content.push({ type: "fal.input_artifact", artifact_id: body.referenceArtifactId });
    }

    // agent.stream yields complete snapshots: the UI replaces state each time.
    const stream = agent.stream(
      {
        ...(body.conversationId && !body.conversationId.startsWith("demo-")
          ? { conversation: body.conversationId }
          : {}),
        input: [{ role: "user", content }],
        fal: { on_ambiguity: "ask" },
      },
      { signal: request.signal },
    );
    for await (const snapshot of stream) {
      yield { type: "snapshot", snapshot: normalizeSnapshot(snapshot) };
    }
  }

  return sseResponse(events());
}
