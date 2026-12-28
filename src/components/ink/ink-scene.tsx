"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { InkScene as Scene } from "@/lib/ink/types";
import { isQuietNow } from "@/lib/notify/quiet-now";
import { cn } from "@/lib/utils";
import { InkArt } from "./ink-art";

/**
 * A big picture in layers (DNA-SPEC §9): home's hero. The layers ink in from
 * back to front. A mouse anywhere over the nearest `.ink-host` moves them a few
 * pixels apart, near ones further than far ones, so the room has depth; a click
 * or tap on the picture itself inks it in again, except in a quiet context.
 *
 * All of it is decoration on top of a finished server-rendered drawing: the
 * listeners are native ones on the picture's own box, which has no role, no tab
 * stop and no words. Under reduced motion or in high contrast the CSS holds
 * every layer still.
 */
export function InkScene({
  scene,
  className,
  still = false,
}: {
  scene: Scene;
  className?: string;
  /** A backdrop: it inks in once, and a click on it is for whoever stands before it. */
  still?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [take, setTake] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const host = el.closest<HTMLElement>(".ink-host") ?? el;
    const mouse = window.matchMedia?.("(hover: hover) and (pointer: fine)");
    let frame = 0;
    let at: { x: number; y: number } | null = null;

    const place = () => {
      frame = 0;
      if (!at) {
        el.style.removeProperty("--ink-x");
        el.style.removeProperty("--ink-y");
        return;
      }
      const r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const unit = (v: number) => Math.max(-1, Math.min(1, v * 2 - 1)).toFixed(3);
      el.style.setProperty("--ink-x", unit((at.x - r.left) / r.width));
      el.style.setProperty("--ink-y", unit((at.y - r.top) / r.height));
    };
    const ask = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !mouse?.matches) return;
      at = { x: e.clientX, y: e.clientY };
      ask();
    };
    const leave = () => {
      at = null;
      ask();
    };
    const again = () => {
      if (!isQuietNow(null)) setTake((n) => n + 1);
    };

    host.addEventListener("pointermove", move, { passive: true });
    host.addEventListener("pointerleave", leave);
    if (!still) el.addEventListener("click", again);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
      el.removeEventListener("click", again);
    };
  }, [still]);

  return (
    <div
      ref={box}
      aria-hidden="true"
      data-ink-scene={scene.name}
      className={cn("ink-scene", className)}
      style={{ aspectRatio: scene.viewBox.split(" ").slice(2).join(" / ") }}
    >
      {scene.layers.map((layer) => (
        <div
          key={`${layer.drawing.name}-${take}`}
          className="ink-layer"
          style={{ "--ink-depth": layer.depth } as CSSProperties}
        >
          <InkArt drawing={layer.drawing} rich delay={layer.delay} pace={layer.pace} />
        </div>
      ))}
    </div>
  );
}
