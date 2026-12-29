"use client";

/**
 * Embed object view. Extracted verbatim from object-renderer's `case "embed"`.
 * SECURITY: the src is normalized to a known embed endpoint via embedIframeUrl,
 * and the iframe sandbox tier is resolved per-host via iframeSandboxFor; an
 * unrecognized/unsafe source falls back to a text placeholder (no iframe).
 * So does one the site's Content-Security-Policy doesn't let into a frame
 * (lib/site/csp.mjs): the browser would leave a blank box in its place.
 */

import React from "react";
import { PIGMENT_VAR } from "@/lib/ink/types";
import type { WhiteboardEmbed } from "@/lib/stores/workspace-types";
import { embedAddress, embedName } from "@/lib/whiteboard/embed-name";
import { frameAllowed } from "../../lib/frame-allowed";
import { embedArtSize, embedLook } from "../../lib/object-art";
import { CARD_CORNERS, cssCorners } from "../../lib/object-ink";
import { embedIframeUrl, iframeSandboxFor } from "../../lib/object-render-utils";
import { useCanvasStore } from "../../use-canvas-store";
import { PEN, TintedArt, sheetShadow } from "./drawn-parts";
import { LockBadge } from "./object-render-primitives";
import type { ObjectViewBaseProps } from "./object-view-shared";

export function EmbedObject({
  object: o,
  selected,
  onPointerDown,
}: ObjectViewBaseProps & { object: WhiteboardEmbed }) {
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  const presenting = useCanvasStore((s) => s.presentationFrameIndex !== null);

  const art = embedLook(o.kind);
  const artSize = embedArtSize(o.h);
  const known = embedIframeUrl(o.src ?? "", o.kind);
  const iframeSrc = known && frameAllowed(known) ? known : null;
  // Compute per-host sandbox tier from the resolved iframe src
  // (NOT the user-typed URL) — embedIframeUrl already normalises
  // figma.com / youtube.com / loom.com to known embed endpoints,
  // so we read the host off the result for accurate routing.
  let iframeHost = "";
  if (iframeSrc) {
    try {
      iframeHost = new URL(iframeSrc).hostname;
    } catch {
      iframeHost = "";
    }
  }
  const sandboxAttr = iframeSandboxFor(iframeHost);
  return (
    <div
      onPointerDown={handle}
      data-canvas-object-kind="embed"
      data-canvas-object-id={o.id}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)`,
        width: o.w,
        height: o.h,
        background: "var(--card)",
        // 1 px, so what's framed keeps its size; the rest of the pen's width is outside it.
        border: `1px solid ${PEN}`,
        borderRadius: cssCorners(CARD_CORNERS),
        boxShadow: `0 0 0 0.5px ${PEN}, ${sheetShadow(selected)}`,
        color: "var(--sub)",
        fontSize: 12,
        cursor: o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: o.locked ? 0.85 : 1,
        overflow: "hidden",
      }}
    >
      {iframeSrc ? (
        <>
          <iframe
            src={iframeSrc}
            title={embedName(o.kind)}
            // SECURITY: sandbox tier is resolved per-host via
            // `iframeSandboxFor`. Most hosts (YouTube, Google Docs,
            // generic embeds) get the strict tier. Figma + Loom
            // need `allow-same-origin` to retain signed-in state;
            // since those hosts run in their OWN third-party
            // origin, the spec's "scripts + same-origin from the
            // SAME origin lets the iframe drop its sandbox"
            // footgun does NOT apply.
            sandbox={sandboxAttr}
            allow="autoplay; fullscreen; picture-in-picture"
            referrerPolicy="no-referrer"
            loading="lazy"
            style={{
              width: "100%",
              height: "100%",
              border: "none",
              // Block pointer events when locked or when this is
              // not the selected object — otherwise the iframe
              // steals every drag attempt.
              pointerEvents: selected ? "auto" : "none",
            }}
          />
          {/* Click-shield overlay when not selected so the user
              can still drag/select the embed via its outer div
              without iframe-captured pointers. */}
          {!selected && (
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                inset: 0,
                cursor: o.locked ? "default" : "move",
              }}
            />
          )}
        </>
      ) : (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
            height: "100%",
            padding: 8,
            textAlign: "center",
          }}
        >
          <span className="flex min-w-0 flex-col items-center gap-1">
            {artSize > 0 && (
              <TintedArt drawing={art.drawing} tint={PIGMENT_VAR[art.tone]} size={artSize} />
            )}
            <span className="text-sm font-medium" style={{ color: "var(--text)" }}>
              {embedName(o.kind)}
            </span>
            <span className="line-clamp-2 [overflow-wrap:anywhere]">{embedAddress(o.src)}</span>
            {/* Nothing opens it from a slide or from an exported picture. */}
            {known && !presenting && (
              <span data-canvas-export-ignore="true">
                It opens in its own tab: select it, then Open link.
              </span>
            )}
          </span>
        </div>
      )}
      {o.locked && <LockBadge z={o.z} />}
    </div>
  );
}
