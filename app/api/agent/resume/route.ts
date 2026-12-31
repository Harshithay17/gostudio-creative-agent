import { getFalClient, isFalConfigured } from "@/lib/fal";
import { normalizeSnapshot } from "@/lib/normalize";
import { sseResponse } from "@/lib/sse";
import type { ServerEvent } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * POST /api/agent/resume
 * Re-attaches to an existing response (e.g. after a page reload while a
 * generation was running) using responses.stream.
 */
export async function POST(request: Request) {
  let body: { responseId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!body.responseId) {
    return Response.json({ error: "Missing responseId." }, { status: 400 });
  }
  if (!isFalConfigured || body.responseId.startsWith("demo-")) {
    return Response.json({ error: "Nothing to resume in demo mode." }, { status: 409 });
  }

  const agent = getFalClient().agent;
  const { responseId } = body;
  async function* events(): AsyncGenerator<ServerEvent> {
    for await (const snapshot of agent.responses.stream(responseId, {
      signal: request.signal,
    })) {
      yield { type: "snapshot", snapshot: normalizeSnapshot(snapshot) };
    }
  }
  return sseResponse(events());
}
