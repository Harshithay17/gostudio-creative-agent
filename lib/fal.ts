import { createFalClient } from "@fal-ai/client";

/**
 * Server-only fal client. FAL_KEY must be a key with the AGENT preset
 * (fal dashboard -> API keys). It is read from the server environment and
 * is never sent to the browser: the browser only talks to our /api routes.
 *
 * Without a key the app runs in demo mode (see lib/demo.ts) so reviewers
 * can explore the full UI without spending fal credit.
 */
export const isFalConfigured = Boolean(process.env.FAL_KEY?.trim());

export function getFalClient() {
  return createFalClient({ credentials: process.env.FAL_KEY });
}
