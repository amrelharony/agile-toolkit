"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Button } from "@/components/ui/button";
import { useFollowedDraft, type FollowDraft } from "@/hooks/use-followed-draft";
import { cn } from "@/lib/utils";
import {
  focusFirstInvalid,
  focusInView,
  unreadableInputs,
  unreadableMessage,
  type FormErrors,
  type Validation,
} from "@/lib/utils/form";

export interface UseItemFormOptions<D, V, K extends string> {
  /**
   * The empty draft (add forms) or the item's current values (edit forms).
   * Read from the item as it is now, not as it was when the form opened: in
   * an edit form, a field nobody has typed in follows a change made elsewhere
   * meanwhile (`follow`).
   */
  initial: D | (() => D);
  /** Check a draft. Blank values are errors, never silent defaults. */
  validate: (draft: D) => Validation<V, K>;
  /** Called only with values that passed `validate`. */
  onSave: (values: V, draft: D) => void;
  /** Start again from `initial` after a save. Default true (add forms). */
  resetOnSave?: boolean;
  /**
   * Whether a field nobody has typed in follows `initial` when that changes.
   * Default: an edit form does (`resetOnSave: false`); an add form doesn't,
   * as its defaults may move while someone is typing. Pass it for the others:
   * an edit form that resets, an add form that doesn't. A function moves the
   * fields that only make sense together (`FollowDraft`).
   */
  follow?: boolean | FollowDraft<D>;
  /** A draft kept from an earlier visit: fills the form once, on opening. */
  start?: D;
}

export interface ItemFormState<D, K extends string> {
  draft: D;
  /** Merge a change into the draft. */
  update: (patch: Partial<D>) => void;
  /** Errors to show: empty until the first failed save, then live. */
  errors: FormErrors<K>;
  /** Validate and save. Returns whether it saved. */
  submit: (e?: FormEvent) => boolean;
  /** Back to `initial` (or `next`) with no errors showing. */
  reset: (next?: D) => void;
  formRef: RefObject<HTMLFormElement>;
  /** Why a save stopped at a box the browser can't read, naming the box; null once it's fixed. */
  unreadable?: string | null;
  /** Look at that box again as it is typed in. */
  recheck?: () => void;
}

/**
 * "Due by: finish the date, or clear it." for the first box the browser can't
 * read. A form outside `useItemForm` says it with this too.
 */
export function unreadableNote(el: HTMLInputElement): string {
  const label = (el.labels?.[0]?.textContent ?? el.getAttribute("aria-label") ?? "")
    .replace(/\*\s*$/, "")
    .trim();
  const what = unreadableMessage(el);
  return label ? `${label}: ${what[0].toLowerCase()}${what.slice(1)}` : what;
}

/**
 * Draft-then-save for a tool's add or edit form.
 *
 * Several tools saved a blank record on "New" or silently ignored an Add
 * with a missing field. Here nothing reaches `onSave` until `validate`
 * passes; a failed save shows each field's message and focuses the first
 * invalid control, and from then on the messages update as the user types,
 * so fixing a field clears its error at once. A number or date the browser
 * can't read ("1e", a half-typed date) stops the save too: it reads as
 * blank, so an optional field was saved as none.
 *
 *   const form = useItemForm({ initial: EMPTY, validate, onSave: add });
 *   <ItemForm form={form} submitLabel="Add idea">…fields…</ItemForm>
 */
export function useItemForm<D extends object, V, K extends string = Extract<keyof D, string>>({
  initial,
  validate,
  onSave,
  resetOnSave = true,
  follow = !resetOnSave,
  start,
}: UseItemFormOptions<D, V, K>): ItemFormState<D, K> {
  const [draft, setDraft, fresh] = useFollowedDraft<D>(initial, follow, start);
  const [attempt, setAttempt] = useState(0);
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (attempt > 0) focusFirstInvalid(formRef.current);
  }, [attempt]);

  const result = validate(draft);
  const errors: FormErrors<K> = attempt > 0 && !result.ok ? result.errors : {};

  const update = useCallback(
    (patch: Partial<D>) => setDraft((d) => ({ ...d, ...patch })),
    [setDraft]
  );

  const reset = useCallback(
    (next?: D) => {
      setDraft(next ?? fresh());
      setAttempt(0);
      setUnreadable(null);
    },
    [fresh, setDraft]
  );

  // Typing in the box fires no change while it still reads as "": the form
  // listens to input instead. With no note up it sets nothing: an update after
  // every key of a fast burst ran into React's limit of 50 in a row.
  const recheck = useCallback(() => {
    if (unreadable === null) return;
    const [el] = unreadableInputs(formRef.current);
    setUnreadable(el ? unreadableNote(el) : null);
  }, [unreadable]);
  // A chip or a suggestion fills the box without an input event.
  useEffect(recheck, [draft, recheck]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!result.ok) {
      setUnreadable(null);
      setAttempt((a) => a + 1);
      return false;
    }
    const [unread] = unreadableInputs(formRef.current);
    if (unread) {
      setUnreadable(unreadableNote(unread));
      focusInView(unread);
      // A tool's own <form> has no line for the note: the browser says it at the box.
      if (!formRef.current?.hasAttribute("data-item-form")) unread.reportValidity?.();
      return false;
    }
    setUnreadable(null);
    onSave(result.values, draft);
    if (resetOnSave) reset();
    else setAttempt(0);
    return true;
  };

  return { draft, update, errors, submit, reset, formRef, unreadable, recheck };
}

/**
 * The <form> around a `useItemForm`: Enter in a field saves, Escape cancels
 * (when there is a Cancel), and the save button is never disabled — pressing
 * it on an incomplete draft is how the user finds out what's missing.
 */
export function ItemForm<D, K extends string>({
  form,
  submitLabel,
  submitIcon,
  submitClassName,
  onCancel,
  cancelLabel = "Cancel",
  footer,
  className,
  children,
}: {
  form: ItemFormState<D, K>;
  /** Names the action: "Add idea", "Save". Never "OK". */
  submitLabel: string;
  submitIcon?: ReactNode;
  /** Extra classes for the save button (a label that holds a name wraps). */
  submitClassName?: string;
  onCancel?: () => void;
  cancelLabel?: string;
  /** Extra controls after the buttons (e.g. "Import from backlog"). */
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== "Escape" || !onCancel) return;
    e.preventDefault();
    onCancel();
  };

  return (
    // Escape is a convenience on top of the visible Cancel button.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <form
      ref={form.formRef}
      onSubmit={form.submit}
      onKeyDown={onKeyDown}
      onInput={form.recheck}
      data-item-form=""
      noValidate
      className={cn("space-y-3", className)}
    >
      {children}
      {form.unreadable && (
        <p role="alert" className="text-xs text-danger [overflow-wrap:anywhere]">
          {form.unreadable}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className={cn("gap-1", submitClassName)}>
          {submitIcon}
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}
        {footer}
      </div>
    </form>
  );
}
