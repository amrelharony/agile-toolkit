import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useDockTimer } from "@/lib/timer/dock-timer";
import { LIBERATING_STRUCTURES_ACTIONS } from "@/lib/history/event-actions";
import { LS_INVITE_AI_SENDS, LS_INVITE_NOT_SAVED } from "@/lib/site/workshop-disclosure";

/**
 * The workshop catalog at 26 on the page (P3.8 a1): the From filter and its
 * words in the verdict and the Markdown, the run aids on an open card (the
 * question to ask, what to bring, the room, the tools that help, the
 * credit), and the invite AI through its answer without AI, with Undo, the
 * history it logs and the line that says what it sends, shown only while
 * the button sends.
 */

const h = vi.hoisted(() => ({
  canned: null as null | { invitations: string[]; tip?: string },
  inputs: [] as unknown[],
}));
const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn() }));
const logSpy = vi.hoisted(() => vi.fn());
const copySpy = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/utils/clipboard", () => ({ copyToClipboard: copySpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: logSpy }),
}));
// A canned answer stands in for a model's when a test sets one.
vi.mock("@/lib/ai/tasks/liberating-structures.lite", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai/tasks/liberating-structures.lite")>();
  return {
    ...actual,
    lsInviteTask: {
      ...actual.lsInviteTask,
      fallback: (input: Parameters<typeof actual.lsInviteFallback>[0]) => {
        h.inputs.push(input);
        return h.canned ?? actual.lsInviteFallback(input);
      },
    },
  };
});

import { LiberatingStructuresClient } from "@/app/(tools)/liberating-structures/liberating-structures-client";
import { structureLinks } from "@/app/(tools)/liberating-structures/components/structure-card";
import {
  NO_FILTERS,
  filterStructures,
  relaxLsFilter,
} from "@/app/(tools)/liberating-structures/filters";
import { LS_FILTER_NAME, lsVerdict } from "@/app/(tools)/liberating-structures/verdict";
import { toMarkdown } from "@/app/(tools)/liberating-structures/markdown";
import { LS_CATALOG, lsStructure } from "@/lib/liberating-structures/catalog";

const s = (id: string) => lsStructure(id)!;

async function mount() {
  const view = render(
    <TooltipProvider>
      <LiberatingStructuresClient />
    </TooltipProvider>
  );
  await act(async () => {
    await Promise.resolve();
  });
  return view;
}
const shownNames = () =>
  screen.queryAllByRole("button", { expanded: false }).map((b) => b.textContent ?? "");
const cardOf = (name: string) =>
  screen.getByRole("button", { name, expanded: true }).closest("[id^=ls-card-]") as HTMLElement;
/** Open a card and wait for its question panel to load. */
async function open(name: string) {
  fireEvent.click(screen.getByRole("button", { name, expanded: false }));
  await screen.findByLabelText("What's it for?");
  return cardOf(name);
}
const shownQuestion = (card: HTMLElement) => card.querySelector("blockquote")?.textContent;
const logged = (action: string) =>
  logSpy.mock.calls.filter(([a]) => a === action).map(([, payload]) => payload);
const undoOf = (label: string) => {
  const call = [...toastSpy.mock.calls].reverse().find((c) => c[0] === label);
  expect(call, `toast "${label}"`).toBeTruthy();
  return { options: call![1], undo: () => act(() => call![1].action.onClick()) };
};

// A card's question panel loads with next/dynamic. Warm it, so the first card
// a test opens does not pay the cold import inside open()'s wait.
beforeAll(async () => {
  await import("@/app/(tools)/liberating-structures/components/invite-panel");
});

beforeEach(() => {
  h.canned = null;
  h.inputs = [];
  toastSpy.mockReset();
  logSpy.mockReset();
  copySpy.mockClear();
  sessionStorage.clear();
  useDockTimer.setState({ timer: null });
  useWorkspaceStore.setState({ liberatingStructures: [], teamMembers: [] });
});
afterEach(() => {
  vi.unstubAllEnvs();
  window.history.replaceState({}, "", "/");
});

