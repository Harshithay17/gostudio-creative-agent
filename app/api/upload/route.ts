import { getFalClient, isFalConfigured } from "@/lib/fal";

export const runtime = "nodejs";
export const maxDuration = 120;

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB
const ALLOWED = /^(image|video|audio)\//;

/**
 * POST /api/upload (multipart, field "file")
 * Uploads an attachment to fal storage server-side and returns its URL,
 * which the chat then sends to the agent as input_image / input_file.
 * In demo mode the file is echoed back as a data URL so previews work.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) {
    return Response.json({ error: "No file received." }, { status: 400 });
  }
  if (!ALLOWED.test(file.type)) {
    return Response.json(
      { error: "Only image, video or audio files are supported." },
      { status: 415 },
    );
  }
  if (file.size > MAX_BYTES) {
    return Response.json({ error: "File is larger than 25 MB." }, { status: 413 });
  }

  try {
    if (!isFalConfigured) {
      const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
      return Response.json({
        url: `data:${file.type};base64,${base64}`,
        mimeType: file.type,
        name: file.name,
        demo: true,
      });
    }
    const url = await getFalClient().storage.upload(file);
    return Response.json({ url, mimeType: file.type, name: file.name });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Upload failed." },
      { status: 502 },
    );
  }
}
