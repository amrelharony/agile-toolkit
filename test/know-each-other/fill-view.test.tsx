import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";

/**
 * The fill-in page, /know-each-other/fill#ask=…: the facilitator's notice,
 * the starter lists when the address has no #ask= and a broken-link line
 * when it can't be read, the draft kept per tab and per link (Clear my
 * draft with Undo, focus on the name), the checks, the reply code (split by
 * part when long, Copy link only for one short code), and nothing written
 * to the workspace, history or localStorage.
 */

const h = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), info: vi.fn(), error: vi.fn() }),
  writeText: vi.fn<(text: string) => Promise<void>>(async () => {}),
  exported: null as { markdown?: string; filename?: string } | null,
}));

vi.mock("@/lib/utils/toast", () => ({ toast: h.toast }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/know-each-other/fill",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({
    title,
    description,
    children,
  }: {
    title: string;
    description: string;
    children: ReactNode;
  }) => (
    <div>
      <h1>{title}</h1>
      <p data-testid="description">{description}</p>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (props: { markdown?: string; filename?: string }) => {
    h.exported = props;
    return <button type="button">Export</button>;
  },
}));

import {
  FillView,
  fillNotice,
  newReplyLine,
  replyWarning,
} from "@/app/(tools)/know-each-other/fill/fill-view";
import { FILL_DRAFT_KEY, hydrateFillDraft, useFillDraft } from "@/lib/know-each-other/fill-draft";
import { makeFillLink, readReplyCode } from "@/lib/know-each-other/pack";
import { KNOW_SETTINGS_INITIAL } from "@/lib/know-each-other/state";
import { useHistoryStore } from "@/lib/history/history-store";
import {
  KNOW_FILL_NOTICE,
  KNOW_NEW_REPLY_LINE,
  KNOW_REPLY_WARNING,
} from "@/lib/site/know-disclosure";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const LOADED = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

/** Open the fill-in page at a link made from these settings. */
function openLink(over: Partial<typeof KNOW_SETTINGS_INITIAL> = {}, host?: string) {
  const made = makeFillLink({ ...KNOW_SETTINGS_INITIAL, ...over }, { host });
  if (!made.ok) throw new Error(made.reason);
  window.history.replaceState(null, "", made.path);
  return made;
}

const renderPage = async () => {
  const view = render(<FillView />);
  await screen.findByRole("textbox", { name: /Your name/ }, LOADED);
  return view;
};

const type = (name: string | RegExp, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

const undoLast = () => {
  const opts = h.toast.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};

/** The reply's codes as the page shows them. */
const shownCodes = () =>
  within(screen.getByRole("region", { name: "Your reply" }))
    .getAllByText(/^KE1\./)
    .map((el) => el.textContent ?? "");

beforeAll(async () => {
  // The word picker and the export load with next/dynamic: have them ready.
  await Promise.all([
    import("@/components/collab/vote-room/choice-answer-form"),
    import("@/components/shared/export-button"),
  ]);
  await hydrateFillDraft();
});

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  h.toast.mockReset();
  h.exported = null;
  useFillDraft.setState({ drafts: [] });
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: h.writeText },
  });
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("the line this part appended to the notice leaf (listed for owner approval, D14)", () => {
  it("pins what a new reply does, word for word, with the facilitator's name put in", () => {
    expect(KNOW_NEW_REPLY_LINE).toBe(
      "Changed something? Make a new reply and send it: it replaces only the parts it holds. To take something out, ask {name} to remove it."
    );
    expect(newReplyLine("Priya")).toBe(
      "Changed something? Make a new reply and send it: it replaces only the parts it holds. To take something out, ask Priya to remove it."
    );
    expect(newReplyLine(null)).toContain("ask the facilitator to remove it.");
  });
});

