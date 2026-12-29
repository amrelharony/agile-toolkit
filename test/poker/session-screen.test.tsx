import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import type { Session } from "@/app/(tools)/planning-poker/types";

/**
 * SessionScreen behaviour shared by the owner and guest clients: any card
 * on the deck can be accepted as the estimate (not just numbers, and not
 * only the ones voted), leaving a session with stories asks first, and the
 * voting deck is a keyboard-operable radiogroup. Its small controls are
 * 44px tap targets on touch screens.
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/lib/sonification/emit", () => ({ emit: () => {} }));

// Keep each motion.<tag> as its real element (the deck must be buttons),
// minus the animation-only props.
vi.mock("framer-motion", async () => {
  const React = await import("react");
  const motionProps = new Set([
    "initial",
    "animate",
    "exit",
    "transition",
    "layout",
    "whileHover",
    "whileTap",
  ]);
  const strip = (props: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(props).filter(([key]) => !motionProps.has(key)));
  const cache = new Map<string, unknown>();
  const component = (tag: string) => {
    if (!cache.has(tag)) {
      const C = React.forwardRef<HTMLElement, Record<string, unknown>>((props, ref) =>
        React.createElement(tag, { ...strip(props), ref })
      );
      C.displayName = `Motion(${tag})`;
      cache.set(tag, C);
    }
    return cache.get(tag);
  };
  return {
    AnimatePresence: ({ children }: { children: ReactNode }) => children,
    motion: new Proxy({}, { get: (_target, tag: string) => component(tag) }),
  };
});

import { SessionScreen } from "@/app/(tools)/planning-poker/session-screen";

const HOST = "host-1";

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    roomCode: "ABC234",
    sessionName: "Sprint Planning",
    scale: ["1", "2", "3", "5", "8", "13", "21", "?", "∞"],
    scaleType: "fibonacci",
    host: "Scrum Master",
    hostId: HOST,
    participants: [{ id: HOST, name: "Scrum Master", vote: null }],
    stories: [{ id: "s1", title: "Login page", finalEstimate: null }],
    currentStoryIdx: 0,
    revealed: false,
    ...overrides,
  };
}

function Harness({
  initial,
  onLeave = () => {},
  leaveClearsSession,
}: {
  initial: Session;
  onLeave?: () => void;
  leaveClearsSession?: boolean;
}) {
  const [session, setSession] = useState(initial);
  return (
    <SessionScreen
      session={session}
      onUpdateSession={(updater) => setSession((s) => updater(s))}
      localParticipantId={HOST}
      isHost
      onLeave={onLeave}
      leaveClearsSession={leaveClearsSession}
    />
  );
}

/** The cards on offer to accept, and the one picked. */
function acceptOptions(): { cards: string[]; picked: string | null } {
  const group = screen.getByRole("radiogroup", { name: "Estimate to accept" });
  const radios = within(group).getAllByRole("radio");
  return {
    cards: radios.map((r) => r.textContent ?? ""),
    picked: radios.find((r) => r.getAttribute("aria-checked") === "true")?.textContent ?? null,
  };
}

describe("the revealed round's figures", () => {
  const reveal = (votes: string[]) =>
    render(
      <Harness
        initial={makeSession({
          revealed: true,
          participants: votes.map((vote, i) => ({ id: i ? `p${i}` : HOST, name: `P${i}`, vote })),
        })}
      />
    );
  const mode = () => screen.queryByText("Mode")?.nextElementSibling?.textContent ?? null;

  it("shows the card played most as the mode", () => {
    reveal(["5", "8", "5", "3"]);
    expect(mode()).toBe("5");
  });

  it("shows no mode when no card was played more than the others", () => {
    reveal(["8", "1"]);
    expect(mode()).toBeNull();
    expect(screen.getByText("Average").nextElementSibling?.textContent).toBe("4.5");
  });
});

