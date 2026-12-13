/**
 * Keyboard shortcut matcher for the canvas tool.
 *
 * Usage:
 *   const handler = makeShortcutHandler({
 *     "v": () => setTool("select"),
 *     "n": () => setTool("sticky"),
 *     "Delete": () => deleteSelected(),
 *     "Mod+z": () => undo(),
 *     "Mod+Shift+z": () => redo(),
 *     ...
 *   });
 *   window.addEventListener("keydown", handler);
 *
 * `Mod` matches Cmd on macOS and Ctrl elsewhere.
 *
 * The handler ignores keystrokes that originate inside an editable
 * element (input / textarea / contenteditable) so the user can still
 * type into a sticky's text editor without triggering canvas actions.
 *
 * Pass `{ scope }` to confine character-key shortcuts (no Ctrl / Cmd /
 * Alt — tool letters, Delete) to focus inside that element (WCAG 2.1.4).
 * Escape and modifier chords stay window-wide, except the chords listed
 * in `scopedChords` (the board's zoom keys), which also need focus on the
 * board so they don't take over the browser's own page zoom elsewhere.
 *
 * An Escape that something else already handled (`defaultPrevented`: a
 * Radix menu or dialog closing, or one of the canvas's own panels) is
 * left alone, so closing a menu or dialog never also clears the selection.
 * The panels' own closers follow claimPanelEscape / escapeTakenAbove below.
 */

type Bindings = Record<string, (e: KeyboardEvent) => void>;

export interface ShortcutHandlerOptions {
  /** Element that must contain the event target for an unmodified key to
   *  fire — the board viewport. Read at keydown time so a ref works. */
  scope?: () => Element | null;
  /** Modifier chords (binding syntax, e.g. "Mod+=") that are scoped like
   *  single keys. Outside the scope they're left to the browser. */
  scopedChords?: readonly string[];
}

/** True for text-entry targets (input / textarea / contenteditable) —
 *  every canvas shortcut stands down while the user is typing. */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}

/** True when `target` sits inside `scope` (e.g. the board viewport). */
export function isInsideScope(
  target: EventTarget | null,
  scope: Element | null | undefined
): boolean {
  return !!scope && target instanceof Node && scope.contains(target);
}

/**
 * Marks a toolbar whose buttons the arrow keys move between (the WAI-ARIA
 * toolbar pattern, see rovingToolbarKeyDown). Opt-in rather than every
 * `role="toolbar"`: the property bar's arrow keys still nudge the
 * selection, as they always have.
 */
export const ROVING_TOOLBAR_ATTR = "data-roving-toolbar";

// Controls that act on Space / Enter themselves, and controls that use
// the arrow keys. A canvas shortcut that reuses one of those keys must
// stand down when focus is on such a control, or the control can't be
// operated from the keyboard (WCAG 2.1.1) — e.g. a window-level
// Space-to-pan that calls preventDefault() stops buttons activating.
const ACTIVATION_CONTROLS = [
  "button",
  "a[href]",
  "summary",
  "select",
  '[role="button"]',
  '[role="link"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="option"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="treeitem"]',
].join(",");
const ARROW_CONTROLS = [
  "select",
  '[role="slider"]',
  '[role="radio"]',
  '[role="radiogroup"]',
  '[role="tab"]',
  '[role="tablist"]',
  '[role="option"]',
  '[role="listbox"]',
  '[role="menu"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="combobox"]',
  '[role="spinbutton"]',
  '[role="scrollbar"]',
  '[role="tree"]',
  '[role="treeitem"]',
  '[role="grid"]',
  `[${ROVING_TOOLBAR_ATTR}]`,
].join(",");

/**
 * True when the focused control handles `key` natively — Space / Enter
 * on buttons, links and other activatable widgets; arrow keys on
 * selects, sliders, radio groups, tabs, menus and listboxes; anything
 * in a text field.
 */
