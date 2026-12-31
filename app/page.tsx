"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import MediaCard from "./components/MediaCard";
import PendingInput from "./components/PendingInput";
import type {
  AgentSnapshot,
  AnswerPayload,
  Artifact,
  Attachment,
  PendingInput as PendingInputType,
  ServerEvent,
} from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Local data model (persisted in localStorage — no account in V1)     */
/* ------------------------------------------------------------------ */

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  attachments?: Attachment[];
  /** Latest complete agent snapshot for assistant messages. */
  snapshot?: AgentSnapshot;
  error?: string;
  createdAt: number;
}

interface Conversation {
  id: string;
  title: string;
  falConversationId: string | null;
  messages: ChatMessage[];
  updatedAt: number;
}

const STORAGE_KEY = "gostudio-creative-agent:v1";
const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

const EXAMPLES = [
  "🎨 Create a poster for a coffee shop opening, warm morning light",
  "🎬 Make a 5 second video of waves crashing at sunset, cinematic",
  "📸 Ask me style options, then create a portrait of a robot chef",
  "✏️ Edit my attached photo: make it look like a watercolour painting",
];

function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveConversations(conversations: Conversation[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
  } catch {
    // Quota exceeded (usually demo data-URL attachments): retry without them.
    try {
      const slim = conversations.map((c) => ({
        ...c,
        messages: c.messages.map((m) => ({
          ...m,
          attachments: m.attachments?.filter((a) => !a.url.startsWith("data:")),
        })),
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
    } catch {
      /* history is best-effort in V1 */
    }
  }
}

/** Read our SSE stream and hand each snapshot to the caller. */
async function readEventStream(
  response: Response,
  onSnapshot: (snapshot: AgentSnapshot) => void,
): Promise<void> {
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error ?? `Request failed (${response.status}).`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      const line = frame.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      const event = JSON.parse(line.slice(5)) as ServerEvent;
      if (event.type === "snapshot") onSnapshot(event.snapshot);
      if (event.type === "error") throw new Error(event.message);
    }
  }
}

function mimeFromUrl(url: string): string {
  const ext = url.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
    gif: "image/gif", mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime",
    mp3: "audio/mpeg", wav: "audio/wav",
  };
  return map[ext] ?? "image/jpeg";
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function Home() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [reference, setReference] = useState<Artifact | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [demo, setDemo] = useState<boolean | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showUrlRow, setShowUrlRow] = useState(false);
  const [urlValue, setUrlValue] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const activeResponseIdRef = useRef<string | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const active = conversations.find((c) => c.id === activeId) ?? null;

  useEffect(() => {
    const loaded = loadConversations();
    setConversations(loaded);
    setActiveId(loaded[0]?.id ?? null);
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setDemo(Boolean(d.demo)))
      .catch(() => setDemo(true));
  }, []);

  useEffect(() => {
    if (conversations.length) saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: "smooth" });
  }, [active?.messages]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  const updateConversation = useCallback(
    (id: string, fn: (c: Conversation) => Conversation) => {
      setConversations((prev) =>
        prev
          .map((c) => (c.id === id ? { ...fn(c), updatedAt: Date.now() } : c))
          .sort((a, b) => b.updatedAt - a.updatedAt),
      );
    },
    [],
  );

  /** Stream snapshots into one assistant message (replace, never append). */
  const streamInto = useCallback(
    async (conversationId: string, assistantId: string, request: Promise<Response>) => {
      setBusy(true);
      try {
        await readEventStream(await request, (snapshot) => {
          activeResponseIdRef.current = snapshot.id;
          updateConversation(conversationId, (c) => ({
            ...c,
            falConversationId: snapshot.conversationId ?? c.falConversationId,
            messages: c.messages.map((m) =>
              m.id === assistantId
                ? { ...m, snapshot, text: snapshot.text, error: snapshot.error ?? undefined }
                : m,
            ),
          }));
        });
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          updateConversation(conversationId, (c) => ({
            ...c,
            messages: c.messages.map((m) =>
              m.id === assistantId
                ? { ...m, error: err instanceof Error ? err.message : "Something went wrong." }
                : m,
            ),
          }));
        }
      } finally {
        setBusy(false);
        abortRef.current = null;
        activeResponseIdRef.current = null;
      }
    },
    [updateConversation],
  );

  const send = useCallback(
    async (rawPrompt: string) => {
      const prompt = rawPrompt.trim();
      if ((!prompt && attachments.length === 0) || busy) return;

      let conversation = active;
      if (!conversation) {
        conversation = {
          id: uid(),
          title: prompt.slice(0, 48) || "New creation",
          falConversationId: null,
          messages: [],
          updatedAt: Date.now(),
        };
        setConversations((prev) => [conversation!, ...prev]);
        setActiveId(conversation.id);
      }

      const userMessage: ChatMessage = {
        id: uid(),
        role: "user",
        text: prompt,
        attachments: attachments.length ? attachments : undefined,
        createdAt: Date.now(),
      };
      const assistantMessage: ChatMessage = {
        id: uid(),
        role: "assistant",
        text: "",
        createdAt: Date.now(),
      };
      const conversationId = conversation.id;
      const falConversationId = conversation.falConversationId;
      const sentAttachments = attachments;
      const referenceArtifactId = reference?.id ?? null;

      updateConversation(conversationId, (c) => ({
        ...c,
        title: c.messages.length === 0 && prompt ? prompt.slice(0, 48) : c.title,
        messages: [...c.messages, userMessage, assistantMessage],
      }));
      setInput("");
      setAttachments([]);
      setReference(null);
      setSidebarOpen(false);

      const controller = new AbortController();
      abortRef.current = controller;
      await streamInto(
        conversationId,
        assistantMessage.id,
        fetch("/api/agent/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            prompt,
            conversationId: falConversationId,
            attachments: sentAttachments,
            referenceArtifactId,
          }),
        }),
      );
    },
    [active, attachments, busy, reference, streamInto, updateConversation],
  );

  const answerPending = useCallback(
    async (message: ChatMessage, pending: PendingInputType, answer: AnswerPayload) => {
      if (!active || !message.snapshot || busy) return;
      const controller = new AbortController();
      abortRef.current = controller;
      await streamInto(
        active.id,
        message.id,
        fetch("/api/agent/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            responseId: message.snapshot.id,
            inputRequestId: pending.id,
            answer,
          }),
        }),
      );
    },
    [active, busy, streamInto],
  );

  const resume = useCallback(
    async (message: ChatMessage) => {
      if (!active || !message.snapshot || busy) return;
      const controller = new AbortController();
      abortRef.current = controller;
      await streamInto(
        active.id,
        message.id,
        fetch("/api/agent/resume", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ responseId: message.snapshot.id }),
        }),
      );
    },
    [active, busy, streamInto],
  );

  const cancel = useCallback(async () => {
    const responseId = activeResponseIdRef.current;
    abortRef.current?.abort();
    if (responseId) {
      await fetch("/api/agent/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ responseId }),
      }).catch(() => null);
    }
    setBusy(false);
    setToast("Generation cancelled.");
  }, []);

  const retryLast = useCallback(() => {
    if (!active) return;
    const lastUser = [...active.messages].reverse().find((m) => m.role === "user");
    if (lastUser) void send(lastUser.text);
  }, [active, send]);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/upload", { method: "POST", body: form });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error ?? "Upload failed.");
        setAttachments((prev) => [
          ...prev,
          { url: data.url, mimeType: data.mimeType, name: data.name },
        ]);
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const addUrlAttachment = () => {
    const url = urlValue.trim();
    if (!/^https?:\/\//i.test(url)) {
      setToast("Paste a valid http(s) media URL.");
      return;
    }
    setAttachments((prev) => [
      ...prev,
      { url, mimeType: mimeFromUrl(url), name: url.split("/").pop() ?? "URL media" },
    ]);
    setUrlValue("");
    setShowUrlRow(false);
  };

  const newChat = () => {
    setActiveId(null);
    setInput("");
    setAttachments([]);
    setReference(null);
    setSidebarOpen(false);
  };

  const deleteConversation = (id: string) => {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id);
      saveConversations(next);
      return next;
    });
    if (activeId === id) setActiveId(null);
  };

  return (
    <div className="shell">
      {/* ---------------- Sidebar: conversation history ---------------- */}
      <aside className={sidebarOpen ? "sidebar open" : "sidebar"}>
        <div className="brand">
          <div className="brand-mark">✦</div>
          <div>
            <h1>GoStudio Agent</h1>
            <p>AI creative agent · fal SDK</p>
          </div>
        </div>
        <button className="btn-primary" onClick={newChat}>+ New creation</button>
        <div className="history">
          <div className="history-label">History</div>
          {conversations.length === 0 && (
            <p style={{ color: "var(--muted)", fontSize: 13.5, padding: "0 6px" }}>
              Your creations will appear here.
            </p>
          )}
          {conversations.map((c) => (
            <div
              key={c.id}
              className={c.id === activeId ? "history-item active" : "history-item"}
              onClick={() => { setActiveId(c.id); setSidebarOpen(false); }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setActiveId(c.id)}
            >
              <span className="title">{c.title}</span>
              <button
                className="delete"
                aria-label="Delete conversation"
                onClick={(e) => { e.stopPropagation(); deleteConversation(c.id); }}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
        <p className="sidebar-foot">
          History is saved in this browser (localStorage). Accounts and cloud
          history are Version 2.
        </p>
      </aside>

      {/* ---------------- Main chat ---------------- */}
      <main className="main">
        <div className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setSidebarOpen((v) => !v)}>
            ☰ History
          </button>
          <strong>{active ? active.title : "New creation"}</strong>
          <div className="spacer" />
          <span style={{ color: "var(--muted)", fontSize: 13 }}>
            {demo === null ? "" : demo ? "Demo mode" : "Live · fal Agent"}
          </span>
        </div>

        {demo && (
          <div className="demo-banner">
            <strong>Demo mode:</strong> no <code>FAL_KEY</code> is configured, so responses
            are simulated locally and clearly labelled — no fal credit is spent. Add a
            fal API key with the <strong>AGENT</strong> preset to <code>.env.local</code>{" "}
            (see README) to generate for real.
          </div>
        )}

        <div className="thread" ref={threadRef}>
          <div className="thread-inner">
            {!active || active.messages.length === 0 ? (
              <section className="empty">
                <h2>
                  Describe it. <span className="grad">Watch it get created.</span>
                </h2>
                <p>
                  Ask for an image, a video, or an edit of your own photo. The agent
                  plans the work, asks questions when something is unclear, and shows
                  results right here in the chat.
                </p>
                <div className="chips">
                  {EXAMPLES.map((example) => (
                    <button key={example} className="chip" onClick={() => void send(example)}>
                      {example}
                    </button>
                  ))}
                </div>
              </section>
            ) : (
              active.messages.map((message) => (
                <article key={message.id} className={`msg ${message.role}`}>
                  <div className="avatar">{message.role === "user" ? "🧑" : "✦"}</div>
                  <div className="msg-body">
                    <div className="msg-role">{message.role === "user" ? "You" : "Creative Agent"}</div>
                    {message.text && <div className="msg-text">{message.text}</div>}

                    {message.attachments && message.attachments.length > 0 && (
                      <div className="attachments">
                        {message.attachments.map((att, i) =>
                          att.mimeType.startsWith("image/") ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img key={i} className="attachment-thumb" src={att.url} alt={att.name} />
                          ) : (
                            <span key={i} className="attachment-file">📎 {att.name}</span>
                          ),
                        )}
                      </div>
                    )}

                    {message.snapshot && (
                      <AssistantExtras
                        message={message}
                        busy={busy}
                        onAnswer={(pending, answer) => void answerPending(message, pending, answer)}
                        onResume={() => void resume(message)}
                        onUseAsReference={(artifact) => {
                          setReference(artifact);
                          setToast("Attached as reference — describe the change and send.");
                        }}
                      />
                    )}

                    {message.role === "assistant" && !message.snapshot && !message.error && (
                      <div className="progress-card">
                        <div className="progress-head">
                          <span className="spinner" /> Thinking…
                        </div>
                      </div>
                    )}

                    {message.error && (
                      <div className="error-card">
                        <span>⚠️ {message.error}</span>
                        <button className="btn-ghost" onClick={retryLast} disabled={busy}>
                          Retry
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>

        {/* ---------------- Composer ---------------- */}
        <div className="composer-wrap">
          <div className="composer">
            {reference && (
              <span className="reference-chip">
                🖼️ Refining the selected {reference.mediaType}
                <button aria-label="Remove reference" onClick={() => setReference(null)}>✕</button>
              </span>
            )}
            {attachments.length > 0 && (
              <div className="pending-attachments">
                {attachments.map((att, i) => (
                  <span key={i} className="pending-attachment">
                    {att.mimeType.startsWith("image/") ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={att.url} alt={att.name} />
                    ) : att.mimeType.startsWith("video/") ? (
                      <video src={att.url} muted />
                    ) : (
                      <span className="attachment-file">📎 {att.name}</span>
                    )}
                    <button
                      className="remove"
                      aria-label="Remove attachment"
                      onClick={() => setAttachments((prev) => prev.filter((_, j) => j !== i))}
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div className="composer-box">
              <textarea
                rows={2}
                value={input}
                placeholder="Describe the image or video you want… (attach a photo to edit it)"
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send(input);
                  }
                }}
              />
              {showUrlRow && (
                <div className="url-row">
                  <input
                    value={urlValue}
                    placeholder="Paste an image/video URL…"
                    onChange={(e) => setUrlValue(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addUrlAttachment()}
                  />
                  <button className="btn-primary" onClick={addUrlAttachment}>Add</button>
                </div>
              )}
              <div className="composer-row">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*,audio/*"
                  multiple
                  hidden
                  onChange={(e) => void onFiles(e.target.files)}
                />
                <button
                  className="icon-btn"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading || busy}
                >
                  {uploading ? "Uploading…" : "📎 Attach"}
                </button>
                <button className="icon-btn" onClick={() => setShowUrlRow((v) => !v)}>
                  🔗 URL
                </button>
                {busy ? (
                  <button className="btn-ghost stop-btn" onClick={() => void cancel()}>
                    ■ Stop
                  </button>
                ) : (
                  <button
                    className="btn-primary send-btn"
                    onClick={() => void send(input)}
                    disabled={!input.trim() && attachments.length === 0}
                  >
                    Create ↑
                  </button>
                )}
              </div>
            </div>
            <p className="composer-hint">
              Enter to send · Shift+Enter for a new line · Follow-ups continue the same
              conversation, so “make it sunset” just works.
            </p>
          </div>
        </div>
      </main>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Progress, media and pending questions for one assistant snapshot    */
/* ------------------------------------------------------------------ */

function AssistantExtras({
  message,
  busy,
  onAnswer,
  onResume,
  onUseAsReference,
}: {
  message: ChatMessage;
  busy: boolean;
  onAnswer: (pending: PendingInputType, answer: AnswerPayload) => void;
  onResume: () => void;
  onUseAsReference: (artifact: Artifact) => void;
}) {
  const snapshot = message.snapshot!;
  const running = snapshot.phase === "queued" || snapshot.phase === "running";
  const waiting = snapshot.phase === "waiting_for_input";

  return (
    <>
      {(running || waiting || snapshot.operations.length > 0) && snapshot.phase !== "finished" && (
        <div className="progress-card">
          <div className="progress-head">
            {running && <span className="spinner" />}
            <span>
              {snapshot.phase === "queued" && "Queued…"}
              {snapshot.phase === "running" && "Agent is working…"}
              {waiting && "Waiting for your answer"}
              {snapshot.demo && " (demo)"}
            </span>
            {!busy && running && !snapshot.demo && (
              <button className="btn-ghost" style={{ marginLeft: "auto" }} onClick={onResume}>
                Resume stream
              </button>
            )}
          </div>
          {snapshot.operations.map((op) => (
            <div key={op.id} className={`operation ${op.status}`}>
              <span className="dot" />
              <span>
                {op.name}
                {op.progressMessage ? ` — ${op.progressMessage}` : ""}
                {op.error ? <span className="op-error"> — {op.error}</span> : null}
              </span>
            </div>
          ))}
        </div>
      )}

      {snapshot.artifacts.length > 0 && (
        <div className="media-grid">
          {snapshot.artifacts.map((artifact) => (
            <MediaCard key={artifact.id} artifact={artifact} onUseAsReference={onUseAsReference} />
          ))}
        </div>
      )}

      {snapshot.pendingInputs.map((pending) => (
        <PendingInput key={pending.id} pending={pending} disabled={busy} onAnswer={onAnswer} />
      ))}
    </>
  );
}
