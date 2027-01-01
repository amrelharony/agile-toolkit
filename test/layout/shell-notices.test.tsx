import { readFileSync } from "node:fs";
import path from "node:path";
import { useLayoutEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dockColumnSlotsFor, isDockColumn } from "@/app/(tools)/canvas/lib/thumb-dock-layout";
import { ShellNotices } from "@/components/layout/shell-notices";
import { NewerCopyBanner } from "@/components/data/newer-copy-banner";
import { StorageHealthBanner } from "@/components/data/storage-health-banner";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";
import {
  SHELL_NOTICES_ATTR,
  SHELL_NOTICE_EVENT,
  SHELL_NOTICE_VAR,
} from "@/lib/layout/shell-notices";
import { useNewerCopy } from "@/lib/stores/newer-copy";
import { useStorageHealth } from "@/lib/stores/storage-health";
import { cssPx } from "./css-px";

/**
 * The app's notices around the site header: above it the browser having
 * stopped saving and a newer copy kept aside, under it the one about sync
 * (header-shell-polish.test). On the canvas, whose board fills the screen
 * under the header on a page that can't scroll, one pushed the board's bottom
 * bar (zoom, Help, Ask Amr) off the screen until it was closed. Their height
 * is on <html> now, and the board leaves it out (canvas-stage.test), as do the
 * sheets and dialogs over it and Amr's panel.
 */

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
const published = () => document.documentElement.style.getPropertyValue(SHELL_NOTICE_VAR);

/** jsdom has no layout: an element is as tall as its data-h says. */
function boxesByAttribute() {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const height = Number(this.getAttribute("data-h") ?? 0);
    return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, width: 0, height } as DOMRect;
  });
}

/** The browser's ResizeObserver, told by the test when an element has changed size. */
class Sizes {
  static all: Sizes[] = [];
  watched = new Set<Element>();
  constructor(private readonly changed: ResizeObserverCallback) {
    Sizes.all.push(this);
  }
  observe(el: Element) {
    this.watched.add(el);
  }
  unobserve(el: Element) {
    this.watched.delete(el);
  }
  disconnect() {
    this.watched.clear();
  }
}
function resize(el: Element, height: number) {
  el.setAttribute("data-h", String(height));
  for (const s of Sizes.all) {
    if (s.watched.has(el)) s["changed"]([], s as unknown as ResizeObserver);
  }
}

/** Let the MutationObserver, which reports in a microtask, run. */
const settled = () => act(async () => {});

/** Both of the app's notices, up at once. */
function renderBoth() {
  useStorageHealth.setState({ writeFailed: true, dismissed: false });
  useNewerCopy.setState({
    found: { key: "agile-toolkit:workspace", version: 99, keptAside: true, earlier: false },
    dismissed: false,
  });
  render(
    <ShellNotices>
      <StorageHealthBanner />
      <NewerCopyBanner />
    </ShellNotices>
  );
}

beforeEach(() => {
  Sizes.all = [];
  vi.stubGlobal("ResizeObserver", Sizes);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  useNewerCopy.setState({ found: null, dismissed: false });
  useStorageHealth.setState({ writeFailed: false, dismissed: false });
});