export function controlOwnsKey(target: EventTarget | null, key: string): boolean {
  if (isTextEntryTarget(target)) return true;
  if (!(target instanceof Element)) return false;
  if (key === " " || key === "Enter") return target.closest(ACTIVATION_CONTROLS) !== null;
  if (key.startsWith("Arrow")) return target.closest(ARROW_CONTROLS) !== null;
  return false;
}

/** The buttons a roving toolbar moves between: enabled, shown (a compact
 *  board's dock hides the slots it has no room for), and its own (not
 *  those of a toolbar nested in it). */
function rovingItems(toolbar: Element): HTMLElement[] {
  return Array.from(
    toolbar.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], [role="button"]:not([aria-disabled="true"])'
    )
  ).filter(
    (el) =>
      el.closest(`[${ROVING_TOOLBAR_ATTR}]`) === toolbar &&
      window.getComputedStyle(el).display !== "none"
  );
}

/**
 * `onKeyDown` for a toolbar marked with ROVING_TOOLBAR_ATTR. The arrow keys
 * along the toolbar (Left / Right, or Up / Down with
 * `aria-orientation="vertical"`) move focus to the previous / next button,
 * wrapping at the ends; Home and End go to the first and last. Keys with a
 * modifier, keys in a text field and toolbars without the mark are left
 * alone. Returns true when it moved focus (and took the key).
 */
export function rovingToolbarKeyDown(e: {
  key: string;
  target: EventTarget | null;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  preventDefault(): void;
}): boolean {
  if (e.altKey || e.ctrlKey || e.metaKey) return false;
  if (!(e.target instanceof Element) || isTextEntryTarget(e.target)) return false;
  const toolbar = e.target.closest(`[${ROVING_TOOLBAR_ATTR}]`);
  if (!toolbar) return false;
  const vertical = toolbar.getAttribute("aria-orientation") === "vertical";
  const prevKey = vertical ? "ArrowUp" : "ArrowLeft";
  const nextKey = vertical ? "ArrowDown" : "ArrowRight";
  if (e.key !== prevKey && e.key !== nextKey && e.key !== "Home" && e.key !== "End") {
    return false;
  }
  const items = rovingItems(toolbar);
  if (items.length === 0) return false;
  const current = items.findIndex((el) => el === e.target || el.contains(e.target as Node));
  let next: number;
  if (e.key === "Home") next = 0;
  else if (e.key === "End") next = items.length - 1;
  else if (current < 0) next = e.key === nextKey ? 0 : items.length - 1;
  else next = (current + (e.key === nextKey ? 1 : -1) + items.length) % items.length;
  e.preventDefault();
  items[next].focus();
  return true;
}

// Escapes that one of the canvas's own panels closed on (claimPanelEscape).
const panelEscapes = new WeakSet<Event>();

/**
 * For the Escape closers of the canvas's own panels, modals and overlays
 * (Find, the comment drawer, Activity, Share, Import, Templates, the card
 * detail, the Diagrams picker, voice). They listen on document, ahead of
 * the board's window listener. Marks the key handled, so the board's
 * Escape (cancel a gesture, clear the selection) stands down, and records
 * it as a panel's, so another open panel still closes on the same key.
 */
export function claimPanelEscape(e: KeyboardEvent): void {
  e.preventDefault();
  panelEscapes.add(e);
}

/**
 * True when a layer above the canvas's panels already used this Escape,
 * and a panel's closer must leave it alone: a Radix menu or dialog (they
 * close from a document capture listener and preventDefault), Amr's panel,
 * or a React onKeyDown such as the Tags popover's. The app's React root is
 * `document` itself, so a React handler's stopPropagation can't keep the
 * key from the panels' document listeners; it has to preventDefault.
 * Another panel's claim doesn't count: panels run in the order they
 * mounted, so honouring it would close the one opened first and leave the
 * one in use open.
 */