// ─────────────────────────────────────────────────────────────
describe("the From filter", () => {
  it("says where the formats come from in the verdict", () => {
    const other = { ...NO_FILTERS, family: "other" as const };
    expect(lsVerdict({ matches: filterStructures(LS_CATALOG, other), filters: other })).toBe(
      "4 structures fit from the other formats; How-Now-Wow is the quickest (20 min)."
    );
    const ls = { ...NO_FILTERS, purpose: "prioritize" as const, family: "ls" as const };
    expect(lsVerdict({ matches: filterStructures(LS_CATALOG, ls), filters: ls })).toBe(
      "1 structure fits to prioritize from the Liberating Structures: 25/10 Crowd Sourcing (30 min)."
    );
    expect(LS_FILTER_NAME.family).toBe("From");
  });

  it("names every structure that ties for the quickest", () => {
    const say = (...names: string[]) =>
      lsVerdict({
        matches: LS_CATALOG.filter((s) => names.includes(s.name)),
        filters: { ...NO_FILTERS, timing: "30+ min" },
      });
    expect(say("TRIZ", "Heard, Seen, Respected", "Critical Uncertainties")).toBe(
      "3 structures fit in 30 minutes or more; TRIZ and Heard, Seen, Respected are the quickest (35 min)."
    );
    // 55-70 min and 60 min plan the same hour.
    expect(say("What I Need From You (WINFY)", "Social Network Webbing")).toBe(
      "2 structures fit in 30 minutes or more; What I Need From You (WINFY) and Social Network Webbing are the quickest (about 60 min)."
    );
    expect(say("Troika Consulting", "Sparring", "Force Field", "25/10 Crowd Sourcing")).toBe(
      "4 structures fit in 30 minutes or more; 4 of them are the quickest (30 min)."
    );
  });

  it("is relaxed last on a tie, and named when it is the one to remove", () => {
    // Two people to prioritize from the other formats: removing People shows
    // two, Purpose one, From none.
    const twoOther = {
      ...NO_FILTERS,
      people: 2,
      purpose: "prioritize" as const,
      family: "other" as const,
    };
    expect(relaxLsFilter(LS_CATALOG, twoOther)).toEqual({ filter: "people", count: 2 });
    const connect = { ...NO_FILTERS, purpose: "connect" as const, family: "other" as const };
    const relax = relaxLsFilter(LS_CATALOG, connect);
    expect(relax).toEqual({ filter: "family", count: 5 });
    expect(lsVerdict({ matches: [], filters: connect, relax })).toBe(
      "No structure fits to connect people from the other formats. Remove the From filter to see 5."
    );
  });

  it("names the family in the Markdown, with the open format's run aids and credit", () => {
    const md = toMarkdown(
      {
        selected: s("ws-lightning-decision-jam"),
        favorites: [],
        filters: { ...NO_FILTERS, purpose: "prioritize", family: "other" },
      },
      new Date(2026, 10, 30)
    );
    expect(md).toContain("# Liberating Structures — 30 Nov 2026");
    expect(md).toContain("Filtered for: Prioritize, Other formats.");
    expect(md).toContain("## Lightning Decision Jam");
    expect(md).toContain(
      "- **Question to ask:** What's getting in the way of [the goal] right now?"
    );
    expect(md).toContain("- **Bring:** Sticky notes in two colours; Dot stickers; Markers");
    expect(md).toContain("- **Room:** A wall or whiteboard for the notes");
    expect(md).toContain("After AJ&Smart's Lightning Decision Jam · https://www.ajsmart.com/");
    const open = toMarkdown(
      { selected: s("ls-open-space"), favorites: [], filters: NO_FILTERS },
      new Date(2026, 10, 30)
    );
    expect(open).toContain("Liberating Structures were created by Henri Lipmanowicz");
    // The question as the open card shows it, when the page passes it.
    const filled = toMarkdown(
      {
        selected: s("ws-lightning-decision-jam"),
        favorites: [],
        filters: NO_FILTERS,
        question: "What's getting in the way of fewer late releases right now?",
      },
      new Date(2026, 10, 30)
    );
    expect(filled).toContain(
      "- **Question to ask:** What's getting in the way of fewer late releases right now?"
    );
    expect(filled).not.toContain("[the goal]");
    expect(
      toMarkdown({ selected: null, favorites: [], filters: { ...NO_FILTERS, family: "ls" } })
    ).toContain("Filtered for: Liberating Structures.");
  });

  it("shows the four other formats from the chips, and logs the change", async () => {
    await mount();
    const from = within(screen.getByRole("group", { name: "From" }));
    expect(from.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "All",
      "Liberating Structures",
      "Other formats",
    ]);
    fireEvent.click(from.getByRole("button", { name: "Other formats" }));
    expect(shownNames()).toEqual([
      "Lightning Decision Jam",
      "How-Now-Wow",
      "Sparring",
      "Force Field",
    ]);
    expect(
      screen.getByText(
        "4 structures fit from the other formats; How-Now-Wow is the quickest (20 min)."
      )
    ).toBeInTheDocument();
    expect(logged(LIBERATING_STRUCTURES_ACTIONS.FILTER_CHANGED)).toContainEqual({
      family: "other",
    });
    fireEvent.click(from.getByRole("button", { name: "Liberating Structures" }));
    expect(shownNames()).toHaveLength(22);
    fireEvent.click(from.getByRole("button", { name: "All" }));
    expect(shownNames()).toHaveLength(26);
  });

  it("is cleared with the others by Clear filters", async () => {
    await mount();
    fireEvent.click(
      within(screen.getByRole("group", { name: "From" })).getByRole("button", {
        name: "Other formats",
      })
    );
    fireEvent.click(
      within(screen.getByRole("group", { name: "Purpose" })).getByRole("button", {
        name: "Connect",
      })
    );
    expect(shownNames()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(shownNames()).toHaveLength(26);
    expect(
      within(screen.getByRole("group", { name: "From" })).getByRole("button", { name: "All" })
    ).toHaveAttribute("aria-pressed", "true");
  });
});

