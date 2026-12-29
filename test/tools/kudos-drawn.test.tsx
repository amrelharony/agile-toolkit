/**
 * The wall and what stands round the cards: each card hangs its own way, always
 * the same, and the printed card itself is never touched; a pile shows its edges
 * while it is closed; the habits and designs are small cards in the print's colours.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { CardPicker } from "@/app/(tools)/kudos/components/card-picker";
import { Envelope } from "@/app/(tools)/kudos/components/envelope";
import { KudosBeacon } from "@/app/(tools)/kudos/components/kudos-beacon";
import { KudosWall } from "@/app/(tools)/kudos/components/kudos-wall";
import { Pinned } from "@/app/(tools)/kudos/components/pinned";
import { NotThankedSection } from "@/app/(tools)/kudos/not-thanked-section";
import { designsByHabit } from "@/lib/kudos/card-designs";
import { HABIT_ART } from "@/lib/ink/drawings/options/kudos";
import type { Kudos } from "@/lib/stores/workspace-types";

vi.mock("@/hooks/use-media-query", async (original) => ({
  ...(await original<object>()),
  usePrefersReducedMotion: () => true,
}));

const kudos = (id: string, over: Partial<Kudos> = {}): Kudos =>
  ({
    id,
    category: "helpfulness",
    toName: "Sara",
    fromName: "Omar",
    message: `Thanks ${id}`,
    sentAt: `2026-11-${id}T10:00:00.000Z`,
    ...over,
  }) as Kudos;
const tilt = (el: Element) => (el as HTMLElement).style.getPropertyValue("--tilt");
const noop = () => {};

describe("a card on the wall", () => {
  it("hangs its own way, the same every time, and no further than 1.2 degrees", () => {
    const at = (id: string) => {
      const { container, unmount } = render(<Pinned id={id}>card</Pinned>);
      const value = tilt(container.querySelector("[data-pinned]")!);
      unmount();
      return value;
    };
    const all = Array.from({ length: 60 }, (_, i) => at(`k${i}`));
    expect(at("k3")).toBe(all[3]);
    expect(new Set(all).size).toBeGreaterThan(8);
    for (const value of all) expect(Math.abs(parseFloat(value))).toBeLessThanOrEqual(1.2);
  });

  it("tilts round the printed card, never on it", () => {
    const { container } = render(<KudosWall kudos={[kudos("10")]} />);
    const card = container.querySelector<HTMLElement>("[data-kudos-id]")!;
    expect(card.closest("[data-pinned]")).not.toBe(card);
    expect(card.querySelector("[data-pinned], [data-ink]")).toBeNull();
  });

  it("hangs straight when it is yours, so the ring round it fits", () => {
    const { container } = render(
      <KudosWall kudos={[kudos("10", { toProfileId: "me" })]} highlightToProfileId="me" />
    );
    expect(tilt(container.querySelector("[data-pinned]")!)).toBe("0deg");
  });

  it("shows a pile's edges, two at most, until it is opened", () => {
    const pile = ["11", "12", "13", "14"].map((id) => kudos(id, { llmDedupGroup: "10" }));
    const edges = () => document.querySelectorAll("[data-edge]").length;
    const { rerender } = render(<KudosWall kudos={[kudos("10"), pile[0]]} />);
    expect(edges()).toBe(1);
    rerender(<KudosWall kudos={[kudos("10"), ...pile]} />);
    expect(edges()).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "Show +4 similar" }));
    expect(edges()).toBe(0);
  });
});

describe("choosing a card", () => {
  it("shows each habit as a card in its printed colour, and ticks one", () => {
    render(
      <CardPicker design="ep-07" remindsOf={null} onDesignChange={noop} onRemindsOfChange={noop} />
    );
    const group = screen.getByRole("group", { name: "Card" });
    for (const theme of designsByHabit()) {
      const tile = within(group).getByRole("button", { name: theme.habit });
      const art = tile.querySelector("[data-ink]")!;
      expect(art).toHaveAttribute("data-ink", HABIT_ART[theme.habit].name);
      expect(art.parentElement).toHaveStyle({ background: theme.colour });
    }
    const chosen = group.querySelectorAll("[data-chosen]");
    expect(chosen).toHaveLength(1);
    expect(chosen[0].closest("button")).toHaveAttribute("aria-pressed", "true");
  });
});

describe("round the wall", () => {
  beforeAll(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
  });

  it("gives everyone not thanked yet the same blank card, and no number", () => {
    render(
      <NotThankedSection
        members={[
          { memberId: "a", name: "Ana Souza" },
          { memberId: "b", name: "Ben" },
        ]}
        rosterSize={4}
        windowLabel="so far"
        mode="all"
        onMode={noop}
        sprints={[]}
        selectedSprintId={undefined}
        onSelectSprint={noop}
      />
    );
    const rows = within(screen.getByRole("list", { name: "Not thanked yet" })).getAllByRole(
      "listitem"
    );
    const cards = rows.map((row) => row.querySelector("[data-blank-card]")!.outerHTML);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toBe(cards[1]);
    for (const row of rows) expect(row.textContent).not.toMatch(/\d/);
  });

  it("keeps the bell quiet while there is nothing new", () => {
    render(<KudosBeacon />);
    const beacon = screen.getByRole("button", { name: "Kudos beacon" });
    expect(beacon.querySelector("[data-ink]")).toHaveAttribute("data-ink", "kudos-bell");
  });

  it("draws the envelope outside the card, and out of the way", () => {
    const { container } = render(<Envelope>card</Envelope>);
    const envelope = container.querySelector("[data-envelope]")!;
    expect(envelope).toHaveAttribute("aria-hidden", "true");
    expect(envelope).toHaveClass("pointer-events-none");
  });
});
