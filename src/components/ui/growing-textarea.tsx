"use client";

import * as React from "react";

const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/** The class that lets a box grow with its words. */
export const GROWS = "[field-sizing:content]";

/** Does the browser grow such a box by itself? (Firefox and older Safari don't.) */
function growsByItself(): boolean {
  return (
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("field-sizing", "content")
  );
}

/**
 * As tall as its words, within the box's own min and max height. `last` is the
 * height given here before: another one is the person's, who dragged the box's
 * corner, and it stays, as it does where the browser grows the box.
 */
function grow(el: HTMLTextAreaElement, last: { current: string }): void {
  if (el.style.height !== last.current) return;
  // What is around it keeps its height meanwhile: Firefox moves the page up if
  // it gets shorter near its end, and leaves it there.
  const around = el.parentElement;
  const own = around?.style.minHeight ?? "";
  if (around) around.style.minHeight = `${around.offsetHeight}px`;
  el.style.height = "auto";
  const borders = el.offsetHeight - el.clientHeight;
  // Not laid out (a closed tab, a test): its rows say how tall.
  if (el.scrollHeight > 0) el.style.height = `${el.scrollHeight + borders}px`;
  if (around) around.style.minHeight = own;
  last.current = el.style.height;
}

/**
 * A text box that grows with its words (`field-sizing: content`) in every
 * browser: where the browser doesn't know that property, its height follows
 * the words, or the end of a wrapped line would be cut off with no way to
 * see it.
 */
export const GrowingTextarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>((props, ref) => {
  const own = React.useRef<HTMLTextAreaElement | null>(null);
  const lastHeight = React.useRef("");
  const setRef = React.useCallback(
    (el: HTMLTextAreaElement | null) => {
      own.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref]
  );

  // After every change of its words, a typed one or one from elsewhere.
  useIsomorphicLayoutEffect(() => {
    if (own.current && !growsByItself()) grow(own.current, lastHeight);
  }, [props.value, props.defaultValue, props.placeholder, props.className, props.rows]);

  // Its words wrap anew as the box gets wider or narrower, or is shown.
  React.useEffect(() => {
    const el = own.current;
    if (!el || growsByItself() || typeof ResizeObserver === "undefined") return;
    let width = el.offsetWidth;
    const watch = new ResizeObserver(() => {
      if (el.offsetWidth === width) return;
      width = el.offsetWidth;
      grow(el, lastHeight);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return <textarea ref={setRef} {...props} />;
});
GrowingTextarea.displayName = "GrowingTextarea";
