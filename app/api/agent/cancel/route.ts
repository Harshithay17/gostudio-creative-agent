import { getFalClient, isFalConfigured } from "@/lib/fal";
import { normalizeSnapshot } from "@/lib/normalize";

export const runtime = "nodejs";

/** POST /api/agent/cancel — stops a running generation server-side. */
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
    return Response.json({ ok: true, demo: true });
  }
  try {
    const snapshot = await getFalClient().agent.responses.cancel(body.responseId);
    return Response.json({ ok: true, snapshot: normalizeSnapshot(snapshot) });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Could not cancel." },
      { status: 502 },
    );
  }
}
