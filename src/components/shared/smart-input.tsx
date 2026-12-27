"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { PredictedValue } from "@/lib/predictions/registry";

interface SmartInputProps<T extends string | number> {
  predicted: PredictedValue<T> | { value: T; confidence: "none" };
  /** Called when the user accepts the prediction (Tab key or click on chip). */
  onAccept: (value: T) => void;
  /**
   * Render-prop pattern so each tool can plug its existing input markup
   * (preserves dense table rows, custom keyboard handling, etc.).
   *
   * - `ghost` is the prediction's display value when the user's field is
   *   empty; tool can render it as placeholder, suffix, or inline ghost text.
   * - `onTab` goes in your input's onKeyDown: Tab in an empty field takes the
   *   prediction. It returns true when it did, and leaves every other key and
   *   every other Tab alone.
   * - `chip` renders the confidence label + source; show it below the input
   *   when prediction has confidence !== "none".
   */
  render: (api: {
    ghost: string | undefined;
    onTab: (e: KeyboardEvent<HTMLInputElement>) => boolean;
    chip: ReactNode;
    isAccepting: boolean;
  }) => ReactNode;
}

const CONFIDENCE_TONE: Record<string, string> = {
  high: "bg-accent/15 text-accent border-accent/40",
  medium: "bg-[var(--surface-hover)] text-text border-border",
  low: "bg-[var(--surface-hover)] text-sub border-border",
  none: "",
};

export function SmartInput<T extends string | number>({
  predicted,
  onAccept,
  render,
}: SmartInputProps<T>) {
  const [isAccepting, setIsAccepting] = useState(false);
  const acceptingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (acceptingTimer.current) clearTimeout(acceptingTimer.current);
    },
    []
  );

  // Cancel any in-flight "Accepted!" flash if the prediction becomes
  // unavailable (confidence drops to "none"). Without this, the timer
  // could fire after the chip already disappeared, flipping isAccepting
  // back to false on a UI element that's no longer rendered (harmless
  // re-render, but it shows up as a stray setState in the React profiler).
  useEffect(() => {
    if (predicted.confidence === "none" && acceptingTimer.current) {
      clearTimeout(acceptingTimer.current);
      acceptingTimer.current = null;
      setIsAccepting(false);
    }
  }, [predicted.confidence]);

  const accept = () => {
    if (predicted.confidence === "none") return;
    onAccept(predicted.value);
    setIsAccepting(true);
    if (acceptingTimer.current) clearTimeout(acceptingTimer.current);
    acceptingTimer.current = setTimeout(() => setIsAccepting(false), 800);
  };

  const ghost = predicted.confidence === "none" ? undefined : String(predicted.value);

  // Low-confidence intentionally renders a "Suggested" chip without the
  // Tab-to-accept hint — that gentle friction prevents the prediction
  // from being adopted reflexively.
  const conf = "confidence" in predicted ? predicted.confidence : "none";
  const tone = CONFIDENCE_TONE[conf] ?? "";

  /**
   * Tab takes the prediction only where the chip says so ("Tab"): with nothing
   * predicted there is nothing to take, and holding the key back anyway would
   * leave a keyboard user stuck in the field. Shift+Tab always goes back, and
   * text the browser can't read as a number ("5-") is not an empty field.
   */
  const onTab = (e: KeyboardEvent<HTMLInputElement>): boolean => {
    if (e.key !== "Tab" || e.shiftKey || conf === "none" || conf === "low") return false;
    if (e.currentTarget.value !== "" || e.currentTarget.validity.badInput) return false;
    e.preventDefault();
    accept();
    return true;
  };

  const chip =
    conf === "none" ? null : (
      <button
        type="button"
        onClick={accept}
        // `flex-wrap`, with each part whole: in a narrow column "· usual start"
        // moves under "Suggested: 3", never word by word. Only a source wider
        // than the chip ("Mean across 4 prior tech-debt items") wraps in itself.
        className={`min-touch-coarse inline-flex max-w-full flex-wrap items-center gap-x-1.5 mt-1 text-xs font-mono tracking-wider uppercase px-2 py-0.5 rounded-md border transition ${tone}`}
        // Starts with the visible chip text ("Suggested: …" / "Predicted: …")
        // so speech-input users can say what they see.
        aria-label={`${conf === "low" ? "Suggested" : "Predicted"}: ${ghost}, accept`}
      >
        <span className="whitespace-nowrap">
          {conf === "low" ? "Suggested:" : conf === "medium" ? "Predicted:" : "Predicted:"} {ghost}
        </span>
        {conf !== "low" && <span className="whitespace-nowrap text-xs">Tab</span>}
        {"source" in predicted && predicted.source && (
          <span className="hidden min-w-0 text-left text-xs sm:inline">
            · {sourceWords(predicted.source)}
          </span>
        )}
      </button>
    );

  return <>{render({ ghost, onTab, chip, isAccepting })}</>;
}

/**
 * A predictor's source in words. Most say it already ("Mean across 4
 * sprints"); the fallback's id ("default", "default (no history …)") reads
 * as the usual start, not as a raw key.
 */
function sourceWords(source: string): string {
  return source.startsWith("default") ? "usual start" : source;
}
