import { isFalConfigured } from "@/lib/fal";

export const runtime = "nodejs";

/** Lets the UI show the demo-mode banner. Never exposes the key itself. */
export async function GET() {
  return Response.json({ configured: isFalConfigured, demo: !isFalConfigured });
}
