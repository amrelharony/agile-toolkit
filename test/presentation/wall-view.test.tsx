import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

/**
 * Wall mode on top of Present mode: large, refreshing by itself, nothing to
 * press, and gone when Present mode ends. The Sprint Cockpit wires its own
 * (P1.12); this is the reusable piece and its button.
 */

import {
  WALL_VIEW_MIN_REFRESH_MS,
  WallView,
  WallViewButton,
} from "@/components/presentation/wall-view";
import {
  PresentationController,
  usePresentation,
} from "@/components/presentation/presentation-mode";
import { PRESENTING_LAYER_ATTR } from "@/components/presentation/presenting-layer";

const NOW = Date.parse("2026-11-12T10:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({
    now: NOW,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
  act(() => usePresentation.getState().set(false));
});
afterEach(() => {
  vi.useRealTimers();
  act(() => usePresentation.getState().set(false));
});

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

const edit = vi.fn();

/** An example dashboard: what the Cockpit would put on the wall. */
function ExampleTiles({ n, now }: { n: number; now: number }) {
  return (
    <ul aria-label="Sprint tiles">
      <li>Done: {12 + n} points</li>
      <li>Refreshed {new Date(now).toISOString()}</li>
      <li>
        <button type="button" onClick={edit}>
          Edit
        </button>
      </li>
    </ul>
  );
}

