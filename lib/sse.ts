import type { ServerEvent } from "./types";

/**
 * Turn an async generator of ServerEvents into a Server-Sent Events
 * response. The browser reads it with fetch + ReadableStream (EventSource
 * cannot POST, and our requests carry a JSON body).
 */
export function sseResponse(events: AsyncGenerator<ServerEvent>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ServerEvent) =>
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      try {
        for await (const event of events) send(event);
        send({ type: "done" });
      } catch (err) {
        send({
          type: "error",
          message:
            err instanceof Error ? err.message : "Something went wrong. Please retry.",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
