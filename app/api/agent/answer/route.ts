import { getFalClient, isFalConfigured } from "@/lib/fal";
import { normalizeSnapshot } from "@/lib/normalize";
import { demoAnswerStream } from "@/lib/demo";
import { sseResponse } from "@/lib/sse";
import type { AnswerPayload, ServerEvent } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * POST /api/agent/answer
 * Answers a pending clarification/approval, then resumes streaming the
 * same response (responses.answer -> responses.stream).
 */
export async function POST(request: Request) {
  let body: { responseId?: string; inputRequestId?: string; answer?: AnswerPayload };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!body.responseId || !body.inputRequestId || !body.answer) {
    return Response.json({ error: "Missing answer details." }, { status: 400 });
  }

  if (!isFalConfigured || body.responseId.startsWith("demo-")) {
    const summary =
      body.answer.kind === "approval"
        ? body.answer.decision === "approve"
          ? "approved"
          : "rejected"
        : body.answer.answers
            .map((a) => a.text || a.selected_option_ids.join(", "))
            .join("; ");
    return sseResponse(demoAnswerStream(body.responseId, summary));
  }

  const agent = getFalClient().agent;
  const { responseId, inputRequestId, answer } = body;

  async function* events(): AsyncGenerator<ServerEvent> {
    const answered = await agent.responses.answer(
      responseId,
      { input_request_id: inputRequestId, answer },
      // Idempotency: a double-click / retry must not answer twice.
      { idempotencyKey: `${responseId}:${inputRequestId}` },
    );
    yield { type: "snapshot", snapshot: normalizeSnapshot(answered) };

    if (answered.fal.phase !== "finished") {
      for await (const snapshot of agent.responses.stream(responseId, {
        signal: request.signal,
      })) {
        yield { type: "snapshot", snapshot: normalizeSnapshot(snapshot) };
      }
    }
  }

  return sseResponse(events());
}