describe("what the page shows", () => {
  it("shows the facilitator's notice word for word, with their name, or 'the facilitator'", async () => {
    openLink({}, "Priya");
    await renderPage();
    expect(screen.getByRole("note").textContent).toBe(
      KNOW_FILL_NOTICE.split("{name}").join("Priya")
    );
    expect(fillNotice(null)).toBe(KNOW_FILL_NOTICE.split("{name}").join("the facilitator"));
    expect(fillNotice("Priya")).toContain("Made in Know Each Other by Priya.");
    expect(replyWarning(null)).toBe(KNOW_REPLY_WARNING.split("{name}").join("the facilitator"));
    expect(screen.getByTestId("description").textContent).toContain("send your reply to Priya");
  });

  it("asks the starter lists, every part, when the address has no #ask=", async () => {
    window.history.replaceState(null, "", "/know-each-other/fill");
    await renderPage();
    expect(screen.getByRole("note").textContent).toContain("by the facilitator.");
    for (const heading of ["User manual", "Personal map", "Game facts", "Your own words"]) {
      expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    }
    expect(screen.getByRole("textbox", { name: "Best ways to reach me" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "What I do for fun" })).toBeInTheDocument();
    // A branch's line rule is shown once, as the part's lead, and read out with every branch.
    expect(screen.getAllByText("A few things on each branch, one per line: up to 6.")).toHaveLength(
      1
    );
    for (const branch of ["What I do for fun", "Small joys"]) {
      expect(screen.getByRole("textbox", { name: branch })).toHaveAccessibleDescription(
        expect.stringMatching(/\S A few things on each branch, one per line: up to 6\.$/)
      );
    }
    expect(
      screen.getByRole("textbox", { name: "Best ways to reach me" })
    ).not.toHaveAccessibleDescription(expect.stringContaining("one per line"));
    expect(screen.getByRole("textbox", { name: "Fact 2" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Fact 3" })).toBeNull();
    expect(await screen.findAllByRole("checkbox", {}, LOADED)).toHaveLength(12);
  });

  it("says when a link can't be read, and shows no form", async () => {
    const made = makeFillLink(KNOW_SETTINGS_INITIAL);
    if (!made.ok) throw new Error(made.reason);
    window.history.replaceState(null, "", `${made.path.slice(0, -5)}`);
    render(<FillView />);
    expect(
      await screen.findByText("This link doesn't hold a complete list of questions.", {}, LOADED)
    ).toBeInTheDocument();
    expect(
      screen.getByText("Ask the facilitator to send it again, and open the whole link.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /Your name/ })).toBeNull();
  });

  it("asks only the parts the link asks for, with its own prompts", async () => {
    openLink({
      linkParts: ["manual", "facts"],
      manualPrompts: [{ id: "kmine0000", label: "Mornings", text: "How do you start?" }],
      factsAsked: 3,
    });
    await renderPage();
    expect(screen.getByRole("textbox", { name: "Mornings" })).toBeInTheDocument();
    expect(screen.getByText("How do you start?")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Fact 3" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Personal map" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Your own words" })).toBeNull();
  });
});

describe("the draft", () => {
  it("keeps it in this tab, per link", async () => {
    openLink({}, "Priya");
    const first = await renderPage();
    type(/Your name/, "Maya");
    type("Best ways to reach me", "Chat first");
    expect(window.sessionStorage.getItem(FILL_DRAFT_KEY)).toContain("Chat first");
    first.unmount();
    // Back from this tab's storage, as after a reload.
    const saved = window.sessionStorage.getItem(FILL_DRAFT_KEY)!;
    useFillDraft.setState({ drafts: [] });
    window.sessionStorage.setItem(FILL_DRAFT_KEY, saved);
    await useFillDraft.persist.rehydrate();
    const again = await renderPage();
    expect(screen.getByRole("textbox", { name: /Your name/ })).toHaveValue("Maya");
    expect(screen.getByRole("textbox", { name: "Best ways to reach me" })).toHaveValue(
      "Chat first"
    );
    again.unmount();
    // Another link starts a new draft.
    openLink({}, "Omar");
    await renderPage();
    expect(screen.getByRole("textbox", { name: /Your name/ })).toHaveValue("");
  });

  it("keeps a link's draft when another link opens in the tab, for going back to it", async () => {
    const a = openLink({}, "Priya");
    await renderPage();
    type(/Your name/, "Maya");
    type("Best ways to reach me", "Chat first");
    const go = async (path: string) => {
      window.history.replaceState(null, "", path);
      act(() => {
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      await screen.findByRole("textbox", { name: /Your name/ }, LOADED);
    };
    // A corrected link, with one more prompt: it starts empty, and erases nothing.
    const b = makeFillLink(
      {
        ...KNOW_SETTINGS_INITIAL,
        manualPrompts: [
          ...KNOW_SETTINGS_INITIAL.manualPrompts,
          { id: "kmore0000", label: "Mornings", text: "How do you start?" },
        ],
      },
      { host: "Priya" }
    );
    if (!b.ok) throw new Error(b.reason);
    await go(b.path);
    expect(screen.getByRole("textbox", { name: "Mornings" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Your name/ })).toHaveValue("");
    expect(window.sessionStorage.getItem(FILL_DRAFT_KEY)).toContain("Chat first");
    type(/Your name/, "Maya");
    type("Mornings", "Slowly");
    // Back to the first link: its draft is as it was.
    await go(a.path);
    expect(screen.queryByRole("textbox", { name: "Mornings" })).toBeNull();
    expect(screen.getByRole("textbox", { name: /Your name/ })).toHaveValue("Maya");
    expect(screen.getByRole("textbox", { name: "Best ways to reach me" })).toHaveValue(
      "Chat first"
    );
    // And the corrected link's too.
    await go(b.path);
    expect(screen.getByRole("textbox", { name: "Mornings" })).toHaveValue("Slowly");
  });

  it("clears it at once with Undo, and puts focus on the name", async () => {
    openLink();
    await renderPage();
    type(/Your name/, "Maya");
    type("Fact 1", "I juggle");
    fireEvent.click(screen.getByRole("button", { name: "Clear my draft" }));
    expect(screen.getByRole("textbox", { name: /Your name/ })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Fact 1" })).toHaveValue("");
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /Your name/ }));
    expect(h.toast.mock.calls.at(-1)?.[0]).toBe("Cleared your draft");
    undoLast();
    expect(screen.getByRole("textbox", { name: /Your name/ })).toHaveValue("Maya");
    expect(screen.getByRole("textbox", { name: "Fact 1" })).toHaveValue("I juggle");
  });
});

describe("the reply", () => {
  it("says what's missing, and moves focus to the first field to fix", async () => {
    openLink({}, "Priya");
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Make my reply" }));
    expect(
      screen.getByText("Enter your name, so Priya knows whose answers these are.")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Fill in at least one thing before you make your reply.")
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("textbox", { name: /Your name/ }))
    );
    expect(screen.queryByRole("region", { name: "Your reply" })).toBeNull();
  });

  it("refuses a fact with [brackets]", async () => {
    openLink();
    await renderPage();
    type(/Your name/, "Maya");
    type("Fact 1", "My [secret] fact");
    fireEvent.click(screen.getByRole("button", { name: "Make my reply" }));
    expect(screen.getByText("Take out the [brackets].")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Your reply" })).toBeNull();
  });

  it("makes a reply code holding what was written, with Copy reply, Copy link and the warning", async () => {
    openLink({}, "Priya");
    await renderPage();
    type(/Your name/, "Maya");
    type("Best ways to reach me", "Chat first");
    type("What I do for fun", "Hiking\nBaking");
    type("Fact 1", "I once met a famous chef");
    const words = await screen.findByRole("group", { name: /Pick up to 4 words/ }, LOADED);
    fireEvent.click(within(words).getByRole("checkbox", { name: "Fair" }));
    fireEvent.click(within(words).getByRole("checkbox", { name: "Honest" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep these words" }));
    expect(await screen.findByText("Your words: Fair, Honest.", {}, LOADED)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Make my reply" }));

    const panel = screen.getByRole("region", { name: "Your reply" });
    await waitFor(() =>
      expect(document.activeElement).toBe(
        within(panel).getByRole("heading", { name: "Your reply" })
      )
    );
    expect(within(panel).getByText("Your reply is ready.")).toBeInTheDocument();
    const [code] = shownCodes();
    expect(readReplyCode(code)?.reply).toEqual({
      id: expect.stringMatching(/^[A-Za-z0-9_-]{8}$/),
      name: "Maya",
      manual: [{ headId: "reach-me", label: "Best ways to reach me", text: "Chat first" }],
      map: [{ headId: "fun", label: "What I do for fun", items: ["Hiking", "Baking"] }],
      facts: ["I once met a famous chef"],
      words: { setId: "with-people", picks: ["fair", "honest"] },
    });
    expect(within(panel).getByText(replyWarning("Priya"))).toBeInTheDocument();
    // What a new reply does, from the leaf: it replaces only the parts it holds.
    expect(within(panel).getByText(newReplyLine("Priya"))).toBeInTheDocument();
    expect(panel.textContent).not.toContain("in place of the earlier one");
    fireEvent.click(within(panel).getByRole("button", { name: "Copy reply" }));
    await waitFor(() => expect(h.writeText).toHaveBeenLastCalledWith(code));
    fireEvent.click(within(panel).getByRole("button", { name: "Copy link" }));
    await waitFor(() =>
      expect(h.writeText).toHaveBeenLastCalledWith(
        `${window.location.origin}/know-each-other#reply=${code}`
      )
    );
    // Their own copy has the facts in it.
    await waitFor(() => expect(h.exported?.markdown).toContain("I once met a famous chef"));
    // A change makes the reply go: it no longer says what the page does.
    type("Fact 1", "I sail");
    expect(screen.queryByRole("region", { name: "Your reply" })).toBeNull();
  });

  it("splits a long reply into codes, one per part, with no Copy link", async () => {
    openLink();
    await renderPage();
    type(/Your name/, "あ".repeat(80));
    for (const label of [
      "Best ways to reach me",
      "When I do my best work",
      "How I like feedback",
      "What I need from the team",
      "What slows me down",
      "When I'm stuck",
      "Happy to help with",
      "Good to know about me",
    ]) {
      type(label, "あ".repeat(280));
    }
    for (const branch of [
      "A place that matters to me",
      "What I do for fun",
      "What I'm learning",
      "Work before this",
      "What I care about",
      "Where I'm heading",
      "Small joys",
      "Ask me about",
    ]) {
      type(branch, Array.from({ length: 6 }, () => "あ".repeat(60)).join("\n"));
    }
    type("Fact 1", "あ".repeat(120));
    fireEvent.click(screen.getByRole("button", { name: "Make my reply" }));
    const panel = await screen.findByRole("region", { name: "Your reply" }, LOADED);
    expect(
      within(panel).getByText("Your reply is ready, in 3 codes: send all of them.")
    ).toBeInTheDocument();
    const codes = shownCodes();
    expect(codes).toHaveLength(3);
    expect(new Set(codes.map((c) => readReplyCode(c)?.id)).size).toBe(1);
    expect(within(panel).queryByRole("button", { name: "Copy link" })).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "Copy reply" }));
    await waitFor(() => expect(h.writeText).toHaveBeenLastCalledWith(codes.join("\n")));
  });

  it("lets a person pick their words again, or remove them", async () => {
    openLink();
    await renderPage();
    const words = await screen.findByRole("group", { name: /Pick up to 4 words/ }, LOADED);
    fireEvent.click(within(words).getByRole("checkbox", { name: "Funny" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep these words" }));
    expect(await screen.findByText("Your words: Funny.", {}, LOADED)).toBeInTheDocument();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByText("Your words: Funny."))
    );
    fireEvent.click(screen.getByRole("button", { name: "Pick again" }));
    expect(screen.getByText("Your words now: Funny.")).toBeInTheDocument();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "Good listener" }))
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Your words: Funny.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove my words" }));
    expect(useFillDraft.getState().drafts.flatMap((e) => e.draft.words)).toEqual([]);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Your own words" }))
    );
  });
});

describe("what it leaves behind", () => {
  it("writes nothing to the workspace, history or localStorage: only this tab's draft", async () => {
    const workspace = JSON.stringify(useWorkspaceStore.getState());
    const events = useHistoryStore.getState().events.length;
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    openLink();
    await renderPage();
    type(/Your name/, "Maya");
    type("Fact 1", "I juggle");
    fireEvent.click(screen.getByRole("button", { name: "Make my reply" }));
    await screen.findByRole("region", { name: "Your reply" }, LOADED);
    expect(JSON.stringify(useWorkspaceStore.getState())).toBe(workspace);
    expect(useHistoryStore.getState().events).toHaveLength(events);
    expect(window.localStorage.length).toBe(0);
    setItem.mock.calls.forEach((call, i) => {
      expect(setItem.mock.contexts[i]).toBe(window.sessionStorage);
      expect(call[0]).toBe(FILL_DRAFT_KEY);
    });
    setItem.mockRestore();
  });

  it("keeps its description to what the page is for: the notice alone says what's kept and sent", async () => {
    const { metadata } = await import("@/app/(tools)/know-each-other/fill/page");
    expect(metadata.description).toBe(
      "Write how you like to work, then send your reply to the facilitator."
    );
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("never loads the tool's page, its store or raw localStorage", () => {
    const dir = path.join(__dirname, "../../src/app/(tools)/know-each-other/fill");
    for (const file of ["fill-view.tsx", "page.tsx", "markdown.ts"]) {
      const src = readFileSync(path.join(dir, file), "utf8");
      expect(src, file).not.toMatch(/know-each-other-client|workspace-store|use-history-logger/);
      expect(src, file).not.toMatch(/\blocalStorage\s*\./);
    }
  });
});
