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

/**
 * A binding's handler. Returning `false` says it had nothing to do (F6
 * with no bar to focus), and the key goes on to the browser untouched.
 */
type Bindings = Record<string, (e: KeyboardEvent) => void | boolean>;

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
  // Partial: a combo nothing binds reads as undefined.
  const normalized: Partial<Bindings> = {};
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
    // An Arabic keyboard's question mark is the same key's.
    const typed = e.key === "؟" ? "?" : e.key;
    const key = typed.length === 1 ? typed.toLowerCase() : typed;
    let combo = [...mods, key].join("+");
    let handler = normalized[combo];
    // The key itself when its character matches nothing: Shift+2 types "@"
    // or '"' depending on the layout, Option+C types "ç" on a Mac, and Z
    // types "ئ" on an Arabic keyboard.
    const physical = handler ? null : physicalKey(e);
    if (physical) {
      combo = [...mods, physical].join("+");
      handler = normalized[combo];
    }
    if (!handler) return;
    // WCAG 2.1.4: an unmodified key (tool letter, Delete) only acts while
    // focus is on the board, so typing or dictating elsewhere on the page
    // can't switch tools or delete the selection. Escape stays global so
    // an in-flight gesture can always be cancelled.
    const unmodified = !e.ctrlKey && !e.metaKey && !e.altKey;
    const needsScope = (unmodified && e.key !== "Escape") || scopedChords.has(combo);
    if (options.scope && needsScope && !isInsideScope(e.target, options.scope())) return;
    if (handler(e) === false) return;
    e.preventDefault();
  };
}

// Built with the constructor: the compiler's target predates `\p{…}` in a
// literal.
const LETTER = new RegExp("^\\p{L}$", "u");
const LATIN = new RegExp("^\\p{Script=Latin}$", "u");

/** Keys that print a sign in Latin and, on an Arabic keyboard, a letter. */
const SIGN_KEYS: Readonly<Partial<Record<string, string>>> = {
  BracketLeft: "[",
  BracketRight: "]",
  Slash: "/",
};

/**
 * A digit key by its place (`Digit2` is "2" whatever the layout prints on
 * it), and a letter key by its Latin letter: `keyCode` keeps it whatever
 * the key types (Arabic's Z types "ئ", and "~" with Shift; a Mac's Option
 * makes C a "ç"), and on Dvorak or AZERTY it is that layout's own letter.
 * Where there is no `keyCode`, and for a sign's key, the place says it, but
 * only when what was typed isn't Latin (or Alt is held). Null for any other
 * key.
 */
