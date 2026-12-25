/**
 * A PNG export draws its element as it stands on the screen, so a part that
 * scrolls (a board's lanes, a wide table, a long list) came out cut where the
 * scrolling starts: the Kanban board exported on a phone held one lane and a
 * half. While the picture is taken, the element is made as wide as its widest
 * part needs and its lists as tall as they are long, then all of it goes back.
 */

/** Past these the picture would be too large to be useful, or to draw at all. */
const WIDEST = 6000;
const TALLEST = 8000;
/** A rounding difference between content and box isn't something to scroll to. */
const SLACK = 2;
const ROUNDS = 6;

type Styled = HTMLElement;

/** Writes inline styles, remembering what each replaced. */
function styleBook() {
  const before = new Map<Styled, string | null>();
  return {
    set(el: Styled, styles: Record<string, string>) {
      if (!before.has(el)) before.set(el, el.getAttribute("style"));
      for (const [name, value] of Object.entries(styles)) el.style.setProperty(name, value);
    },
    undo() {
      for (const [el, was] of before) {
        if (was === null) el.removeAttribute("style");
        else el.setAttribute("style", was);
      }
    },
  };
}

const scrolls = (overflow: string) => overflow === "auto" || overflow === "scroll";
const wideBy = (el: Element) => el.scrollWidth - el.clientWidth;
const tallBy = (el: Element) => el.scrollHeight - el.clientHeight;

/** Parts of the picture that hold more than they show. A row of tabs isn't the picture's content. */
function scrollers(root: HTMLElement): { wide: HTMLElement[]; tall: HTMLElement[] } {
  const wide: HTMLElement[] = [];
  const tall: HTMLElement[] = [];
  for (const el of [root, ...Array.from(root.querySelectorAll<HTMLElement>("*"))]) {
    if (!(el instanceof HTMLElement)) continue;
    const w = wideBy(el) > SLACK;
    const h = tallBy(el) > SLACK;
    if (!w && !h) continue;
    if (el.closest('[data-export-skip], [role="tablist"], [aria-hidden="true"], input')) continue;
    const { overflowX, overflowY } = getComputedStyle(el);
    if (w && scrolls(overflowX) && el.tagName !== "TEXTAREA") wide.push(el);
    if (h && scrolls(overflowY)) tall.push(el);
  }
  return { wide, tall };
}

/** One open element at a time: a second export of it joins the first, and the last to finish closes it. */
const openNow = new WeakMap<HTMLElement, { users: number; undo: () => void }>();

/**
 * Opens `root` for its picture. Returns null when it holds nothing to open,
 * else the way back; wait a moment before the picture, so a part that watches
 * its own size can draw itself again.
 */
export function openForPicture(root: HTMLElement): (() => void) | null {
  const already = openNow.get(root);
  if (already) already.users += 1;
  else {
    const undo = open(root);
    if (!undo) return null;
    openNow.set(root, { users: 1, undo });
  }
  let closed = false;
  return () => {
    const entry = openNow.get(root);
    if (closed || !entry) return;
    closed = true;
    entry.users -= 1;
    if (entry.users > 0) return;
    openNow.delete(root);
    entry.undo();
  };
}

function open(root: HTMLElement): (() => void) | null {
  const { wide, tall } = scrollers(root);
  if (wide.length === 0 && tall.length === 0) return null;

  const book = styleBook();
  const page = { x: window.scrollX, y: window.scrollY };
  const places = [...new Set([...wide, ...tall])].map((el) => ({
    el,
    left: el.scrollLeft,
    top: el.scrollTop,
  }));

  if (wide.length > 0) {
    // A chart redraws itself, with its opening animation, at a new width.
    for (const chart of Array.from(
      root.querySelectorAll<HTMLElement>(".recharts-responsive-container")
    )) {
      if (chart.offsetWidth > 0) {
        book.set(chart, { width: `${chart.offsetWidth}px`, "min-width": "0" });
      }
    }
    // Lanes sized as a share of the row would grow with it for ever.
    for (const row of wide) {
      if (!getComputedStyle(row).display.includes("flex")) continue;
      const widths = Array.from(row.children, (lane) => (lane as HTMLElement).offsetWidth);
      Array.from(row.children).forEach((lane, i) => {
        if (lane instanceof HTMLElement && widths[i] > 0) {
          book.set(lane, { flex: `0 0 ${widths[i]}px`, "max-width": "none" });
        }
      });
    }
    for (const el of wide) {
      for (let up: HTMLElement | null = el; up; up = up === root ? null : up.parentElement) {
        if (getComputedStyle(up).maxWidth !== "none") book.set(up, { "max-width": "none" });
      }
    }
    // The page keeps its width: what is wider than it is only for the picture.
    if (root.parentElement) book.set(root.parentElement, { "overflow-x": "clip" });
    widen(root, wide, book);
  }
  for (const el of scrollers(root).tall) {
    if (el.scrollHeight > TALLEST) continue;
    book.set(el, {
      height: `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`,
      "max-height": "none",
    });
  }

  return () => {
    book.undo();
    for (const { el, left, top } of places) {
      el.scrollLeft = left;
      el.scrollTop = top;
    }
    if (window.scrollX !== page.x || window.scrollY !== page.y) window.scrollTo(page.x, page.y);
  };
}

/** Gives `root` the width at which none of `wide` has to scroll. */
function widen(root: HTMLElement, wide: HTMLElement[], book: ReturnType<typeof styleBook>) {
  let left = wide;
  for (let round = 0; round < ROUNDS && left.length > 0; round++) {
    const width = root.offsetWidth;
    const missing = new Map(left.map((el) => [el, wideBy(el)]));
    // A part in one column of several gets only that column's share of what is added.
    const more = Math.max(
      ...left.map((el) => {
        const share = Math.min(3, Math.max(1, width / Math.max(1, el.offsetWidth)));
        return Math.ceil((missing.get(el) ?? 0) * share);
      })
    );
    const next = Math.min(WIDEST, width + more);
    if (next <= width) return;
    book.set(root, { width: `${next}px`, "max-width": "none", "flex-shrink": "0" });
    // One that stays as short of room as it was can't be helped by more of it.
    left = left.filter((el) => {
      const now = wideBy(el);
      return now > SLACK && now < (missing.get(el) ?? 0) * 0.95;
    });
  }
}