describe("WallViewButton", () => {
  it("opens the wall in Present mode, large, with nothing to press", () => {
    edit.mockClear();
    render(
      <>
        <WallViewButton title="Sprint 42">
          {({ n, now }) => <ExampleTiles n={n} now={now} />}
        </WallViewButton>
        <PresentationController />
      </>
    );
    expect(document.querySelector("[data-wall-view]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Wall mode" }));
    expect(usePresentation.getState().presenting).toBe(true);
    expect(screen.getByRole("dialog", { name: "Sprint 42" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sprint 42" })).toHaveFocus();
    const content = document.querySelector("[data-wall-content]") as HTMLElement;
    expect(content).toHaveClass("pointer-events-none", "select-none");
    expect(content).toHaveTextContent("Done: 12 points");
    // A screen reader still reads it (not inert), but nothing takes focus or a click.
    expect(content).not.toHaveAttribute("inert");
    expect(screen.getByRole("list", { name: "Sprint tiles" })).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Edit" });
    expect(button).toHaveAttribute("tabindex", "-1");
    fireEvent.click(button);
    expect(edit).not.toHaveBeenCalled();
  });

  it("keeps re-rendered content out of the Tab order too", async () => {
    function Grows({ n }: { n: number }) {
      return (
        <div>
          {n > 0 && (
            <a href="/sprint" data-testid="later">
              Sprint
            </a>
          )}
        </div>
      );
    }
    render(
      <WallViewButton title="Sprint 42" refreshMs={5_000}>
        {({ n }) => <Grows n={n} />}
      </WallViewButton>
    );
    fireEvent.click(screen.getByRole("button", { name: "Wall mode" }));
    advance(5_000);
    // MutationObserver callbacks run as a microtask.
    await act(async () => {});
    expect(screen.getByTestId("later")).toHaveAttribute("tabindex", "-1");
  });

  it("makes the page underneath inert, and gives focus back to its button on close", () => {
    render(
      <>
        <main id="main-content">
          <WallViewButton title="Sprint 42">
            <p>Tiles</p>
          </WallViewButton>
        </main>
        <PresentationController />
      </>
    );
    const page = document.getElementById("main-content")!;
    const opener = screen.getByRole("button", { name: "Wall mode" });
    opener.focus();
    fireEvent.click(opener);
    expect(page).toHaveAttribute("inert");
    fireEvent.click(screen.getByRole("button", { name: /Exit presentation/ }));
    expect(page).not.toHaveAttribute("inert");
    expect(opener).toHaveFocus();
  });

  it("covers the app's notices and Amr's open chat, and keeps its corner for Exit", () => {
    render(
      <>
        <WallViewButton title="Sprint 42">
          <p>Tiles</p>
        </WallViewButton>
        <PresentationController />
      </>
    );
    const root = document.documentElement;
    expect(root).not.toHaveAttribute(PRESENTING_LAYER_ATTR);
    fireEvent.click(screen.getByRole("button", { name: "Wall mode" }));
    expect(root).toHaveAttribute(PRESENTING_LAYER_ATTR);
    const exit = screen.getByRole("button", { name: /Exit presentation/ });
    const wall = document.querySelector("[data-wall-view]")!;
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8").replace(
      /\s+/g,
      " "
    );
    // Exit stands under a notice; this one is behind the wall.
    expect(exit.className).toContain("var(--shell-notice-h,0px)");
    expect(css).toContain(`html[${PRESENTING_LAYER_ATTR}] { --shell-notice-h: 0px !important; }`);
    // A notice lifts the chat over the site's header (z-header, 100): not over
    // the wall, nor, as the floating card, over Exit and the soundboard.
    const presentingCard = `html[data-presenting="true"]:has([data-amr-layout="float"])`;
    const under = `:is(html[${PRESENTING_LAYER_ATTR}], ${presentingCard}) [data-amr-lifted] { z-index: `;
    const parts = css.replace(/\( /g, "(").replace(/ \)/g, ")").split(under);
    expect(parts).toHaveLength(2);
    const lifted = parseInt(parts[1], 10);
    const z = (el: Element) => Number(/(?:^|\s)z-\[(\d+)\]/.exec(el.className)?.[1]);
    expect(lifted).toBeLessThan(z(wall));
    expect(z(wall)).toBeLessThan(z(exit));

    fireEvent.click(exit);
    expect(root).not.toHaveAttribute(PRESENTING_LAYER_ATTR);
  });

  it("scrolls below lg instead of cutting the content off", () => {
    render(
      <WallViewButton title="Sprint 42">
        <p>Tiles</p>
      </WallViewButton>
    );
    fireEvent.click(screen.getByRole("button", { name: "Wall mode" }));
    expect(document.querySelector("[data-wall-view]")).toHaveClass("overflow-y-auto");
    const content = document.querySelector<HTMLElement>("[data-wall-content]")!;
    expect(content.style.overflow).toBe("");
    expect((content.firstElementChild as HTMLElement).style.cssText).toBe("");
  });

  it("never enlarges with zoom, which tears lines and letters apart in Safari", () => {
    const file = join(process.cwd(), "src/components/presentation/wall-view.tsx");
    expect(readFileSync(file, "utf8")).not.toContain("[zoom:");
  });

  it("refreshes by itself on its interval, and tells the page to re-read", () => {
    const onRefresh = vi.fn();
    render(
      <WallViewButton title="Sprint 42" refreshMs={30_000} onRefresh={onRefresh}>
        {({ n, now }) => <ExampleTiles n={n} now={now} />}
      </WallViewButton>
    );
    fireEvent.click(screen.getByRole("button", { name: "Wall mode" }));
    expect(onRefresh).not.toHaveBeenCalled();
    advance(30_000);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-wall-content]")).toHaveTextContent("Done: 13 points");
    expect(document.querySelector("[data-wall-content]")).toHaveTextContent(
      new Date(NOW + 30_000).toISOString()
    );
    advance(30_000);
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it("never refreshes faster than every 5 seconds", () => {
    const onRefresh = vi.fn();
    render(
      <WallViewButton title="Sprint 42" refreshMs={100} onRefresh={onRefresh}>
        <p>Tiles</p>
      </WallViewButton>
    );
    fireEvent.click(screen.getByRole("button", { name: "Wall mode" }));
    advance(WALL_VIEW_MIN_REFRESH_MS - 1);
    expect(onRefresh).not.toHaveBeenCalled();
    advance(1);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("closes with Present mode: Exit presentation, or Escape", () => {
    render(
      <>
        <WallViewButton title="Sprint 42">
          <p>Tiles</p>
        </WallViewButton>
        <PresentationController />
      </>
    );
    fireEvent.click(screen.getByRole("button", { name: "Wall mode" }));
    fireEvent.click(screen.getByRole("button", { name: /Exit presentation/ }));
    expect(document.querySelector("[data-wall-view]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Wall mode" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.querySelector("[data-wall-view]")).toBeNull();
    expect(usePresentation.getState().presenting).toBe(false);
  });
});

describe("WallView", () => {
  it("renders nothing while closed, and stops refreshing once closed", () => {
    const onRefresh = vi.fn();
    const { rerender } = render(
      <WallView open={false} onClose={() => {}} title="Sprint 42" onRefresh={onRefresh}>
        <p>Tiles</p>
      </WallView>
    );
    expect(document.querySelector("[data-wall-view]")).toBeNull();
    rerender(
      <WallView open onClose={() => {}} title="Sprint 42" onRefresh={onRefresh} refreshMs={10_000}>
        <p>Tiles</p>
      </WallView>
    );
    expect(screen.getByText("Tiles")).toBeInTheDocument();
    rerender(
      <WallView
        open={false}
        onClose={() => {}}
        title="Sprint 42"
        onRefresh={onRefresh}
        refreshMs={10_000}
      >
        <p>Tiles</p>
      </WallView>
    );
    advance(60_000);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(usePresentation.getState().presenting).toBe(false);
  });
});