function physicalKey(e: KeyboardEvent): string | null {
  const code = typeof e.code === "string" ? e.code : "";
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (e.keyCode >= 65 && e.keyCode <= 90) return String.fromCharCode(e.keyCode).toLowerCase();
  const otherScript = LETTER.test(e.key) && !LATIN.test(e.key);
  if ((e.altKey || otherScript) && /^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
  return otherScript ? (SIGN_KEYS[code] ?? null) : null;
}

/**
 * True when `e` is the key a shortcut prints as `key` ("f", "/"): it types
 * it, or it is that key on a keyboard that types another script (Arabic).
 * For a listener of its own; the keymap above reads its keys the same way.
 * Never by the key while Alt is held: AltGr types characters with it. A
 * browser filling a field in sends a keydown that names no key: no shortcut.
 */
export function isShortcutKey(e: KeyboardEvent, key: string): boolean {
  if (typeof e.key !== "string") return false;
  return e.key.toLowerCase() === key || (!e.altKey && physicalKey(e) === key);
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
  /** Shift+2: fits the selection into view. */
  zoomToSelection: () => void;
  /** Mod+Alt+C / Mod+Alt+V: the selection's style, and onto the selection. */
  copyStyle: () => void;
  pasteStyle: () => void;
  /** ?: the keyboard shortcuts panel. */
  showShortcuts: () => void;
  /** F6 / Alt+F10: focus into the selection's property bar; false with none. */
  focusBar: () => boolean;
  /** Shift+F10 / the Menu key: the selection's menu, or the board's. */
  openMenu: () => void;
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
  const all: Record<string, (() => void | boolean) | undefined> = {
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
    i: tool("highlighter"),
    e: tool("eraser"),
    x: tool("laser"),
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
    // Windows' own redo key. Ctrl on a Mac too: its Cmd+Y is the browser's History.
    "Ctrl+y": run("redo"),
    "Mod+g": run("groupSelection"),
    "Mod+Shift+g": run("ungroupSelection"),
    "Mod+]": run("bringForward"),
    "Mod+[": run("sendBackward"),
    "Mod+l": run("toggleLock"),
    "Mod+Alt+c": run("copyStyle"),
    "Mod+Alt+v": run("pasteStyle"),
    Escape: run("cancel"),
    // "?" is Shift+/ on most layouts, and the browser reports the Shift.
    "?": run("showShortcuts"),
    "Shift+?": run("showShortcuts"),
    "Shift+2": run("zoomToSelection"),
    F6: run("focusBar"),
    "Alt+F10": run("focusBar"),
    "Shift+F10": run("openMenu"),
    ContextMenu: run("openMenu"),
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

/** What a named key reads as in a hint or the shortcuts panel. */
const KEY_NAMES: Readonly<Record<string, string>> = {
  Delete: "Del",
  Backspace: "Backspace",
  Escape: "Esc",
  ContextMenu: "Menu",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  " ": "Space",
};

/** The Mac's modifier glyphs, in the order its menus print them. */
const MAC_GLYPHS: readonly [string, string][] = [
  ["ctrl", "⌃"],
  ["alt", "⌥"],
  ["shift", "⇧"],
  ["meta", "⌘"],
];
/** Everyone else's modifier names, in the order their menus print them. */
const PC_NAMES: readonly [string, string][] = [
  ["ctrl", "Ctrl"],
  ["meta", "Win"],
  ["alt", "Alt"],
  ["shift", "Shift"],
];

/**
 * A binding as a menu or the shortcuts panel shows it: "⇧⌘G" on a Mac,
 * "Ctrl+Shift+G" elsewhere ("Mod" is Cmd or Ctrl, as the handler takes
 * it). `mac` overrides the platform (tests).
 */
export function shortcutLabel(combo: string, mac: boolean = isMac): string {
  const parts = normalizeFor(combo, mac).split("+");
  // A literal "+" key leaves an empty part after the separator it shares.
  const key = combo.endsWith("++") || combo === "+" ? "+" : parts.pop()!;
  const mods = new Set(parts.filter(Boolean));
  const name = KEY_NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key);
  if (mac) {
    return MAC_GLYPHS.filter(([m]) => mods.has(m))
      .map(([, glyph]) => glyph)
      .concat(name)
      .join("");
  }
  return PC_NAMES.filter(([m]) => mods.has(m))
    .map(([, label]) => label)
    .concat(name)
    .join("+");
}

/** The Mod key's name where the board runs, for a gesture ("Ctrl+click"): ⌘ on a Mac. */
export function modKeyName(mac: boolean = isMac): string {
  return mac ? "⌘" : "Ctrl";
}

/** The Alt key's name where the board runs: ⌥ on a Mac. */
export function altKeyName(mac: boolean = isMac): string {
  return mac ? "⌥" : "Alt";
}

/**
 * A binding as `aria-keyshortcuts` takes it ("Control+Shift+G",
 * "Meta+D"): a menu row's key, for a screen reader.
 */
export function ariaKeyShortcuts(combo: string, mac: boolean = isMac): string {
  const parts = normalizeFor(combo, mac).split("+");
  const key = combo.endsWith("++") ? "+" : parts.pop()!;
  const mods = new Set(parts.filter(Boolean));
  const names: [string, string][] = [
    ["ctrl", "Control"],
    ["meta", "Meta"],
    ["alt", "Alt"],
    ["shift", "Shift"],
  ];
  return names
    .filter(([m]) => mods.has(m))
    .map(([, n]) => n)
    .concat(key.length === 1 ? key.toUpperCase() : key)
    .join("+");
}

/** normalize(), with "Mod" read for the platform given. */
function normalizeFor(combo: string, mac: boolean): string {
  return normalize(combo.replace(/\bMod\b/gi, mac ? "Meta" : "Ctrl"));
}

/**
 * Every key defaultCanvasShortcuts binds, by what it runs: the action's
 * name ("copy", "zoomIn"), or "tool:<id>" for a tool's letter. Read from
 * the keymap itself, so the shortcuts panel can't list a key the board
 * doesn't have.
 */
export function canvasShortcutKeys(): Map<string, string[]> {
  let fired = "";
  const probe = new Proxy({} as Partial<CanvasShortcutActions>, {
    get: (_target, name) =>
      name === "setTool"
        ? (t: string) => {
            fired = `tool:${t}`;
          }
        : () => {
            fired = String(name);
          },
  });
  const keys = new Map<string, string[]>();
  for (const [combo, fn] of Object.entries(defaultCanvasShortcuts(probe))) {
    fired = "";
    fn({} as KeyboardEvent);
    if (fired) keys.set(fired, [...(keys.get(fired) ?? []), combo]);
  }
  return keys;
}