describe("the notices' height, on <html>", () => {
  beforeEach(boxesByAttribute);

  it("is theirs together, as they come and go, and isn't there without one", async () => {
    const { rerender } = render(<ShellNotices>{null}</ShellNotices>);
    expect(published()).toBe("");

    rerender(
      <ShellNotices>
        <div key="saving" data-h="61" />
        <div key="newer" data-h="81" />
      </ShellNotices>
    );
    await settled();
    expect(published()).toBe("142px");

    rerender(
      <ShellNotices>
        <div key="newer" data-h="81" />
      </ShellNotices>
    );
    await settled();
    expect(published()).toBe("81px");

    rerender(<ShellNotices>{null}</ShellNotices>);
    await settled();
    expect(published()).toBe("");
  });

  it("only measures the header for groups with a notice, including one that appears later", async () => {
    const view = (above: boolean, below: boolean) => (
      <>
        <ShellNotices>{above && <div data-h="61" />}</ShellNotices>
        <header data-chrome="header" data-h="56" />
        <ShellNotices>{below && <div data-h="44" />}</ShellNotices>
      </>
    );
    const { rerender } = render(view(false, false));
    const header = screen.getByRole("banner");
    const watching = () => Sizes.all.filter((s) => s.watched.has(header));
    expect(watching()).toHaveLength(0);

    rerender(view(true, false));
    await settled();
    expect(watching()).toHaveLength(1);
    expect(published()).toBe("61px");

    rerender(view(false, true));
    await settled();
    expect(watching()).toHaveLength(1);
    expect(published()).toBe("44px");

    rerender(view(false, false));
    await settled();
    expect(watching()).toHaveLength(0);
    expect(published()).toBe("");
  });

  it("is there before the first paint, for a notice that is there from the start", () => {
    // Read as the page's own parts read it: in the commit that shows them.
    let first: string | undefined;
    function Board() {
      useLayoutEffect(() => {
        first = published();
      }, []);
      return null;
    }
    render(
      <>
        <ShellNotices>
          <div data-h="61" />
        </ShellNotices>
        <Board />
      </>
    );
    expect(first).toBe("61px");
  });

  it("counts the ones above the header and the one under it together, and forgets a place that goes", () => {
    const above = (
      <ShellNotices key="above">
        <div data-h="61" />
      </ShellNotices>
    );
    const under = (
      <ShellNotices key="under">
        <div data-h="44" />
      </ShellNotices>
    );
    const { rerender, unmount } = render(<>{[above, under]}</>);
    expect(published()).toBe("105px");
    rerender(<>{[under]}</>);
    expect(published()).toBe("44px");
    rerender(<>{[above, under]}</>);
    expect(published()).toBe("105px");
    // Both at once, as the shell goes.
    unmount();
    expect(published()).toBe("");
  });

  it("follows a notice whose words wrap onto more lines, one that came later too", async () => {
    const { rerender } = render(<ShellNotices>{null}</ShellNotices>);
    rerender(
      <ShellNotices>
        <div data-testid="notice" data-h="61" />
      </ShellNotices>
    );
    await settled();
    resize(screen.getByTestId("notice"), 157);
    expect(published()).toBe("157px");
  });

  it("goes with the shell", () => {
    const { unmount } = render(
      <ShellNotices>
        <div data-h="61" />
      </ShellNotices>
    );
    unmount();
    expect(published()).toBe("");
  });

  it("is the box around them where the page gives them one, which they scroll in", () => {
    const { container } = render(
      <ShellNotices>
        <div data-h="317" />
        <div data-h="361" />
      </ShellNotices>
    );
    expect(published()).toBe("678px");
    // A board page: capped at half of a 667 px screen.
    resize(container.firstElementChild!, 333.5);
    expect(published()).toBe("333.5px");
    // And an ordinary page again.
    resize(container.firstElementChild!, 0);
    expect(published()).toBe("678px");
  });

  it("is told of on the document each time it changes, and only then", async () => {
    const told = vi.fn(() => published());
    document.addEventListener(SHELL_NOTICE_EVENT, told);
    try {
      const { rerender } = render(<ShellNotices>{null}</ShellNotices>);
      expect(told).not.toHaveBeenCalled();
      rerender(
        <ShellNotices>
          <div data-testid="notice" data-h="61" />
        </ShellNotices>
      );
      await settled();
      resize(screen.getByTestId("notice"), 61);
      expect(told.mock.results.map((r) => r.value)).toEqual(["61px"]);
      resize(screen.getByTestId("notice"), 81);
      rerender(<ShellNotices>{null}</ShellNotices>);
      await settled();
      expect(told.mock.results.map((r) => r.value)).toEqual(["61px", "81px", ""]);
    } finally {
      document.removeEventListener(SHELL_NOTICE_EVENT, told);
    }
  });

  it("still counts them in a browser with no ResizeObserver", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    render(
      <ShellNotices>
        <div data-h="61" />
      </ShellNotices>
    );
    expect(published()).toBe("61px");
  });
});

describe("the notices in the shell", () => {
  it("are both counted, above everything else in the page's column", () => {
    const shell = read("src/components/layout/app-shell.tsx");
    expect(shell).toMatch(
      /<ShellNotices>\s*<StorageHealthBanner \/>\s*<NewerCopyBanner \/>\s*<\/ShellNotices>/
    );
    // Neither is mounted a second time, outside it.
    expect(shell.match(/<StorageHealthBanner\b/g)).toHaveLength(1);
    expect(shell.match(/<NewerCopyBanner\b/g)).toHaveLength(1);
    expect(shell.indexOf("<ShellNotices>")).toBeLessThan(shell.indexOf("<Header"));
  });

  it("have no box around them, so the storage warning sticks for the whole page", () => {
    useStorageHealth.setState({ writeFailed: true, dismissed: false });
    const { container } = render(
      <ShellNotices>
        <StorageHealthBanner />
      </ShellNotices>
    );
    const around = container.firstElementChild!;
    expect(around).toHaveAttribute(SHELL_NOTICES_ATTR);
    expect(around.className).toBe("contents");
    expect(screen.getByRole("alert").parentElement).toHaveClass("sticky", "top-0");
  });
});

