"use client";

import { useState } from "react";
import { cutText } from "@/lib/utils/cut-text";

/**
 * A text somebody typed or pasted, cut to about `max` characters, with a
 * button that shows the rest. A list that only cut its texts left no way to
 * read what was logged, short of exporting it. Goes inside the element that
 * holds the text (a <p>, a <pre>).
 */
export function LongText({
  text,
  max,
  of,
}: {
  text: string;
  max: number;
  /** What the text is, for the button's name: "the prompt". */
  of: string;
}) {
  const [open, setOpen] = useState(false);
  if (text.length <= max) return <>{text}</>;
  const label = open ? "Show less" : "Show all";
  return (
    <>
      {open ? text : `${cutText(text, max).trimEnd()}…`}{" "}
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${label} of ${of}`}
        onClick={() => setOpen((v) => !v)}
        // -my-2: the 44 px a finger needs would push the last line away from the others.
        className="min-touch-coarse -my-2 inline-flex items-center font-sans text-xs text-accent underline underline-offset-2 hover:text-text"
      >
        {label}
      </button>
    </>
  );
}
