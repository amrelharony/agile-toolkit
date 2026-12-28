/**
 * What the site's number boxes (`<input type="number">`) do with the marks
 * people type into them besides 0-9 and the point.
 *
 * On a page in English the browser takes a typed comma for a thousands mark
 * and drops it without a word: "12,5" was saved as 125. It drops the digits
 * of an Arabic keyboard too, so ١٢ typed nothing at all. Here the comma
 * becomes the decimal point and Arabic digits become 0-9 as they are typed
 * or pasted, read by the same rule as the site's text boxes (./typed-number):
 * a comma before exactly three digits marks thousands, so "1,200" is still
 * 1200, any other comma is the point. The box shows what it read.
 *
 * Firefox lets letters in ("about 38", "eight"), and the box then has no value
 * at all: its field hears nothing, or takes the number for cleared. A letter
 * typed goes nowhere here. Only the "e" of 2e6 is kept in mind, and goes in
 * with the digit after it: without it the box would say 26, and with every "e"
 * let in, "5 people" would leave no number.
 *
 * One watch on the document, mounted by DocumentBody, serves every tool's
 * boxes. The text goes in through `execCommand("insertText")`, as typed text
 * does: the field's own onChange hears it and Ctrl+Z takes it back.
 */

import { commaCouldBeEither, latinDigits, numberText } from "./typed-number";

/** A number as the box can hold it. */
const NUMBER = /^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/;
/** What the browser would drop or misread: commas (, ، ٫ ٬) and the digits ٠-٩ and ۰-۹. */
const MARKS = /[,\u060C\u066B\u066C\u0660-\u0669\u06F0-\u06F9]/;
/** What no number has: a letter, a space, a unit. */
const NO_NUMBER = /[^\d.+-]/;
/** A number that an "e" can follow: 2, and then 2e6 or 2e-6. */
const TAKES_POWER = /^[^e]*\d$/i;
/** One typed comma, Latin or Arabic: decimal or thousands, by what follows. */
const COMMA = /^[,\u060C]$/;

/**
 * The box's most: a comma that would read as thousands above it is the point
 * ("2,125" up to 100). Not in a box of whole numbers (no step, or a whole one):
 * there it was no point, and "10,000" over a most of 9,999 is to be told so.
 */
const mostOf = (box: HTMLInputElement) =>
  box.max === "" || Number.isInteger(Number(box.step || 1)) ? Infinity : Number(box.max);

/**
 * What the box shows for `typed`, the number with its commas as they were
 * typed; null while it can't be read. A last comma stays, as the point.
 */
export function shownNumber(typed: string, most = Infinity): string | null {
  const read = numberText(typed);
  if (!NUMBER.test(read)) return null;
  if (commaCouldBeEither(typed) && Math.abs(Number(read)) > most) return typed.replace(",", ".");
  return /,$/.test(typed) ? `${read}.` : read;
}

/** Pasted text as a number, without a currency or unit around it ("$1,200.50", "12,5 %"); null if it is none. */
export function pastedNumber(text: string, most = Infinity): string | null {
  const bare = latinDigits(text).replace(/^[^\d.,\u066B+-]+|[^\d.]+$/g, "");
  return shownNumber(bare, most);
}

/** What was typed in the box the cursor is in, while its commas could still turn out to mark thousands. */
interface Typing {
  box: HTMLInputElement;
  /** As typed: "1,2". */
  typed: string;
  /** As shown: "1.2". */
  shown: string;
}

/** A browser gives "12" for a box that shows "12.". */
const valueOf = (shown: string) => shown.replace(/\.$/, "");

function numberBox(target: EventTarget | null): HTMLInputElement | null {
  if (!(target instanceof HTMLInputElement) || target.type !== "number") return null;
  return target.readOnly || target.disabled ? null : target;
}