/** The declarations of a rule of globals.css, by its selector. */
function rule(selector: string, css = read("src/app/globals.css")): string {
  const at = css.indexOf(`\n${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at)).replace(/\s+/g, " ");
}

/** The same of one in the phone's own block (by its screen), and not after it. */
function phoneRule(selector: string): string {
  const css = read("src/app/globals.css");
  const from = css.indexOf(`@media ${COMPACT_BOARD_MEDIA} {`);
  expect(from).toBeGreaterThan(-1);
  return rule(`  ${selector}`, css.slice(from, css.indexOf("\n}\n", from)));
}

/** The max-height in some declarations. */
function maxHeight(declarations: string): string {
  return /max-height: ([^;]*);/.exec(declarations)![1].replace(/\( /g, "(").replace(/ \)/g, ")");
}

describe("the notices on a board page", () => {
  it("have half the screen at most, and scroll in it: no notice leaves no board, or no way to its buttons", () => {
    const around = rule(`html:has([data-board-page]) [${SHELL_NOTICES_ATTR}]`);
    expect(around).toContain("display: block;");
    expect(around).toContain("flex: none;");
    // vh first, for a browser that doesn't know dvh.
    expect(around).toMatch(/max-height: 50vh; max-height: 50dvh;/);
    expect(around).toContain("overflow-y: auto;");
    // The one under the header a quarter: the two together still leave a board.
    // No heavier than a phone's own limit, which comes after it (:where()), or
    // that one never reached this notice.
    const quarter = `html:has([data-board-page]) [${SHELL_NOTICES_ATTR}] ~ :where([${SHELL_NOTICES_ATTR}])`;
    expect(rule(quarter)).toMatch(/max-height: 25vh; max-height: 25dvh;/);
    const css = read("src/app/globals.css");
    expect(css.indexOf(quarter)).toBeLessThan(css.indexOf(`@media ${COMPACT_BOARD_MEDIA} {`));
    // Nothing sticks inside that box, over the notice after it.
    expect(rule(`html:has([data-board-page]) [${SHELL_NOTICES_ATTR}] > *`)).toContain(
      "position: relative;"
    );
  });

  it("leave a phone's board room for Amr in its dock: upright at any text size, on its side at the usual one", () => {
    const at = `[${SHELL_NOTICES_ATTR}]`;
    const most = maxHeight(phoneRule(`html:has([data-board-page]) ${at}`));
    // The same where the board is told to be a phone's.
    expect(maxHeight(rule(`html[data-board-compact] ${at}`))).toBe(most);
    for (const [w, h, rem, home] of [
      [667, 375, 16, 0],
      [568, 320, 16, 0],
      // A small Android phone on its side, its browser's bars taking the rest.
      [780, 280, 16, 0],
      [780, 276, 16, 0],
      // An iPhone on its side, over its home indicator.
      [844, 340, 16, 21],
      [844, 390, 16, 21],
      [812, 375, 16, 21],
      [375, 667, 32, 0],
      [390, 664, 32, 34],
      [320, 568, 32, 0],
    ]) {
      const cap = cssPx(most, { vh: h, rem, env: { "safe-area-inset-bottom": home } });
      // The board stops at the home indicator too (use-board-fill-screen).
      const board = h - cap - home;
      // As a row it always has him; as a column from a height.
      const amr = !isDockColumn(w, board) || dockColumnSlotsFor(board, rem).includes("amr");
      expect(amr, `${w}x${h}, ${rem} px text`).toBe(true);
      // And a line of the notice at least, to scroll and to close it from.
      expect(cap, `${w}x${h}, ${rem} px text`).toBeGreaterThanOrEqual(3 * rem);
    }
  });

  it("take turns on a phone: the one under the header once those above it are closed", () => {
    const at = `[${SHELL_NOTICES_ATTR}]`;
    const turns = `${at}:has(> *) ~ ${at}`;
    expect(phoneRule(`html:has([data-board-page]) ${turns}`)).toContain("display: none;");
    expect(rule(`html[data-board-compact] ${turns}`)).toContain("display: none;");
    // On a wider screen there is room for both.
    const css = read("src/app/globals.css");
    expect(css.split(`${turns} {`)).toHaveLength(3);
  });
});

describe("the notices while presenting", () => {
  it("the newer copy waits, off the shared screen; the browser not saving is still said", () => {
    expect(rule('html[data-presenting="true"] [data-chrome]')).toContain(
      "display: none !important;"
    );
    renderBoth();
    expect(screen.getByRole("status").closest("[data-chrome]")).not.toBeNull();
    expect(screen.getByRole("alert").closest("[data-chrome]")).toBeNull();
  });
});

describe("the notices on a phone", () => {
  it("give the words a line of their own, and the buttons one word, named in full", () => {
    renderBoth();
    // Squeezed beside the first button, they stood 317 px tall on a 375 px phone.
    for (const row of [screen.getByRole("alert"), screen.getByRole("status")]) {
      const words = row.querySelector("p")!.parentElement!;
      expect(words.parentElement).toBe(row);
      expect(row).toHaveClass("flex-wrap");
      expect(words).toHaveClass("min-w-0", "flex-1", "basis-72");
      // The icon, or Amr in its place, stays beside the words.
      expect(words.querySelectorAll("svg, img")).toHaveLength(1);
      // The buttons go under them together: one by one, the X stood alone.
      const buttons = words.nextElementSibling!;
      expect(buttons).toBe(row.lastElementChild);
      expect(buttons).toHaveClass("flex", "flex-wrap");
      expect(row.querySelectorAll("button")).toHaveLength(buttons.children.length);
      expect(buttons.children.length).toBeGreaterThan(1);
    }
    for (const verb of ["Download", "Discard"]) {
      const button = screen.getByRole("button", { name: `${verb} the newer copy` });
      const rest = button.querySelector(".max-lg\\:sr-only");
      expect(rest).toHaveTextContent("the newer copy");
      expect(button.textContent?.replace(rest!.textContent!, "").trim()).toBe(verb);
    }
  });
});
