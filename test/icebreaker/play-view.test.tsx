import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * The play page (P3.9 B2, /icebreaker/play): a phone's own bingo card from
 * the link (its code and marks kept in the address with replaceState, the
 * router's state kept, a reload keeping both), "Bingo!" said once, a
 * player's own escape clues by seat, an unreadable link said plainly; no
 * store, storage or history touched; and the escape answers never in its
 * import graph.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

import { BINGO_CALL_LINE, PlayView } from "@/app/(tools)/icebreaker/play/play-view";
import { bingoCard } from "@/lib/icebreaker/bingo";
import { dealClues, escapeChain } from "@/lib/icebreaker/escape-clues";
import { packBingo, packClues, readPlayHash } from "@/lib/icebreaker/play-pack";
import { ICEBREAKER_BINGO_NOTICE, ICEBREAKER_CLUES_NOTICE } from "@/lib/site/icebreaker-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const WORDS = Array.from({ length: 12 }, (_, i) => `Word ${i + 1}`);
const PACKED = packBingo({
  roundId: "ABCD2345",
  title: "Sprint",
  words: WORDS,
  size: 3,
  free: false,
})!;

function open(hash: string, state: unknown = { __next: "kept" }) {
  window.history.replaceState(state, "", `/icebreaker/play${hash}`);
  return render(<PlayView />);
}

const squares = () =>
  within(screen.getByRole("group", { name: "Your card" })).getAllByRole("button");

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("a bingo card", () => {
  it("makes its card from the link, and writes its code into the address with the router's state kept", async () => {
    open(`#bingo=${PACKED}`);
    expect(await screen.findByText(ICEBREAKER_BINGO_NOTICE)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Sprint" })).toBeInTheDocument();
    expect(squares()).toHaveLength(9);
    await waitFor(() => expect(window.location.hash).toMatch(/&c=[A-Z2-9]{6}&m=0$/));
    expect(window.history.state).toEqual({ __next: "kept" });
    const read = readPlayHash(window.location.hash);
    expect(read?.kind === "bingo" && read.code).toBeTruthy();
    // The card on screen is the one its code lays out.
    if (read?.kind === "bingo" && read.code) {
      const card = bingoCard(read.play, read.code);
      expect(squares().map((b) => b.textContent)).toEqual(card);
      expect(screen.getByText(read.code)).toBeInTheDocument();
    }
  });

  it("keeps its marks in the address, so a reload keeps the card and the marks", async () => {
    const view = open(`#bingo=${PACKED}`);
    await waitFor(() => expect(window.location.hash).toContain("&c="));
    fireEvent.click(squares()[4]);
    expect(squares()[4]).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(window.location.hash).toMatch(/&m=g$/)); // 2^4 = 16 = "g"
    const kept = window.location.hash;
    const words = squares().map((b) => b.textContent);
    view.unmount();

    render(<PlayView />);
    await waitFor(() => expect(squares()).toHaveLength(9));
    expect(squares().map((b) => b.textContent)).toEqual(words);
    expect(squares()[4]).toHaveAttribute("aria-pressed", "true");
    expect(window.location.hash).toBe(kept);
  });

  it("says Bingo once a line is full, and only once", async () => {
    open(`#bingo=${PACKED}&c=7KQ2MX&m=0`);
    await waitFor(() => expect(squares()).toHaveLength(9));
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("");
    for (const i of [0, 1, 2]) fireEvent.click(squares()[i]);
    expect(status).toHaveTextContent(BINGO_CALL_LINE);
    fireEvent.click(squares()[3]);
    expect(screen.getAllByText(BINGO_CALL_LINE)).toHaveLength(1);
    fireEvent.click(squares()[0]);
    expect(status).toHaveTextContent("");
  });

  it("says plainly when a link holds no whole card", async () => {
    open("#bingo=not-a-card");
    expect(await screen.findByText("This link doesn't hold a complete card.")).toBeInTheDocument();
    expect(
      screen.getByText("Ask the facilitator to send it again, and open the whole link.")
    ).toBeInTheDocument();
  });
});

describe("escape clues", () => {
  it("asks which player you are, shows that seat's clues by lock, and changes player", async () => {
    open(`#clues=${packClues("stuck-release", 3)}`);
    expect(await screen.findByText(ICEBREAKER_CLUES_NOTICE)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Your clues" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Which player are you?" })).toBeInTheDocument();
    expect(screen.getByText("No peeking at other numbers.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Player 2" }));
    const heading = screen.getByRole("heading", { name: "Player 2's clues" });
    await waitFor(() => expect(heading).toHaveFocus());
    const seat = dealClues(escapeChain("stuck-release"), 3)[1];
    for (const c of seat) expect(screen.getByText(c.text)).toBeInTheDocument();
    const other = dealClues(escapeChain("stuck-release"), 3)[0][0];
    expect(screen.queryByText(other.text)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Change player" }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Which player are you?" })).toHaveFocus()
    );
  });
});

describe("what it leaves alone", () => {
  it("writes nothing to any store or storage", async () => {
    const before = JSON.stringify(useWorkspaceStore.getState());
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    open(`#bingo=${PACKED}`);
    await waitFor(() => expect(window.location.hash).toContain("&c="));
    fireEvent.click(squares()[0]);
    await act(async () => {
      await Promise.resolve();
    });
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(JSON.stringify(useWorkspaceStore.getState())).toBe(before);
  });

  it("never reaches the escape answers, the catalog, the stores or the history logger", () => {
    const ROOT = process.cwd();
    const seen = new Set<string>();
    const queue = [
      path.join(ROOT, "src/app/(tools)/icebreaker/play/page.tsx"),
      path.join(ROOT, "src/app/(tools)/icebreaker/play/play-view.tsx"),
    ];
    const resolve = (spec: string, from: string): string | null => {
      const base = spec.startsWith("@/")
        ? path.join(ROOT, "src", spec.slice(2))
        : spec.startsWith(".")
          ? path.resolve(path.dirname(from), spec)
          : null;
      if (!base) return null;
      for (const ext of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
        if (existsSync(base + ext)) return base + ext;
      }
      return null;
    };
    while (queue.length) {
      const file = queue.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      // The shared UI kit is the toolkit's own; the walk follows the page's lib and app code.
      if (file.includes(`${path.sep}components${path.sep}`)) continue;
      const src = readFileSync(file, "utf8");
      const specs = Array.from(
        src.matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?\bfrom\s+["']([^"']+)["']/gm)
      ).map((m) => m[1]);
      for (const spec of specs) {
        const next = resolve(spec, file);
        if (next) queue.push(next);
      }
    }
    const rel = Array.from(seen).map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));
    expect(rel).toContain("src/lib/icebreaker/escape-clues.ts");
    for (const banned of [
      "src/lib/icebreaker/escape-locks.ts",
      "src/lib/constants/icebreakers.ts",
      "src/lib/icebreaker/games-store.ts",
      "src/lib/icebreaker/settings-store.ts",
      "src/app/(tools)/icebreaker/icebreaker-client.tsx",
      "src/lib/history/use-history-logger.ts",
      "src/lib/stores/workspace-store.ts",
    ]) {
      expect(rel, banned).not.toContain(banned);
    }
  });
});