describe("accepting an estimate", () => {
  it("offers T-shirt sizes and commits the chosen one", () => {
    render(
      <Harness
        initial={makeSession({
          scale: ["XS", "S", "M", "L", "XL", "XXL", "?"],
          scaleType: "tshirt",
          revealed: true,
          participants: [
            { id: HOST, name: "Scrum Master", vote: "M" },
            { id: "p2", name: "Dev", vote: "S" },
            { id: "p3", name: "QA", vote: "?" },
          ],
        })}
      />
    );

    // Every size on the deck in scale order, never the "?" card; the
    // middle of S and M (the higher one) is picked to start with.
    expect(acceptOptions()).toEqual({ cards: ["XS", "S", "M", "L", "XL", "XXL"], picked: "M" });

    fireEvent.click(screen.getByRole("button", { name: "Accept M" }));

    expect(screen.getByText(/Final estimate/).textContent).toContain("M");
    // The queue row (not its Edit / Delete buttons) shows the estimate.
    const queueItem = screen.getByRole("button", { name: /^Login page/ });
    expect(queueItem.textContent).toContain("M");
  });

  it("sorts numbers ascending and skips the non-estimate cards", () => {
    render(
      <Harness
        initial={makeSession({
          revealed: true,
          participants: [
            { id: HOST, name: "Scrum Master", vote: "8" },
            { id: "p2", name: "Dev", vote: "13" },
            { id: "p3", name: "QA", vote: "3" },
            { id: "p4", name: "PO", vote: "∞" },
            { id: "p5", name: "UX", vote: "8" },
          ],
        })}
      />
    );
    // Deck order, without "?" and "∞"; 3, 8, 8, 13 suggest 8.
    expect(acceptOptions()).toEqual({
      cards: ["1", "2", "3", "5", "8", "13", "21"],
      picked: "8",
    });
  });
});

