"use client";

/**
 * Image object view. Extracted verbatim from object-renderer's `case "image"`.
 * SECURITY: the src runs through safeImageSrc (http(s)/raster-data-URL allowlist)
 * before reaching the <img>.
 */

import React from "react";
import type { ImageCrop, WhiteboardImage } from "@/lib/stores/workspace-types";
import { cropWindow, isImageCrop } from "@/lib/whiteboard/image-crop";
import { safeImageSrc } from "../../lib/object-render-utils";
import { LockBadge } from "./object-render-primitives";
import { opacityOf } from "@/lib/whiteboard/shape-kinds";
import type { ObjectViewBaseProps } from "./object-view-shared";

/** The whole picture, sized and placed so its window shows the crop's part. */
function wholePictureStyle(crop: ImageCrop): React.CSSProperties {
  return {
    position: "absolute",
    width: `${100 / crop.w}%`,
    height: `${100 / crop.h}%`,
    left: `${(-100 * crop.x) / crop.w}%`,
    top: `${(-100 * crop.y) / crop.h}%`,
    // The site's own img rule would hold it to its window's width.
    maxWidth: "none",
    objectFit: "fill",
  };
}

export function ImageObject({
  object: o,
  selected,
  cropping = false,
  onPointerDown,
  onDoubleClick,
}: ObjectViewBaseProps & {
  object: WhiteboardImage;
  /** Its crop is open (image-cropper), which draws the picture itself. */
  cropping?: boolean;
  /** Opens its crop. */
  onDoubleClick?: () => void;
}) {
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  const selectionStyle = selected
    ? {
        boxShadow:
          "0 0 0 2px var(--accent), 0 0 12px color-mix(in srgb, var(--accent) 40%, transparent)",
      }
    : undefined;

  // SECURITY: o.src is user-controlled (paste, cross-tool import,
  // realtime patch). Block anything outside the http(s)/data:image
  // whitelist. Modern browsers don't fire JS from `<img src>` for
  // javascript: URLs, but stripping defensively guards against
  // future renderer changes (iframe/object) reusing this code path.
  const safeSrc = safeImageSrc(o.src);
  // The part of it shown, and the whole picture behind that window.
  const crop = o.crop && isImageCrop(o.crop) ? o.crop : null;
  const win = crop && cropWindow(crop, o.w, o.h);
  return (
    // The board's keys do both: Tab and the arrows pick and move it, Enter crops it.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      onPointerDown={handle}
      onDoubleClick={onDoubleClick}
      data-canvas-object-kind="image"
      data-canvas-object-id={o.id}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${o.rotation ? ` rotate(${o.rotation}deg)` : ""}`,
        width: o.w,
        height: o.h,
        cursor: o.locked ? "default" : "move",
        zIndex: o.z,
        opacity: opacityOf(o) * (o.locked ? 0.85 : 1),
        visibility: cropping ? "hidden" : undefined,
        ...selectionStyle,
      }}
    >
      <div
        style={
          win
            ? {
                position: "absolute",
                left: win.x,
                top: win.y,
                width: win.w,
                height: win.h,
                overflow: "hidden",
              }
            : { width: "100%", height: "100%" }
        }
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={safeSrc}
          alt={o.alt ?? ""}
          style={{
            ...(crop
              ? wholePictureStyle(crop)
              : {
                  width: "100%",
                  height: "100%",
                  objectFit: o.fit === "cover" ? "cover" : "contain",
                }),
            display: "block",
            pointerEvents: "none",
          }}
          draggable={false}
        />
      </div>
      {o.locked && <LockBadge z={o.z} />}
    </div>
  );
}
