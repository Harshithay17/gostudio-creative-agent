"use client";

import type { Artifact } from "@/lib/types";

/** Pick the most useful file of an artifact (output first, thumbnails last). */
function primaryFile(artifact: Artifact) {
  return (
    artifact.files.find((f) => f.role === "output") ??
    artifact.files.find((f) => !/thumb|preview/i.test(f.role)) ??
    artifact.files[0]
  );
}

export default function MediaCard({
  artifact,
  onUseAsReference,
}: {
  artifact: Artifact;
  onUseAsReference: (artifact: Artifact) => void;
}) {
  const file = primaryFile(artifact);
  if (!file) return null;

  return (
    <figure className="media-card">
      {artifact.mediaType === "image" && (
        // Generated media comes from arbitrary fal URLs, so plain <img>
        // (next/image would need every host allow-listed).
        // eslint-disable-next-line @next/next/no-img-element
        <img src={file.url} alt="Generated image" loading="lazy" />
      )}
      {artifact.mediaType === "video" && (
        <video src={file.url} controls playsInline preload="metadata" />
      )}
      {artifact.mediaType === "audio" && <audio src={file.url} controls />}
      {artifact.mediaType === "file" && (
        <div className="media-file">📄 Generated file ready</div>
      )}
      <figcaption>
        <span className="media-kind">
          {artifact.mediaType}
          {artifact.isFinal ? " · final" : ""}
        </span>
        <span className="media-actions">
          <button type="button" onClick={() => onUseAsReference(artifact)}>
            Refine this
          </button>
          <a href={file.url} download target="_blank" rel="noreferrer">
            Download
          </a>
          <a href={file.url} target="_blank" rel="noreferrer">
            Open
          </a>
        </span>
      </figcaption>
    </figure>
  );
}