// ─────────────────────────────────────────────────────────────
describe("the run aids on an open card", () => {
  it("shows what to bring, the room, the tools that help and the credit", async () => {
    await mount();
    const card = await open("Lightning Decision Jam");
    const bring = within(card).getByText("What to bring").parentElement as HTMLElement;
    expect(
      within(bring)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(["Sticky notes in two colours", "Dot stickers", "Markers"]);
    expect(within(card).getByText("The room")).toBeInTheDocument();
    expect(within(card).getByText(/A wall or whiteboard for the notes/)).toBeInTheDocument();
    const tools = within(card).getByRole("list", {
      name: "Tools that help run Lightning Decision Jam",
    });
    expect(tools).toHaveTextContent("Place the ideas in Value vs Effort Matrix");
    expect(within(tools).getByRole("link", { name: "Value vs Effort Matrix" })).toHaveAttribute(
      "href",
      "/value-effort-matrix"
    );
    const credit = within(card).getByRole("link", {
      name: /After AJ&Smart's Lightning Decision Jam/,
    });
    expect(credit).toHaveAttribute("href", "https://www.ajsmart.com/");
    expect(credit).toHaveAttribute("target", "_blank");
    expect(within(card).queryByText(/^Source:/)).toBeNull();
    // The other formats say so on their card.
    expect(within(card).getByText("Other formats")).toBeInTheDocument();
  });

  it("credits the Liberating Structures by name only, with no licence", async () => {
    await mount();
    const card = await open("1-2-4-All");
    const credit = within(card).getByRole("link", {
      name: /Henri Lipmanowicz and Keith McCandless/,
    });
    expect(credit).toHaveAttribute("href", "https://www.liberatingstructures.com/");
    expect(credit.parentElement).not.toHaveTextContent(/CC BY|licen/i);
    expect(
      within(within(card).getByRole("list", { name: "Tools that help run 1-2-4-All" })).getByRole(
        "link",
        { name: "Team Mixer" }
      )
    ).toHaveAttribute("href", "/team-mixer");
  });

  it("names each linked tool by the registry and hides one the registry doesn't know", () => {
    const links = structureLinks({
      ...s("ls-troika"),
      links: ["team-mixer", "not-a-tool", "picker"],
    });
    expect(links).toEqual([
      { toolId: "team-mixer", lead: "Make the groups in", name: "Team Mixer", href: "/team-mixer" },
      { toolId: "picker", lead: "Pick who goes first in", name: "Picker", href: "/picker" },
    ]);
    expect(structureLinks({ ...s("ls-9-whys"), links: undefined })).toEqual([]);
  });
});

// ─────────────────────────────────────────────────────────────
describe("the question to ask", () => {
  it("says, from the workshop notices, what is and isn't saved", async () => {
    // Pinned here for the owner's approval of the wording (D14 b).
    expect(LS_INVITE_NOT_SAVED).toBe(
      "Optional. Neither box is saved, but Start a run (where the card offers it) keeps the question below in the run."
    );
    await mount();
    const card = await open("1-2-4-All");
    expect(within(card).getByLabelText("About the group")).toHaveAccessibleDescription(
      LS_INVITE_NOT_SAVED
    );
    expect(within(card).getAllByText(LS_INVITE_NOT_SAVED)).toHaveLength(1);
  });

  it("fills the card's question with what it's for, and copies it", async () => {
    await mount();
    const card = await open("1-2-4-All");
    expect(shownQuestion(card)).toBe("What ideas do you have for [the goal]?");
    fireEvent.change(within(card).getByLabelText("What's it for?"), {
      target: { value: "Fewer late releases" },
    });
    expect(shownQuestion(card)).toBe("What ideas do you have for fewer late releases?");
    await act(async () => {
      fireEvent.click(within(card).getByRole("button", { name: "Copy the question" }));
    });
    expect(copySpy).toHaveBeenCalledWith("What ideas do you have for fewer late releases?");
    // Echoed in place, never in a toast.
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it("exports the question the card shows, not the card's [bracket]", async () => {
    await mount();
    const exported = () => screen.getByTestId("export-markdown").textContent ?? "";
    const card = await open("1-2-4-All");
    await waitFor(() =>
      expect(exported()).toContain("- **Question to ask:** What ideas do you have for [the goal]?")
    );
    fireEvent.change(within(card).getByLabelText("What's it for?"), {
      target: { value: "Fewer late releases" },
    });
    await waitFor(() =>
      expect(exported()).toContain(
        "- **Question to ask:** What ideas do you have for fewer late releases?"
      )
    );
    // Another card opened: its own question, not the last card's.
    await open("TRIZ");
    await waitFor(() => expect(exported()).toContain("## TRIZ"));
    expect(exported()).not.toContain("fewer late releases");
    expect(exported()).toContain(
      "- **Question to ask:** If we wanted [the result] to fail completely, what would we do?"
    );
  });

  it("waits for what it's for before offering a question", async () => {
    await mount();
    const card = await open("TRIZ");
    const ask = within(card).getByRole("button", { name: "Use the card's question" });
    expect(ask).toHaveAttribute("aria-disabled", "true");
    expect(within(card).getByText("Say what it's for first.")).toBeInTheDocument();
    fireEvent.click(ask);
    expect(h.inputs).toEqual([]);
  });

  it("offers the card's question without AI, and Use keeps it following the goal", async () => {
    await mount();
    fireEvent.change(screen.getByLabelText(/People/), { target: { value: "8" } });
    const card = await open("1-2-4-All");
    fireEvent.change(within(card).getByLabelText("What's it for?"), {
      target: { value: "  Fewer late releases " },
    });
    fireEvent.change(within(card).getByLabelText("About the group"), {
      target: { value: "Half of us are remote" },
    });
    // AI is off here: no line about the AI service, and the button answers without it.
    expect(within(card).queryByText(LS_INVITE_AI_SENDS)).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Use the card's question" }));
    expect(h.inputs).toEqual([
      {
        structureId: "ls-1-2-4-all",
        goal: "Fewer late releases",
        context: "Half of us are remote",
        people: 8,
      },
    ]);
    const list = await within(card).findByRole("region", { name: "Ways to ask it" });
    expect(within(list).getByText(/Suggested without AI/)).toBeInTheDocument();
    fireEvent.click(
      within(list).getByRole("button", {
        name: "Use: What ideas do you have for fewer late releases?",
      })
    );
    expect(within(card).queryByRole("region", { name: "Ways to ask it" })).toBeNull();
    expect(within(card).getByRole("button", { name: "Copy the question" })).toHaveFocus();
    expect(logged(LIBERATING_STRUCTURES_ACTIONS.INVITE_ACCEPTED)).toEqual([
      { structureId: "ls-1-2-4-all", source: "fallback" },
    ]);

    // The card's own question isn't held: nothing was replaced, and the
    // shown and copied question still follows "What's it for?".
    expect(toastSpy).not.toHaveBeenCalled();
    fireEvent.change(within(card).getByLabelText("What's it for?"), {
      target: { value: "Calmer releases" },
    });
    expect(shownQuestion(card)).toBe("What ideas do you have for calmer releases?");
    await act(async () => {
      fireEvent.click(within(card).getByRole("button", { name: "Copy the question" }));
    });
    expect(copySpy).toHaveBeenLastCalledWith("What ideas do you have for calmer releases?");
  });

  it("says what Ask Amr sends while it will send", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    await mount();
    const card = await open("Force Field");
    // AI is on for this visitor: the line names what Ask Amr sends, once.
    expect(within(card).getAllByText(LS_INVITE_AI_SENDS)).toHaveLength(1);
    expect(
      within(card).getByRole("button", { name: "Ask Amr for the question" })
    ).toBeInTheDocument();
  });

  it("takes a canned answer as alternatives: one pick, no Use all, with its tip", async () => {
    h.canned = {
      invitations: [
        "What pushes us toward trunk-based work, and what pulls us back?",
        "Which forces make trunk-based work hard for us today?",
      ],
      tip: "Ask it standing at the flip chart.",
    };
    await mount();
    const card = await open("Force Field");
    fireEvent.change(within(card).getByLabelText("What's it for?"), {
      target: { value: "Trunk-based development" },
    });
    fireEvent.click(within(card).getByRole("button", { name: "Use the card's question" }));
    const list = await within(card).findByRole("region", { name: "Ways to ask it" });
    expect(within(list).queryByRole("button", { name: /Use all/ })).toBeNull();
    expect(within(card).getByText("Tip: Ask it standing at the flip chart.")).toBeInTheDocument();
    fireEvent.click(
      within(list).getByRole("button", {
        name: "Use: Which forces make trunk-based work hard for us today?",
      })
    );
    expect(shownQuestion(card)).toBe("Which forces make trunk-based work hard for us today?");
    expect(within(card).queryByText(/^Tip:/)).toBeNull();
    // Nothing typed reaches the history.
    expect(JSON.stringify(logSpy.mock.calls)).not.toMatch(/trunk/i);

    // A picked wording stays while the goal changes; Undo goes back to the card's.
    const goal = within(card).getByLabelText("What's it for?");
    fireEvent.change(goal, { target: { value: "More pairing" } });
    expect(shownQuestion(card)).toBe("Which forces make trunk-based work hard for us today?");
    const first = undoOf("Replaced the question to ask");
    expect(first.options.id).toBe("ls-invite-ws-force-field");
    first.undo();
    expect(shownQuestion(card)).toBe(
      "What helps and what holds back more pairing we want to make?"
    );
  });

  it("goes back to following the goal when the card's question is picked after a wording", async () => {
    h.canned = { invitations: ["Which forces make pairing hard for us today?"] };
    await mount();
    const card = await open("Force Field");
    const goal = within(card).getByLabelText("What's it for?");
    fireEvent.change(goal, { target: { value: "More pairing" } });
    const ask = () => within(card).getByRole("button", { name: "Use the card's question" });
    fireEvent.click(ask());
    let list = await within(card).findByRole("region", { name: "Ways to ask it" });
    fireEvent.click(
      within(list).getByRole("button", {
        name: "Use: Which forces make pairing hard for us today?",
      })
    );
    expect(shownQuestion(card)).toBe("Which forces make pairing hard for us today?");

    // Now without a canned answer: the card's own question, which replaces
    // the wording (with Undo) and follows the goal again.
    h.canned = null;
    fireEvent.click(ask());
    list = await within(card).findByRole("region", { name: "Ways to ask it" });
    toastSpy.mockClear();
    fireEvent.click(
      within(list).getByRole("button", {
        name: "Use: What helps and what holds back more pairing we want to make?",
      })
    );
    expect(shownQuestion(card)).toBe(
      "What helps and what holds back more pairing we want to make?"
    );
    expect(undoOf("Replaced the question to ask").options.id).toBe("ls-invite-ws-force-field");
    fireEvent.change(goal, { target: { value: "Fewer handovers" } });
    expect(shownQuestion(card)).toBe(
      "What helps and what holds back fewer handovers we want to make?"
    );
  });

  it("puts focus back on the button when the suggestions are dismissed", async () => {
    await mount();
    const card = await open("TRIZ");
    fireEvent.change(within(card).getByLabelText("What's it for?"), {
      target: { value: "Our release process" },
    });
    const ask = within(card).getByRole("button", { name: "Use the card's question" });
    fireEvent.click(ask);
    const list = await within(card).findByRole("region", { name: "Ways to ask it" });
    fireEvent.click(within(list).getByRole("button", { name: "Dismiss suggestions" }));
    await waitFor(() => expect(ask).toHaveFocus());
    expect(logged(LIBERATING_STRUCTURES_ACTIONS.INVITE_ACCEPTED)).toEqual([]);
  });
});