/** `text` in place of what is selected, or of the whole number. */
function put(box: HTMLInputElement, text: string, whole = false): void {
  if (whole) box.select();
  const want = whole ? text : null;
  if (document.execCommand?.("insertText", false, text)) return;
  // A browser that won't type for a page: the number itself is written instead.
  const next = valueOf(want ?? box.value + text);
  if (!NUMBER.test(next) || next === box.value) return;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(box, next);
  box.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Starts the watch; returns how to stop it. */
export function watchNumberBoxes(): () => void {
  let typing: Typing | null = null;
  /** The value the box had before an input method began composing in it. */
  let before: string | null = null;
  /** The text going in is ours. */
  let own = false;
  /** Texts of ours the browser hasn't told the page of yet: from an on-screen keyboard it does so late. */
  let untold: string[] = [];
  /** An "e" has just been typed after this box's number: it goes in if a digit follows. */
  let power: HTMLInputElement | null = null;

  const type = (box: HTMLInputElement, text: string, whole = false) => {
    own = true;
    untold.push(text);
    try {
      put(box, text, whole);
    } finally {
      own = false;
    }
  };

  /** One character has gone in at the end: does the number read differently now? */
  const follow = (box: HTMLInputElement, char: string) => {
    if (typing?.box !== box) return;
    const typed = typing.typed + char;
    const shown = typing.shown + char;
    // Typed in the middle, or the page changed the number: only what the box shows counts.
    // (Or the browser didn't take the point: then the number is written whole.)
    if (box.value !== valueOf(shown) && box.value !== valueOf(typing.shown) + char) {
      typing = null;
      return;
    }
    const read = shownNumber(typed, mostOf(box));
    typing = { box, typed, shown: read ?? shown };
    if (read !== null && box.value !== valueOf(read)) type(box, read, true);
  };

  const comma = (box: HTMLInputElement) => {
    const last = typing?.box === box && box.value === valueOf(typing.shown) ? typing : null;
    const shown = last?.shown ?? box.value;
    const typed = `${last?.typed ?? box.value},`;
    if (shown.includes(".")) {
      // "1.250,": the point marked thousands. "12,50,": a second mark, and the digits after it tell.
      const read = shownNumber(typed, mostOf(box));
      typing = { box, typed, shown: read ?? shown };
      if (read !== null && read !== shown) type(box, read, true);
      return;
    }
    type(box, ".");
    // In the middle of the number the point is in the value at once: "12|50".
    const now = box.value;
    if (now === shown || !now.includes(".")) {
      typing = { box, typed, shown: `${shown}.` };
      return;
    }
    typing = null;
    const read = shownNumber(now.replace(".", ","), mostOf(box));
    if (read !== null && read !== now) type(box, read, true);
  };

  /**
   * Several characters at once: pasted, dropped, or an input method's own.
   * Text that is no number ("10, 20") goes nowhere: the browser would take
   * the comma out and make it 1020.
   */
  const several = (box: HTMLInputElement, text: string) => {
    const read = pastedNumber(text, mostOf(box));
    if (read === null) return;
    typing = null;
    type(box, valueOf(read));
  };

  /** Text with marks in it. */
  const insert = (box: HTMLInputElement, text: string) => {
    if (COMMA.test(text)) comma(box);
    else if (text === "\u066B") type(box, ".");
    else if (text.length > 1) several(box, text);
    else if (text !== "\u066C") {
      const digit = latinDigits(text);
      type(box, digit);
      follow(box, digit);
    }
  };

  /**
   * Safari has thrown these characters out by the time it tells of the input:
   * its beforeinput comes empty. Only the key still says which one it was.
   */
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key.length !== 1 || !MARKS.test(e.key)) return;
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    const box = numberBox(e.target);
    if (!box) return;
    e.preventDefault();
    untold = [];
    insert(box, e.key);
  };

  /** Safari's other word of it, for text that came with no key: dictated, or an emoji board's digit. */
  const onTextInput = (e: Event) => {
    const { data } = e as InputEvent;
    if (own || !data || !MARKS.test(data) || e.defaultPrevented) return;
    const box = numberBox(e.target);
    if (!box) return;
    e.preventDefault();
    untold = [];
    insert(box, data);
  };

  const onBeforeInput = (e: InputEvent) => {
    if (own) return;
    untold = [];
    const asked = power;
    power = null;
    if (e.isComposing || !e.cancelable) return;
    const box = numberBox(e.target);
    if (!box) return;
    const text = e.data ?? e.dataTransfer?.getData("text/plain") ?? "";
    if (MARKS.test(text)) {
      e.preventDefault();
      insert(box, text);
    } else if (e.inputType === "insertText" && text.length === 1) {
      if (NO_NUMBER.test(text)) {
        e.preventDefault();
        if (/e/i.test(text) && TAKES_POWER.test(box.value)) power = box;
      } else if (asked === box && text !== ".") {
        e.preventDefault();
        typing = null;
        type(box, `e${text}`);
      }
    }
  };

  // Ahead of the page's own listeners, so none of them sees the 1.2 that "1,200" shows on its way.
  const onInput = (e: Event) => {
    const { inputType, data } = e as InputEvent;
    const at = data ? untold.indexOf(data) : -1;
    if (at >= 0) untold.splice(at, 1);
    if (own || at >= 0 || !typing || e.target !== typing.box) return;
    if (inputType === "insertText" && data?.length === 1) {
      follow(typing.box, data);
      return;
    }
    const { box, typed, shown } = typing;
    // Backspace, while the comma still shows as the point.
    typing =
      inputType === "deleteContentBackward" &&
      typed.replace(",", ".") === shown &&
      box.value === valueOf(shown.slice(0, -1))
        ? { box, typed: typed.slice(0, -1), shown: shown.slice(0, -1) }
        : null;
  };

  const onComposing = (e: CompositionEvent) => {
    before = numberBox(e.target)?.value ?? null;
  };
  // What an input method composes can't be stopped, only added once it is done.
  const onComposed = (e: CompositionEvent) => {
    const box = numberBox(e.target);
    const text = e.data;
    const was = before;
    before = null;
    if (!box || was === null || !MARKS.test(text)) return;
    // What the browser made of it: "12,5" went in as 125, ١٢ not at all.
    const left = text.replace(/[^\d.+-]/g, "");
    setTimeout(() => {
      if (document.activeElement !== box || box.value !== was + left) return;
      if (left === "") {
        insert(box, text);
        return;
      }
      const read = pastedNumber(was + text, mostOf(box));
      if (read !== null && read !== box.value) type(box, valueOf(read), true);
    }, 0);
  };

  const onLeft = () => {
    typing = null;
    power = null;
  };

  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("textInput", onTextInput, true);
  window.addEventListener("beforeinput", onBeforeInput, true);
  window.addEventListener("input", onInput, true);
  window.addEventListener("compositionstart", onComposing, true);
  window.addEventListener("compositionend", onComposed, true);
  window.addEventListener("focusout", onLeft, true);
  return () => {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("textInput", onTextInput, true);
    window.removeEventListener("beforeinput", onBeforeInput, true);
    window.removeEventListener("input", onInput, true);
    window.removeEventListener("compositionstart", onComposing, true);
    window.removeEventListener("compositionend", onComposed, true);
    window.removeEventListener("focusout", onLeft, true);
  };
}