describe("leaving the session", () => {
  it("asks before leaving a session that has stories", () => {
    const onLeave = vi.fn();
    render(<Harness initial={makeSession()} onLeave={onLeave} leaveClearsSession />);

    fireEvent.click(screen.getByRole("button", { name: "Leave Session" }));
    expect(onLeave).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Leave this session?" });
    expect(dialog).toHaveTextContent(/cleared from this browser/);

    fireEvent.click(within(dialog).getByRole("button", { name: "Leave session" }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it("keeps the session when the confirmation is cancelled", () => {
    const onLeave = vi.fn();
    render(<Harness initial={makeSession()} onLeave={onLeave} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave Session" }));
    const dialog = screen.getByRole("dialog", { name: "Leave this session?" });
    expect(dialog).toHaveTextContent(/leave the live room/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(onLeave).not.toHaveBeenCalled();
  });

  it("leaves at once when there are no stories yet", () => {
    const onLeave = vi.fn();
    render(<Harness initial={makeSession({ stories: [] })} onLeave={onLeave} />);

    fireEvent.click(screen.getByRole("button", { name: "Leave Session" }));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a card that never arrived", () => {
  it("is left out of the verdict and the suggested estimate", () => {
    render(
      <Harness
        initial={makeSession({
          revealed: true,
          participants: [
            { id: HOST, name: "Scrum Master", vote: "5" },
            { id: "p2", name: "Dev", vote: "8" },
            { id: "p3", name: "QA", vote: "•" },
          ],
        })}
      />
    );
    expect(screen.queryByText(/couldn.t estimate/)).not.toBeInTheDocument();
  });
});

describe("the story queue", () => {
  it("keeps the votes when the story already up is picked again", () => {
    render(
      <Harness
        initial={makeSession({
          stories: [
            { id: "s1", title: "Login page", finalEstimate: null },
            { id: "s2", title: "Search", finalEstimate: null },
          ],
          participants: [
            { id: HOST, name: "Scrum Master", vote: "3" },
            { id: "p2", name: "Dev", vote: "5" },
          ],
        })}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /^Login page/ }));
    expect(screen.getByRole("button", { name: "Reveal (2/2)" })).toBeEnabled();
    // Another story still starts with nobody's vote.
    fireEvent.click(screen.getByRole("button", { name: /^Search/ }));
    expect(screen.getByRole("button", { name: "Reveal (0/2)" })).toBeDisabled();
  });
});

describe("voting deck", () => {
  it("is a radiogroup of focusable radio cards", () => {
    const session = makeSession({
      participants: [
        { id: HOST, name: "Scrum Master", vote: null },
        { id: "p2", name: "Dev", vote: "5" },
      ],
    });
    render(<Harness initial={session} />);

    const group = screen.getByRole("radiogroup", { name: "Your vote" });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(session.scale);
    for (const r of radios) expect(r.tagName).toBe("BUTTON");
    // Other participants' face-down cards are not controls.
    expect(screen.getAllByRole("radio")).toHaveLength(session.scale.length);

    // One tab stop: the first card until a vote is cast…
    expect(radios[0]).toHaveAttribute("tabindex", "0");
    expect(radios[1]).toHaveAttribute("tabindex", "-1");

    fireEvent.click(screen.getByRole("radio", { name: "5" }));
    const five = screen.getByRole("radio", { name: "5" });
    expect(five).toHaveAttribute("aria-checked", "true");
    // …then the checked card.
    expect(five).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("radio", { name: "1" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText(/You voted/).textContent).toContain("5");
  });

  it("moves focus between cards with the arrow keys", () => {
    render(<Harness initial={makeSession()} />);
    const radios = screen.getAllByRole("radio");

    radios[0].focus();
    fireEvent.keyDown(radios[0], { key: "ArrowRight" });
    expect(document.activeElement).toBe(radios[1]);

    fireEvent.keyDown(radios[1], { key: "ArrowLeft" });
    expect(document.activeElement).toBe(radios[0]);

    // Wraps around, and Home/End jump to the ends.
    fireEvent.keyDown(radios[0], { key: "ArrowLeft" });
    expect(document.activeElement).toBe(radios[radios.length - 1]);
    fireEvent.keyDown(radios[radios.length - 1], { key: "Home" });
    expect(document.activeElement).toBe(radios[0]);
    fireEvent.keyDown(radios[0], { key: "End" });
    expect(document.activeElement).toBe(radios[radios.length - 1]);

    // Moving focus never casts a vote.
    expect(radios.every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
  });

  it("names the icon-only story buttons", () => {
    render(<Harness initial={makeSession()} />);
    expect(screen.getByRole("button", { name: "Previous story" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next story" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add story" })).toBeInTheDocument();
  });
});

describe("phone layout", () => {
  // Every grid between the session root and a long participant name must cap
  // its single phone column (grid-cols-N, or an arbitrary template starting at
  // minmax(0,…)). An implicit auto track grows to the nowrap name's full width,
  // so at 360px every session card ran 26px past the screen edge.
  const capsItsColumn = (el: Element) =>
    Array.from(el.classList).some(
      (c) => /^grid-cols-\d+$/.test(c) || c.startsWith("grid-cols-[minmax(0,")
    );

  it("lets a long participant name truncate instead of widening the session", () => {
    const longName = "Omar Abdelrahman Mahmoud Elsayed";
    render(
      <Harness
        initial={makeSession({
          participants: [
            { id: HOST, name: "Scrum Master", vote: null },
            { id: "p2", name: "Priya", vote: null },
            { id: "p3", name: longName, vote: null },
          ],
        })}
      />
    );

    // The Votes card and the Participants list both show the name.
    const names = screen.getAllByText(longName);
    expect(names.length).toBeGreaterThanOrEqual(2);
    const grids = new Set<HTMLElement>();
    for (const name of names) {
      expect(name).toHaveClass("truncate");
      for (let el = name.parentElement; el; el = el.parentElement) {
        if (!el.classList.contains("grid")) continue;
        grids.add(el);
        expect(capsItsColumn(el), `uncapped grid: ${el.className}`).toBe(true);
      }
    }
    // The session's two-column grid is on the path, so the check ran, and the
    // side column keeps its 320px where the page has room for it.
    const session = Array.from(grids).find((g) =>
      g.classList.contains("@[52rem]:grid-cols-[minmax(0,1fr)_320px]")
    );
    expect(session).toBeDefined();
  });
});

describe("touch targets", () => {
  // jsdom has no layout, so check the classes: a 44px coarse-pointer minimum,
  // repeated at md: where the icon size's md:min-h-0 / md:min-w-0 would
  // otherwise win (md: rules come later in the stylesheet).
  const expectTouchTarget = (el: Element, axes: readonly ("h" | "w")[] = ["h", "w"]) => {
    const classes = Array.from(el.classList);
    for (const axis of axes) {
      expect(classes, el.className).toContain(`pointer-coarse:min-${axis}-11`);
      if (classes.some((c) => c.startsWith(`md:min-${axis}-`))) {
        expect(classes, el.className).toContain(`md:pointer-coarse:min-${axis}-11`);
      }
    }
  };
  const players = [
    { id: HOST, name: "Scrum Master", vote: null },
    { id: "p2", name: "Priya", vote: null },
  ];

  it("gives Remove from the room a 44px tap area on touch, keeping the dense size for a mouse", () => {
    render(
      <SessionScreen
        session={makeSession({ participants: players })}
        onUpdateSession={() => {}}
        localParticipantId={HOST}
        isHost
        onLeave={() => {}}
        onRemoveParticipant={() => {}}
      />
    );
    const remove = screen.getByRole("button", { name: "Remove Priya from the room" });
    expectTouchTarget(remove);
    expect(remove).toHaveClass("h-7", "w-7");
  });

  it("does the same for the facilitator's Remove player, the player field and Add player", () => {
    render(
      <SessionScreen
        session={makeSession({ participants: players })}
        onUpdateSession={() => {}}
        localParticipantId={HOST}
        isHost
        onLeave={() => {}}
        facilitator
      />
    );
    const remove = screen.getByRole("button", { name: "Remove Priya" });
    expectTouchTarget(remove);
    expect(remove).toHaveClass("h-7", "w-7");

    const name = screen.getByRole("textbox", { name: "Player name" });
    expectTouchTarget(name, ["h"]);
    expect(name).toHaveClass("h-9");
    const add = screen.getByRole("button", { name: "Add player" });
    expectTouchTarget(add, ["h"]);
    expect(add).toHaveClass("h-9");
  });

  it("covers the story queue's Edit and Delete in the session", () => {
    render(<Harness initial={makeSession()} />);
    expectTouchTarget(screen.getByRole("button", { name: "Edit Login page" }));
    expectTouchTarget(screen.getByRole("button", { name: "Delete Login page" }));
  });
});

describe("ink moment", () => {
  // Full consensus circles the card everyone played, by hand; the verdict
  // already says it, so the circle is decorative.
  const circle = (c: HTMLElement) => c.querySelector('[data-ink="highlight-circle"]');
  const revealed = (votes: (string | null)[]) =>
    makeSession({
      revealed: true,
      participants: votes.map((vote, i) => ({
        id: i === 0 ? HOST : `p${i}`,
        name: i === 0 ? "Scrum Master" : `Dev ${i}`,
        vote,
      })),
    });

  it("circles the agreed estimate when everyone played the same card", () => {
    const { container } = render(<Harness initial={revealed(["5", "5", "5"])} />);
    expect(screen.getByText("Full consensus")).toBeInTheDocument();
    const mark = circle(container)!;
    expect(mark).not.toBeNull();
    expect(mark).toHaveAttribute("aria-hidden", "true");
    // The circle sits on the card in the sentence, which still reads whole.
    expect(mark.parentElement).toHaveTextContent(/^5$/);
    expect(mark.closest("span.text-sm")).toHaveTextContent("Everyone played 5.");
  });

  it("circles nothing before the reveal, for near consensus, or when too few agree", () => {
    const cases: [string, Session][] = [
      ["not revealed", makeSession({ participants: [{ id: HOST, name: "SM", vote: "5" }] })],
      ["near consensus", revealed(["5", "8", "5"])],
      ["discussion needed", revealed(["2", "13"])],
      ["one estimate", revealed(["5", null])],
      ["many unsure", revealed(["5", "5", "?", "?"])],
    ];
    for (const [label, session] of cases) {
      const { container, unmount } = render(<Harness initial={session} />);
      expect(circle(container), label).toBeNull();
      unmount();
    }
  });
});