export function escapeTakenAbove(e: KeyboardEvent): boolean {
  return e.defaultPrevented && !panelEscapes.has(e);
}

/** Marks the board viewport so toolbar buttons can hand focus back to it. */
export const CANVAS_BOARD_ATTR = "data-canvas-board";

/**
 * `onMouseDown` for plain board-toolbar buttons (tool palette, view
 * toggles, zoom). A mouse click would otherwise move focus onto the
 * button, and because the single-key shortcuts only fire with focus on
 * the board (WCAG 2.1.4), N / Delete / zoom would go dead until the next
 * click on the board. Focus stays on the board instead (or moves there,
 * blurring an open inline editor so it commits as a click-away would).
 * Keyboard users still Tab to the button and press it as usual. Not for
 * buttons that open menus, popovers or dialogs — those need focus.
 */
export function keepBoardFocus(e: { preventDefault(): void }): void {
  e.preventDefault();
  const board = document.querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`);
  const active = document.activeElement;
  if (board && (!board.contains(active) || isTextEntryTarget(active))) {
    board.focus({ preventScroll: true });
  }
}

// Detect macOS / iOS for the Mod-key mapping. Prefer the modern
// userAgentData.platform when present; fall back to navigator.platform
// (deprecated but still implemented in every shipping browser).
const isMac = (() => {
  if (typeof navigator === "undefined") return false;
  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  const platform = nav.userAgentData?.platform ?? nav.platform ?? "";
  return /^(macOS|Mac|iPod|iPhone|iPad)/i.test(platform);
})();

function normalize(combo: string): string {
  // A literal "+" key collides with the "+" separator (e.g. the zoom-in chord
  // "Mod++"). Strip a trailing "+" key before splitting and restore it after,
  // otherwise `split("+")` swallows it and the binding can never match.
  let work = combo;
  let literalPlus = false;
  if (work.endsWith("+")) {
    literalPlus = true;
    work = work.slice(0, -1);
  }
  const parts = work.split("+").map((s) => s.trim());
  const mods: string[] = [];
  let key = "";
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === "mod") mods.push(isMac ? "meta" : "ctrl");
    else if (lower === "ctrl" || lower === "control") mods.push("ctrl");
    else if (lower === "shift") mods.push("shift");
    else if (lower === "alt" || lower === "option") mods.push("alt");
    else if (lower === "meta" || lower === "cmd") mods.push("meta");
    else if (part) key = part.length === 1 ? part.toLowerCase() : part;
  }
  if (literalPlus) key = "+";
  mods.sort();
  return [...mods, key].join("+");
}

export function makeShortcutHandler(
  bindings: Bindings,
  options: ShortcutHandlerOptions = {}
): (e: KeyboardEvent) => void {
  const normalized: Bindings = {};
  for (const [k, fn] of Object.entries(bindings)) normalized[normalize(k)] = fn;
  const scopedChords = new Set((options.scopedChords ?? []).map(normalize));

  return (e: KeyboardEvent) => {
    if (isTextEntryTarget(e.target)) return;
    // Already handled: a menu, dialog or panel closed on this Escape, and
    // it must not also cancel the board's gesture or clear its selection.
    if (e.key === "Escape" && e.defaultPrevented) return;
    const mods: string[] = [];
    if (e.ctrlKey) mods.push("ctrl");
    if (e.shiftKey) mods.push("shift");
    if (e.altKey) mods.push("alt");
    if (e.metaKey) mods.push("meta");
    mods.sort();
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const combo = [...mods, key].join("+");
    const handler = normalized[combo];
    if (!handler) return;
    // WCAG 2.1.4: an unmodified key (tool letter, Delete) only acts while
    // focus is on the board, so typing or dictating elsewhere on the page
    // can't switch tools or delete the selection. Escape stays global so
    // an in-flight gesture can always be cancelled.
    const unmodified = !e.ctrlKey && !e.metaKey && !e.altKey;
    const needsScope = (unmodified && e.key !== "Escape") || scopedChords.has(combo);
    if (options.scope && needsScope && !isInsideScope(e.target, options.scope())) return;
    e.preventDefault();
    handler(e);
  };
}

/** Default canvas keymap — convenient for callers, but each tool can extend. */
export interface CanvasShortcutActions {
  setTool: (tool: string) => void;
  deleteSelected: () => void;
  selectAll: () => void;
  copy: () => void;
  cut: () => void;
  paste: () => void;
  duplicate: () => void;
  undo: () => void;
  redo: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  bringForward: () => void;
  sendBackward: () => void;
  toggleLock: () => void;
  /** Keeps the armed tool armed after each use, or lets go of it (Q). */
  toggleToolLock: () => void;
  cancel: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  fitToContent: () => void;
}

/**
 * The board's zoom chords. Pass them as `scopedChords` so they zoom the
 * board only while it has focus and stay the browser's page zoom (which
 * low-vision users rely on, WCAG 1.4.4) everywhere else.
 */
export const CANVAS_ZOOM_CHORDS: readonly string[] = [
  "Mod+=",
  "Mod++",
  "Mod+Shift+=",
  "Mod+Shift++",
  "Mod+-",
  "Mod+0",
  "Mod+1",
];

export function defaultCanvasShortcuts(a: Partial<CanvasShortcutActions>): Bindings {
  const { setTool } = a;
  const tool = (t: string) => (setTool ? () => setTool(t) : undefined);
  const run = (k: Exclude<keyof CanvasShortcutActions, "setTool">) => a[k];
  const all: Record<string, (() => void) | undefined> = {
    v: tool("select"),
    h: tool("hand"),
    n: tool("sticky"),
    k: tool("card"),
    r: tool("rect"),
    o: tool("ellipse"),
    l: tool("line"),
    a: tool("arrow"),
    t: tool("text"),
    p: tool("freehand"),
    c: tool("connector"),
    f: tool("frame"),
    d: tool("diamond"),
    m: tool("mindMap"),
    w: tool("timer"),
    u: tool("voting"),
    q: run("toggleToolLock"),
    Delete: run("deleteSelected"),
    Backspace: run("deleteSelected"),
    "Mod+a": run("selectAll"),
    "Mod+c": run("copy"),
    "Mod+x": run("cut"),
    "Mod+v": run("paste"),
    "Mod+d": run("duplicate"),
    "Mod+z": run("undo"),
    "Mod+Shift+z": run("redo"),
    "Mod+g": run("groupSelection"),
    "Mod+Shift+g": run("ungroupSelection"),
    "Mod+]": run("bringForward"),
    "Mod+[": run("sendBackward"),
    "Mod+l": run("toggleLock"),
    Escape: run("cancel"),
    // Zoom-in chords vary by keyboard/layout: Ctrl/Cmd with "=" (no shift),
    // with the numpad "+" (→ "Mod++"), or with Shift+"=" which browsers report
    // as the "+" key (→ "Mod+Shift++"). Bind them all so zoom-in always works.
    "Mod+=": run("zoomIn"),
    "Mod++": run("zoomIn"),
    "Mod+Shift+=": run("zoomIn"),
    "Mod+Shift++": run("zoomIn"),
    "Mod+-": run("zoomOut"),
    "Mod+0": run("resetZoom"),
    "Mod+1": run("fitToContent"),
  };
  // An action the caller didn't supply stays unbound rather than bound to
  // a no-op: the handler preventDefault()s every bound key, so a no-op
  // silently swallowed the browser's own shortcut (page zoom on Ctrl/Cmd
  // + = / - / 0, tab switch on Ctrl/Cmd+1).
  const bindings: Bindings = {};
  for (const [combo, fn] of Object.entries(all)) {
    if (fn) bindings[combo] = () => fn();
  }
  return bindings;
}
