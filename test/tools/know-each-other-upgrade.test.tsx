import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  WORKING_AGREEMENT_ID,
  type KnowProfile,
  type TeamMember,
  type WorkingAgreement,
} from "@/lib/stores/workspace-types";
import { KNOW_EACH_OTHER_ACTIONS } from "@/lib/history/event-actions";
import { exampleId, isExampleId } from "@/lib/utils/example-id";
import { KNOW_SETTINGS_INITIAL } from "@/lib/know-each-other/state";
import { knowSettings, updateKnowSettings, useKnowSettings } from "@/lib/know-each-other/store";
import { enterLiveVisitorRoom } from "@/lib/realtime/live-visitor-room";
import { VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION } from "@/lib/visitor-ai/consent";
import {
  KNOW_ADD_HINT,
  KNOW_EXPORT_NOTE,
  KNOW_KEPT_TEXT_OWNER,
  KNOW_KEPT_TEXT_VISITOR,
  KNOW_PROMPTS_AI_SENDS,
  KNOW_REMOVE_ALL_TEXT_OWNER,
  KNOW_REMOVE_ALL_TEXT_VISITOR,
  KNOW_REMOVE_TEXT_VISITOR,
} from "@/lib/site/know-disclosure";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";

/**
 * Know Each Other on workspace.knowProfiles and its settings store: the
 * empty state and the example (Clear example with Undo); People (add from
 * the Team page or typed, or from a reply (Paste replies stood in for), a
 * name taken, the cap of 50, the kept line for a
 * visitor and the owner and none before the owner check settles, Remove
 * with Undo and its line, unique names, focus after Remove and Remove
 * everyone, people who left); User manuals (answer, clear with Undo,
 * earlier prompts, side by side, common words, Send to with Kickoff's label,
 * "sent" only while the rule is there, examples never sent, no hand-off
 * registry in the page); Personal maps (items and branches with Undo, the 6
 * and 8 caps, Things in common, the drawing hidden from screen readers);
 * the prompt list (add, a label taken, the starter list with Undo); Ask Amr
 * for prompts through its answer without AI (nothing added until accepted,
 * one and all with Undo, a full list keeps the rest, the AI line only while
 * it will send, only "Suggest without AI" with a live room open); `?tab=`
 * and `?person=`; the export (no game facts, no share state); a game on
 * everyone's phones holding people (the Game tab stood in for); a Johari
 * round and a game on this screen (both tabs stood in for): every switch,
 * link, removal, example change and Remove everyone that would end one
 * asks first and stops it on yes; and `entries_saved` logged once per
 * person and part.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
const auth = vi.hoisted(() => ({ value: null as unknown }));
const exported = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));
const game = vi.hoisted(() => ({ ends: 0, stops: 0 }));
const johari = vi.hoisted(() => ({ stops: 0 }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/know-each-other",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => auth.value }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (props: { markdown?: string }) => {
    exported.props = props as Record<string, unknown>;
    return <pre data-testid="export-markdown">{props.markdown}</pre>;
  },
}));
// The Game tab is its own part's: a stand-in that opens and ends a game on
// everyone's phones, and plays one on this screen that the page can stop.
vi.mock("@/app/(tools)/know-each-other/game-tab", () => ({
  GameTab: ({
    profiles,
    onLiveChange,
    endRoomRef,
    onPlayingChange,
    stopPlayRef,
  }: {
    profiles: { id: string }[];
    onLiveChange: (live: { profileIds: readonly string[] } | null) => void;
    endRoomRef: { current: (() => Promise<void>) | null };
    onPlayingChange: (playing: boolean) => void;
    stopPlayRef: { current: (() => void) | null };
  }) => (
    <>
      <button
        type="button"
        onClick={() => {
          endRoomRef.current = async () => {
            game.ends++;
            onLiveChange(null);
          };
          onLiveChange({ profileIds: profiles.map((p) => p.id) });
        }}
      >
        Go live
      </button>
      <button
        type="button"
        onClick={() => {
          stopPlayRef.current = () => {
            game.stops++;
            stopPlayRef.current = null;
            onPlayingChange(false);
          };
          onPlayingChange(true);
        }}
      >
        Play here
      </button>
    </>
  ),
}));
// Paste replies is the fill-in part's: a stand-in that brings in a reply's
// new person as that part will, a row read from the reply as it came.
vi.mock("@/app/(tools)/know-each-other/reply-import", () => ({
  ReplyImport: ({ onAdd }: { onAdd: (p: Record<string, unknown>) => string | null }) => (
    <button
      type="button"
      onClick={() =>
        onAdd({
          id: "know_reply",
          name: "maya",
          memberId: "from-the-reply",
          repliedAt: "2026-11-20T09:00:00.000Z",
          createdAt: "2026-11-20T09:00:00.000Z",
          updatedAt: "2026-11-20T09:00:00.000Z",
        })
      }
    >
      Bring in a reply
    </button>
  ),
}));
// The Johari tab is its own part's too: a stand-in that shows its subject,
// runs a round the page can stop, and has a picker of its own.
vi.mock("@/app/(tools)/know-each-other/johari-tab", () => ({
  JohariTab: ({
    profiles,
    personId,
    onPersonChange,
    onTallyChange,
    stopTallyRef,
  }: {
    profiles: { id: string }[];
    personId: string | null;
    onPersonChange: (id: string) => void;
    onTallyChange: (busy: boolean) => void;
    stopTallyRef: { current: (() => void) | null };
  }) => (
    <>
      <p data-testid="johari-subject">{personId ?? "none"}</p>
      <button
        type="button"
        onClick={() => {
          stopTallyRef.current = () => {
            johari.stops++;
            stopTallyRef.current = null;
            onTallyChange(false);
          };
          onTallyChange(true);
        }}
      >
        Start a round
      </button>
      <button type="button" onClick={() => onPersonChange(profiles[profiles.length - 1].id)}>
        Pick the last person
      </button>
    </>
  ),
}));

import { KnowEachOtherClient } from "@/app/(tools)/know-each-other/know-each-other-client";

const ws = () => useWorkspaceStore.getState();
const AT = "2026-11-20T09:00:00.000Z";
const member = (id: string, name: string) => ({ id, name }) as TeamMember;
const person = (id: string, name: string, over: Partial<KnowProfile> = {}): KnowProfile => ({
  id,
  name,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const answered = (id: string, name: string, text: string, over: Partial<KnowProfile> = {}) =>
  person(id, name, {
    manual: {
      heads: [{ id: "reach-me", label: "Best ways to reach me" }],
      answers: { "reach-me": [{ id: `${id}-a`, text }] },
    },
    ...over,
  });
const agreement = (ids: string[]) =>
  ({
    id: WORKING_AGREEMENT_ID,
    rules: ids.map((id) => ({
      id,
      category: "other",
      text: `Rule ${id}`,
      agreedBy: [],
      consent: [],
    })),
  }) as unknown as WorkingAgreement;

const LOADED = { timeout: 5000 };
// A whole page with its tabs, under the machine's load: room for each test.
vi.setConfig({ testTimeout: 30_000 });

const renderPage = async () => {
  const view = render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <KnowEachOtherClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  await screen.findByRole("tab", { name: "User manuals" }, LOADED);
  return view;
};
const manualsLoaded = () => screen.findByRole("heading", { name: /^Prompts/ }, LOADED);
/** Load an example: it loads on click, so wait for its four people. */
const loadExample = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
  await waitFor(() => expect(ws().knowProfiles).toHaveLength(4));
};
const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const logged = (action: string) => logs.filter((l) => l.action === action);
const addPerson = (name: string) => {
  fireEvent.change(screen.getByLabelText("Add a person"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Add person" }));
};
const answer = (label: string, text: string) => {
  const field = screen.getByRole("textbox", { name: label });
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
};

beforeAll(async () => {
  // The tabs load with next/dynamic: have their modules ready so they draw at once.
  await Promise.all([
    import("@/app/(tools)/know-each-other/manuals-tab"),
    import("@/app/(tools)/know-each-other/maps-tab"),
    import("@/app/(tools)/know-each-other/johari-tab"),
    import("@/app/(tools)/know-each-other/fill-link"),
    import("@/app/(tools)/know-each-other/reply-import"),
  ]);
});

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  auth.value = null;
  exported.props = null;
  game.ends = 0;
  game.stops = 0;
  johari.stops = 0;
  localStorage.clear();
  window.history.replaceState(null, "", "/know-each-other");
  vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ knowProfiles: [], teamMembers: [], workingAgreements: [] });
  useKnowSettings.setState({ ...KNOW_SETTINGS_INITIAL });
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/* ── The empty page and the example ───────────────────────────────── */

describe("the empty page and the example", () => {
  it("says where to start, loads the example, and clears it with Undo", async () => {
    await renderPage();
    expect(
      screen.getByText("Nobody here yet. Add a person, send a fill-in link, or load an example.")
    ).toBeInTheDocument();
    await loadExample();
    const people = screen.getByRole("list", { name: "People with entries" });
    for (const name of ["Maya", "Omar", "Lena", "Ravi"]) {
      expect(within(people).getByText(name)).toBeInTheDocument();
    }
    expect(screen.getByText("Example data.")).toBeInTheDocument();
    expect(logs).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(ws().knowProfiles).toEqual([]);
    undoLast();
    expect(ws().knowProfiles).toHaveLength(4);
  });

  it("shows facts as a count only, never their text", async () => {
    await renderPage();
    await loadExample();
    const people = screen.getByRole("list", { name: "People with entries" });
    expect(within(people).getByText(/8 of 8 answers · 5 branches · 2 facts/)).toBeInTheDocument();
    expect(screen.queryByText(/pie-baking contest/)).toBeNull();
  });
});

/* ── People ───────────────────────────────────────────────────────── */

describe("people", () => {
  it("adds a typed name and one from the Team page, examples left out of the suggestions", async () => {
    useWorkspaceStore.setState({
      teamMembers: [member("m1", "Omar"), member(exampleId("m2"), "Example Eve")],
    });
    const { container } = await renderPage();
    expect(screen.getByText(KNOW_ADD_HINT)).toBeInTheDocument();
    const options = Array.from(container.querySelectorAll("datalist option")).map((o) =>
      o.getAttribute("value")
    );
    expect(options).toEqual(["Omar"]);
    addPerson("Sam");
    addPerson("  omar ");
    const rows = ws().knowProfiles!;
    expect(rows.map((p) => [p.name, p.memberId ?? null])).toEqual([
      ["Sam", null],
      ["Omar", "m1"],
    ]);
    expect(rows[0].createdAt).toBe(rows[0].updatedAt);
    const people = screen.getByRole("list", { name: "People with entries" });
    expect(within(people).getByText(/^On the team/)).toBeInTheDocument();
    expect(within(people).getByText(/^Not on the team list/)).toBeInTheDocument();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.PERSON_ADDED).map((l) => l.payload)).toEqual([
      { people: 1 },
      { people: 2 },
    ]);
  });

  it("writes a reply's new person with the Team page's spelling and id, announced and shown", async () => {
    useWorkspaceStore.setState({
      teamMembers: [member("m1", "Maya")],
      knowProfiles: [person("k1", "Omar")],
    });
    await renderPage();
    await manualsLoaded();
    fireEvent.click(await screen.findByRole("button", { name: "Bring in a reply" }, LOADED));
    const row = ws().knowProfiles!.find((p) => p.id === "know_reply")!;
    expect(row.name).toBe("Maya");
    expect(row.memberId).toBe("m1");
    expect(row.repliedAt).toBe(AT);
    expect(logged(KNOW_EACH_OTHER_ACTIONS.PERSON_ADDED).at(-1)?.payload).toEqual({ people: 2 });
    await waitFor(() => expect(screen.getByTestId("live-polite")).toHaveTextContent("Added Maya."));
    expect(screen.getByRole("heading", { name: "Maya's user manual" })).toBeInTheDocument();
    // A name nobody on the Team page has keeps no member id, whatever the reply carried.
    cleanup();
    useWorkspaceStore.setState({ teamMembers: [], knowProfiles: [] });
    await renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Bring in a reply" }, LOADED));
    expect(ws().knowProfiles![0]).not.toHaveProperty("memberId");
  });

  it("refuses a name that already has entries, and a 51st person", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya")] });
    await renderPage();
    addPerson("maya");
    expect(await screen.findByText("Maya already has entries here.")).toBeInTheDocument();
    cleanup();
    useWorkspaceStore.setState({
      knowProfiles: Array.from({ length: 50 }, (_, i) => person(`k${i}`, `P${i}`)),
    });
    await renderPage();
    addPerson("Ravi");
    expect(
      await screen.findByText("There are 50 people here, the most it holds. Remove someone first.")
    ).toBeInTheDocument();
    expect(ws().knowProfiles).toHaveLength(50);
  });

  it("says where it's saved for a visitor and for the owner, and nothing before that's known", async () => {
    auth.value = { status: "loading", user: null };
    await renderPage();
    expect(screen.queryByText(KNOW_KEPT_TEXT_VISITOR)).toBeNull();
    expect(screen.queryByText(KNOW_KEPT_TEXT_OWNER)).toBeNull();
    cleanup();
    auth.value = null;
    await renderPage();
    expect(screen.getByText(KNOW_KEPT_TEXT_VISITOR)).toBeInTheDocument();
    cleanup();
    auth.value = { status: "authenticated", user: { id: "u1" } };
    await renderPage();
    expect(screen.getByText(KNOW_KEPT_TEXT_OWNER)).toBeInTheDocument();
  });

  it("removes a person with Undo and its line, then focuses the next person or the add field", async () => {
    useWorkspaceStore.setState({
      knowProfiles: [answered("k1", "Maya", "Chat"), person("k2", "Omar")],
    });
    await renderPage();
    const maya = screen.getByRole("button", { name: "Options for Maya" });
    expect(screen.getByRole("button", { name: "Options for Omar" })).toBeInTheDocument();
    fireEvent.pointerDown(maya, { button: 0, pointerType: "mouse" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove Maya's entries" }));
    expect(ws().knowProfiles!.map((p) => p.id)).toEqual(["k2"]);
    const [label, opts] = toastSpy.mock.calls.at(-1) as [string, { description?: string }];
    expect(label).toBe("Removed Maya's entries");
    expect(opts.description).toBe(KNOW_REMOVE_TEXT_VISITOR.replace("{name}", "Maya"));
    expect(logged(KNOW_EACH_OTHER_ACTIONS.PERSON_REMOVED)[0].payload).toEqual({
      people: 1,
      manual: true,
      map: false,
      facts: false,
      words: false,
    });
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Options for Omar" }))
    );
    undoLast();
    expect(
      ws()
        .knowProfiles!.map((p) => p.id)
        .sort()
    ).toEqual(["k1", "k2"]);
  });

  it("names an example row apart from a real one of the same name", async () => {
    await renderPage();
    await loadExample();
    addPerson("Maya");
    expect(screen.getByRole("button", { name: "Options for Maya" })).toBeInTheDocument();
    const example = screen.getByRole("button", { name: "Options for Maya (example)" });
    fireEvent.pointerDown(example, { button: 0, pointerType: "mouse" });
    expect(
      await screen.findByRole("menuitem", { name: "Open Maya's manual (example)" })
    ).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Open Maya's map (example)" })).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Remove Maya's entries (example)" })
    ).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await manualsLoaded();
    // Side by side: the real Maya's answer beside the example's, each named apart.
    const real = ws().knowProfiles!.find((p) => p.name === "Maya" && !isExampleId(p.id))!;
    act(() =>
      useWorkspaceStore.setState({
        knowProfiles: ws().knowProfiles!.map((p) =>
          p.id === real.id
            ? {
                ...p,
                manual: {
                  heads: [{ id: "reach-me", label: "Best ways to reach me" }],
                  answers: { "reach-me": [{ id: "r1", text: "A note first" }] },
                },
              }
            : p
        ),
      })
    );
    const side = screen
      .getByRole("heading", { name: "Side by side" })
      .closest(".panel") as HTMLElement;
    const list = within(side).getByRole("list", { name: /^Everyone's answers to/ });
    const names = within(list)
      .getAllByRole("listitem")
      .map((li) => li.querySelector("p")?.textContent);
    expect(names).toContain("Maya");
    expect(names).toContain("Maya (example)");
  });

  it("removes everyone after asking, with Undo, focus on the add field", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya"), person("k2", "Omar")] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove everyone" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Remove everyone's entries?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove everyone" }));
    expect(ws().knowProfiles).toEqual([]);
    const [, opts] = toastSpy.mock.calls.at(-1) as [string, { description?: string }];
    expect(opts.description).toBe(KNOW_REMOVE_ALL_TEXT_VISITOR.replace("{people}", "2 people"));
    expect(logged(KNOW_EACH_OTHER_ACTIONS.ENTRIES_CLEARED)[0].payload).toEqual({ people: 2 });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Add a person")));
    undoLast();
    expect(ws().knowProfiles).toHaveLength(2);
  });

  // T153: the ask didn't say that links already shared keep what they held.
  it("says in Remove everyone's ask that share links already sent can't be called back", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya")] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove everyone" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Remove everyone's entries?" });
    expect(dialog).toHaveTextContent(
      "Everything saved here about 1 person goes: manuals, maps, game facts and Johari words. Share links you already sent can't be called back. Undo brings it back for a few seconds."
    );
  });

  it("tells the owner Remove everyone also leaves their account when it syncs", async () => {
    auth.value = { status: "authenticated", user: { id: "u1" } };
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya")] });
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove everyone" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Remove everyone's entries?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove everyone" }));
    const [, opts] = toastSpy.mock.calls.at(-1) as [string, { description?: string }];
    expect(opts.description).toBe(KNOW_REMOVE_ALL_TEXT_OWNER.replace("{people}", "1 person"));
  });

  it("flags the entries of people who left the team, with Remove their entries", async () => {
    useWorkspaceStore.setState({
      teamMembers: [member("m1", "Maya")],
      knowProfiles: [
        person("k1", "Maya", { memberId: "m1" }),
        person("k2", "Sam", { memberId: "m9" }),
      ],
    });
    await renderPage();
    expect(screen.getByText(/No longer on the Team page/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove their entries: Sam" }));
    expect(ws().knowProfiles!.map((p) => p.id)).toEqual(["k1"]);
  });

  it("says why Remove their entries is off while a live game holds them", async () => {
    useWorkspaceStore.setState({
      teamMembers: [member("m1", "Maya")],
      knowProfiles: [
        person("k1", "Maya", { memberId: "m1" }),
        person("k2", "Sam", { memberId: "m9" }),
      ],
    });
    await renderPage();
    tab("Game");
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }, LOADED));
    const button = screen.getByRole("button", { name: "Remove their entries: Sam" });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription("End the game first.");
  });
});

/* ── User manuals ─────────────────────────────────────────────────── */

describe("user manuals", () => {
  it("answers a prompt, logging entries_saved once per person and part however many blurs", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya")] });
    await renderPage();
    await manualsLoaded();
    answer("Best ways to reach me", "A message in the channel");
    answer("Best ways to reach me", "A message, then a call");
    answer("How I like feedback", "Written first");
    const row = ws().knowProfiles![0];
    expect(row.manual?.heads).toEqual([
      { id: "reach-me", label: "Best ways to reach me" },
      { id: "feedback", label: "How I like feedback" },
    ]);
    expect(row.manual?.answers["reach-me"][0].text).toBe("A message, then a call");
    expect(row.updatedAt).not.toBe(AT);
    expect(logged(KNOW_EACH_OTHER_ACTIONS.ENTRIES_SAVED).map((l) => l.payload)).toEqual([
      { part: "manual", count: 1 },
    ]);
  });

  it("clears an answer with Undo, and keeps answers to earlier prompts under their label", async () => {
    useWorkspaceStore.setState({
      knowProfiles: [
        answered("k1", "Maya", "Chat", {
          manual: {
            heads: [
              { id: "reach-me", label: "Best ways to reach me" },
              { id: "old", label: "Old prompt" },
            ],
            answers: {
              "reach-me": [{ id: "a", text: "Chat" }],
              old: [{ id: "b", text: "Still here" }],
            },
          },
        }),
      ],
    });
    await renderPage();
    await manualsLoaded();
    expect(screen.getByRole("heading", { name: "From earlier prompts" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Old prompt" })).toHaveValue("Still here");
    answer("Best ways to reach me", "");
    expect(ws().knowProfiles![0].manual?.answers["reach-me"]).toEqual([]);
    undoLast();
    expect(ws().knowProfiles![0].manual?.answers["reach-me"]).toEqual([{ id: "a", text: "Chat" }]);
  });

  it("refuses an Undo that no longer fits, keeping the newer answer", async () => {
    useWorkspaceStore.setState({ knowProfiles: [answered("k1", "Maya", "Chat")] });
    await renderPage();
    await manualsLoaded();
    answer("Best ways to reach me", "");
    answer("Best ways to reach me", "A call");
    undoLast();
    expect(
      await screen.findByText(
        "This prompt already has an answer. Clear it first to bring this one back."
      )
    ).toBeInTheDocument();
    expect(ws().knowProfiles![0].manual?.answers["reach-me"].map((i) => i.text)).toEqual([
      "A call",
    ]);
  });

  it("caps an answer at 280 characters", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya")] });
    await renderPage();
    await manualsLoaded();
    expect(screen.getByRole("textbox", { name: "Best ways to reach me" })).toHaveAttribute(
      "maxLength",
      "280"
    );
  });

  it("shows one prompt's answers side by side, with the words two people use", async () => {
    useWorkspaceStore.setState({
      knowProfiles: [
        answered("k1", "Maya", "A message in the morning"),
        answered("k2", "Omar", "Message me any morning"),
        person("k3", "Lena"),
      ],
    });
    await renderPage();
    await manualsLoaded();
    const side = screen
      .getByRole("heading", { name: "Side by side" })
      .closest(".panel") as HTMLElement;
    expect(within(side).getAllByText("A message in the morning").length).toBeGreaterThan(0);
    expect(within(side).getByText("message: Maya, Omar")).toBeInTheDocument();
    expect(within(side).getByText("morning: Maya, Omar")).toBeInTheDocument();
  });

  it("offers teammates with no entries yet, examples left out", async () => {
    useWorkspaceStore.setState({
      teamMembers: [member("m1", "Maya"), member("m2", "Omar"), member(exampleId("x"), "Eve")],
      knowProfiles: [person("k1", "Maya", { memberId: "m1" })],
    });
    await renderPage();
    await manualsLoaded();
    expect(screen.queryByRole("button", { name: "Add Eve" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add Omar" }));
    expect(ws().knowProfiles!.map((p) => [p.name, p.memberId])).toEqual([
      ["Maya", "m1"],
      ["Omar", "m2"],
    ]);
  });

  it("says on the card why a teammate from Not yet in can't be added", async () => {
    useWorkspaceStore.setState({
      teamMembers: [member("m1", "Zed")],
      knowProfiles: Array.from({ length: 50 }, (_, i) => person(`k${i}`, `P${i}`)),
    });
    await renderPage();
    await manualsLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Add Zed" }));
    const card = screen
      .getByRole("heading", { name: "Not yet in" })
      .closest(".panel") as HTMLElement;
    expect(within(card).getByRole("alert")).toHaveTextContent(
      "There are 50 people here, the most it holds. Remove someone first."
    );
    expect(ws().knowProfiles).toHaveLength(50);
  });

  it("sends an answer as a Working Agreement rule, sent only while the rule is there", async () => {
    await loadSendToMenuItems();
    const sent = answered("k1", "Maya", "Ask before a call", {
      manual: {
        heads: [{ id: "reach-me", label: "Best ways to reach me" }],
        answers: {
          "reach-me": [
            {
              id: "a",
              text: "Ask before a call",
              sentTo: [{ route: "agreement-rule", targetId: "r1", at: AT }],
            },
          ],
        },
      },
    });
    useWorkspaceStore.setState({ knowProfiles: [sent], workingAgreements: [agreement(["r1"])] });
    await renderPage();
    await manualsLoaded();
    expect(
      screen.getByRole("button", { name: "Send to… Ask before a call (sent)" })
    ).toBeInTheDocument();
    act(() => useWorkspaceStore.setState({ workingAgreements: [agreement([])] }));
    const trigger = screen.getByRole("button", { name: "Send to… Ask before a call" });
    fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });
    const item = await screen.findByRole("menuitem", { name: "Working Agreement rule" });
    fireEvent.click(item);
    await waitFor(() => expect(ws().workingAgreements![0].rules).toHaveLength(1));
    const rule = ws().workingAgreements![0].rules[0];
    expect(rule.text).toBe("Ask before a call");
    expect(rule.description).toBe("From a user manual: Best ways to reach me");
    expect(rule.description).not.toContain("Maya");
    expect(rule.sourceRef).toEqual({ tool: "know-each-other", id: "a", doc: "k1" });
    await waitFor(() =>
      expect(ws().knowProfiles![0].manual?.answers["reach-me"][0].sentTo?.[0].targetId).toBe(
        rule.id
      )
    );
  });

  it("never sends an example's answers, saying why once", async () => {
    await renderPage();
    await loadExample();
    await manualsLoaded();
    expect(screen.getAllByText("Example lines can't be sent.")).toHaveLength(1);
    for (const b of screen.getAllByRole("button", { name: /^Send to… / })) expect(b).toBeDisabled();
  });

  it("keeps the hand-off registry out of the page's modules", () => {
    const dir = path.join(process.cwd(), "src/app/(tools)/know-each-other");
    // The fill-in page's folder (fill/) included.
    const walk = (d: string): string[] =>
      readdirSync(d, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? walk(path.join(d, e.name)) : [path.relative(dir, path.join(d, e.name))]
      );
    const files = walk(dir);
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const src = readFileSync(path.join(dir, file), "utf8");
      expect(src, file).not.toMatch(/@\/lib\/handoffs\/registry/);
    }
  });
});

/* ── Personal maps ────────────────────────────────────────────────── */

describe("personal maps", () => {
  const openMaps = async () => {
    tab("Personal maps");
    await screen.findByRole("heading", { name: /^Branches/ }, LOADED);
  };

  it("adds items to a list branch, writing it then, up to 6, with the drawing hidden", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya")] });
    const { container } = await renderPage();
    await openMaps();
    const field = screen.getByRole("textbox", { name: "Add to What I do for fun" });
    for (const t of ["Hiking", "Baking", "Chess", "Darts", "Kites", "Puzzles"]) {
      fireEvent.change(field, { target: { value: t } });
      fireEvent.keyDown(field, { key: "Enter" });
    }
    const row = ws().knowProfiles![0];
    expect(row.map?.heads).toEqual([{ id: "fun", label: "What I do for fun" }]);
    expect(row.map?.items.fun).toHaveLength(6);
    expect(screen.getByText(/This section is full: it holds 6/)).toBeInTheDocument();
    expect(container.querySelector("svg[aria-hidden='true'] ellipse")).not.toBeNull();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.ENTRIES_SAVED).map((l) => l.payload)).toEqual([
      { part: "map", count: 1 },
    ]);
  });

  it("refuses an Undo once the branch is full again, keeping the newer line", async () => {
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `f${i}`, text: `Thing ${i}` }));
    useWorkspaceStore.setState({
      knowProfiles: [
        person("k1", "Maya", {
          map: { heads: [{ id: "fun", label: "What I do for fun" }], items: { fun: six } },
        }),
      ],
    });
    await renderPage();
    await openMaps();
    fireEvent.click(screen.getByRole("button", { name: "Delete “Thing 0”" }));
    const field = screen.getByRole("textbox", { name: "Add to What I do for fun" });
    fireEvent.change(field, { target: { value: "Kites" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(ws().knowProfiles![0].map?.items.fun).toHaveLength(6);
    undoLast();
    expect(
      await screen.findByText("This branch is full (6). Delete a line to bring this one back.")
    ).toBeInTheDocument();
    const kept = ws().knowProfiles![0].map?.items.fun.map((i) => i.text);
    expect(kept).toHaveLength(6);
    expect(kept).toContain("Kites");
    expect(kept).not.toContain("Thing 0");
  });

  it("adds, renames and removes a branch of their own with Undo, up to 8", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya")] });
    await renderPage();
    await openMaps();
    fireEvent.change(screen.getByLabelText("Add a branch"), { target: { value: "Music" } });
    fireEvent.click(screen.getByRole("button", { name: "Add branch" }));
    expect(ws().knowProfiles![0].map?.heads.map((h) => h.label)).toEqual(["Music"]);
    fireEvent.click(screen.getByRole("button", { name: "Rename branch Music" }));
    fireEvent.change(screen.getByLabelText("New name for Music"), { target: { value: "Songs" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(ws().knowProfiles![0].map?.heads.map((h) => h.label)).toEqual(["Songs"]);
    fireEvent.click(screen.getByRole("button", { name: "Remove branch Songs" }));
    expect(ws().knowProfiles![0].map).toBeUndefined();
    undoLast();
    expect(ws().knowProfiles![0].map?.heads.map((h) => h.label)).toEqual(["Songs"]);
    // Eight branches is the most.
    const heads = Array.from({ length: 8 }, (_, i) => ({ id: `b${i}`, label: `B${i}` }));
    act(() =>
      useWorkspaceStore.setState({
        knowProfiles: [person("k1", "Maya", { map: { heads, items: {} } })],
      })
    );
    fireEvent.change(screen.getByLabelText("Add a branch"), { target: { value: "Ninth" } });
    fireEvent.click(screen.getByRole("button", { name: "Add branch" }));
    expect(
      screen.getByText("This map has 8 branches. Remove one to start another.")
    ).toBeInTheDocument();
  });

  it("shows things in common across the maps", async () => {
    await renderPage();
    await loadExample();
    await openMaps();
    expect(
      screen.getByText("hiking: Maya (What I do for fun), Lena (What I do for fun)")
    ).toBeInTheDocument();
    // Under the tab, a plain line with a link (the export has it too).
    expect(
      screen.getByRole("link", { name: /^Personal maps are a Management 3\.0 practice/ })
    ).toHaveAttribute("href", "https://management30.com/");
  });
});

/* ── Prompts and Ask Amr ──────────────────────────────────────────── */

describe("the prompt list", () => {
  it("adds a prompt, refuses a label it has, and puts the starter list back with Undo", async () => {
    await renderPage();
    await manualsLoaded();
    const label = screen.getByLabelText("New prompt: label");
    fireEvent.change(label, { target: { value: "Focus time" } });
    fireEvent.change(screen.getByLabelText("New prompt: question"), {
      target: { value: "When should people hold off?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add prompt to the list" }));
    expect(knowSettings().manualPrompts.at(-1)).toMatchObject({ label: "Focus time" });
    expect(logged(KNOW_EACH_OTHER_ACTIONS.PROMPTS_CHANGED).at(-1)?.payload).toEqual({
      part: "manual",
      count: 9,
      source: "typed",
    });
    fireEvent.change(screen.getByLabelText("New prompt: label"), {
      target: { value: "focus TIME" },
    });
    fireEvent.change(screen.getByLabelText("New prompt: question"), {
      target: { value: "Again?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add prompt to the list" }));
    expect(await screen.findByText("This list already has “focus TIME”.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove Focus time" }));
    expect(knowSettings().manualPrompts).toHaveLength(8);
    undoLast();
    expect(knowSettings().manualPrompts).toHaveLength(9);
    fireEvent.click(screen.getByRole("button", { name: "Use the starter list" }));
    expect(knowSettings().manualPrompts).toHaveLength(8);
    undoLast();
    expect(knowSettings().manualPrompts).toHaveLength(9);
  });

  it("keeps a prompt added after Use the starter list when that is undone", async () => {
    await renderPage();
    await manualsLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Use the starter list" }));
    const back = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    fireEvent.change(screen.getByLabelText("New prompt: label"), {
      target: { value: "Focus time" },
    });
    fireEvent.change(screen.getByLabelText("New prompt: question"), {
      target: { value: "When should people hold off?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add prompt to the list" }));
    act(() => back.action.onClick());
    expect(knowSettings().manualPrompts).toHaveLength(9);
    expect(knowSettings().manualPrompts.map((p) => p.label)).toContain("Focus time");
  });

  it("keeps a starter prompt renamed since when the starter list is undone, and says so", async () => {
    await renderPage();
    await manualsLoaded();
    const old = knowSettings().manualPrompts.map((p) => p.id);
    act(() => updateKnowSettings((s) => ({ ...s, manualPrompts: s.manualPrompts.slice(1) })));
    fireEvent.click(screen.getByRole("button", { name: "Use the starter list" }));
    act(() =>
      updateKnowSettings((s) => ({
        ...s,
        manualPrompts: s.manualPrompts.map((p) =>
          p.id === old[0] ? { ...p, label: "Renamed since" } : p
        ),
      }))
    );
    undoLast();
    expect(knowSettings().manualPrompts.map((p) => p.label)).toContain("Renamed since");
    expect(toastSpy).toHaveBeenLastCalledWith("Kept what was changed on the prompts since.", {
      kind: "warning",
    });
  });

  it("puts the team's own order back when Use the starter list is undone", async () => {
    await renderPage();
    await manualsLoaded();
    const labels = () => knowSettings().manualPrompts.map((p) => p.label);
    const starter = labels();
    fireEvent.click(screen.getByRole("button", { name: `Move ${starter[2]} up` }));
    fireEvent.click(screen.getByRole("button", { name: `Move ${starter[2]} up` }));
    const own = labels();
    expect(own[0]).toBe(starter[2]);
    fireEvent.click(screen.getByRole("button", { name: "Use the starter list" }));
    expect(labels()).toEqual(starter);
    undoLast();
    expect(labels()).toEqual(own);
  });

  it("keeps the newer prompt when a removed one can't come back, saying why", async () => {
    const extra = [
      { id: "extra-one", label: "Extra one", text: "One?" },
      { id: "extra-two", label: "Extra two", text: "Two?" },
    ];
    useKnowSettings.setState({ manualPrompts: [...KNOW_SETTINGS_INITIAL.manualPrompts, ...extra] });
    await renderPage();
    await manualsLoaded();
    const addTyped = (label: string, text: string) => {
      fireEvent.change(screen.getByLabelText("New prompt: label"), { target: { value: label } });
      fireEvent.change(screen.getByLabelText("New prompt: question"), { target: { value: text } });
      fireEvent.click(screen.getByRole("button", { name: "Add prompt to the list" }));
    };
    // The list is full again by the time Undo is pressed.
    fireEvent.click(screen.getByRole("button", { name: "Remove Extra one" }));
    const removeToast = toastSpy.mock.calls.length - 1;
    addTyped("Newest", "Newest?");
    expect(knowSettings().manualPrompts).toHaveLength(10);
    const undoAt = (i: number) => {
      const opts = toastSpy.mock.calls[i]?.[1] as { action?: { onClick: () => void } };
      act(() => opts.action?.onClick());
    };
    undoAt(removeToast);
    expect(
      await screen.findByText(
        "Couldn't bring back “Extra one”: this list is full (10 prompts). Remove one first."
      )
    ).toBeInTheDocument();
    expect(knowSettings().manualPrompts.map((p) => p.label)).toContain("Newest");
    expect(knowSettings().manualPrompts.map((p) => p.label)).not.toContain("Extra one");
    // Its label is in the list again by the time Undo is pressed.
    fireEvent.click(screen.getByRole("button", { name: "Remove Extra two" }));
    const secondToast = toastSpy.mock.calls.length - 1;
    addTyped("extra TWO", "A new question?");
    undoAt(secondToast);
    expect(
      await screen.findByText("Couldn't bring back “Extra two”: the list has “extra TWO” again.")
    ).toBeInTheDocument();
    const kept = knowSettings().manualPrompts.find((p) => p.label === "extra TWO");
    expect(kept?.text).toBe("A new question?");
  });

  it("suggests prompts without AI, adding nothing until accepted, one and all with Undo", async () => {
    useKnowSettings.setState({ manualPrompts: KNOW_SETTINGS_INITIAL.manualPrompts.slice(0, 6) });
    await renderPage();
    await manualsLoaded();
    // A visitor with AI off: the AI line stays hidden, since nothing is sent.
    expect(screen.queryByText(KNOW_PROMPTS_AI_SENDS)).toBeNull();
    fireEvent.change(screen.getByLabelText("Theme (optional)"), { target: { value: "remote" } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest without AI" }));
    const list = await screen
      .findByRole("region", { name: "Suggested prompts" })
      .catch(() => screen.getByText("Suggested prompts").closest("section")!);
    expect(knowSettings().manualPrompts).toHaveLength(6);
    const adds = within(list as HTMLElement).getAllByRole("button", { name: /^Add/ });
    fireEvent.click(adds[0]);
    expect(knowSettings().manualPrompts).toHaveLength(7);
    undoLast();
    expect(knowSettings().manualPrompts).toHaveLength(6);
    // All of them: only four fit; the rest stay, and the list says it's full.
    fireEvent.click(within(list as HTMLElement).getByRole("button", { name: /^Add all/ }));
    expect(knowSettings().manualPrompts).toHaveLength(10);
    expect(screen.getByText("This list is full (10 prompts).")).toBeInTheDocument();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.PROMPTS_CHANGED).at(-1)?.payload).toEqual({
      part: "manual",
      count: 10,
      source: "starter",
    });
  });

  it("asks Amr for a visitor with AI on, with the AI line, and only suggests without AI in a live room", async () => {
    vi.stubEnv("NEXT_PUBLIC_VISITOR_AI", "1");
    localStorage.setItem(VISITOR_AI_CONSENT_KEY, VISITOR_AI_CONSENT_VERSION);
    await renderPage();
    await manualsLoaded();
    expect(screen.getByRole("button", { name: "Ask Amr for prompts" })).toBeInTheDocument();
    expect(screen.getByText(KNOW_PROMPTS_AI_SENDS)).toBeInTheDocument();
    let leave: () => void = () => {};
    act(() => {
      leave = enterLiveVisitorRoom();
    });
    try {
      expect(await screen.findByRole("button", { name: "Suggest without AI" })).toBeInTheDocument();
      expect(screen.queryByText(KNOW_PROMPTS_AI_SENDS)).toBeNull();
    } finally {
      act(() => leave());
    }
  });
});

/* ── Links, export and a live game ────────────────────────────────── */

describe("links, the export and a live game", () => {
  it("opens a tab from ?tab= and a person from ?person=, and says when they were removed", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya"), person("k2", "Omar")] });
    window.history.replaceState(null, "", "/know-each-other?tab=maps&person=k2");
    await renderPage();
    expect(
      await screen.findByRole("heading", { name: "Omar's personal map" }, LOADED)
    ).toBeInTheDocument();
    expect(window.location.search).toBe("");
    cleanup();
    window.history.replaceState(null, "", "/know-each-other?person=gone");
    await renderPage();
    expect(await screen.findByText("Those entries were removed.")).toBeInTheDocument();
  });

  it("exports no game facts and passes no share state, with its note", async () => {
    await renderPage();
    await loadExample();
    const md = screen.getByTestId("export-markdown").textContent ?? "";
    expect(md).toContain("## Maya");
    expect(md).not.toContain("pie-baking");
    expect(exported.props).not.toHaveProperty("shareState");
    expect(exported.props).not.toHaveProperty("jsonData");
    expect(screen.getByText(KNOW_EXPORT_NOTE)).toBeInTheDocument();
  });

  it("keeps a game on everyone's phones going: people held, Remove everyone off, asks before Clear example", async () => {
    await renderPage();
    await loadExample();
    tab("Game");
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }, LOADED));
    expect(screen.getByRole("tab", { name: "Game · live" })).toBeInTheDocument();
    // Switching tabs keeps the game mounted.
    tab("User manuals");
    expect(screen.getByRole("button", { name: "Go live", hidden: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove everyone" })).toBeDisabled();
    expect(screen.getAllByText("End the game first.").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    const dialog = await screen.findByRole("dialog", { name: "End the game for everyone?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "End the game" }));
    await waitFor(() => expect(ws().knowProfiles).toEqual([]));
    expect(game.ends).toBe(1);
  });
});

/* ── A Johari round and a game on this screen ─────────────────────── */

describe("a Johari round and a game on this screen", () => {
  const subject = () => screen.getByTestId("johari-subject").textContent;
  const startRound = async () => {
    tab("Johari");
    fireEvent.click(await screen.findByRole("button", { name: "Start a round" }, LOADED));
  };
  const openMenu = async (name: string, item: string) => {
    fireEvent.pointerDown(screen.getByRole("button", { name: `Options for ${name}` }), {
      button: 0,
      pointerType: "mouse",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: item }));
  };
  const answerAsk = async (title: string, button: string) => {
    const dialog = await screen.findByRole("dialog", { name: title });
    fireEvent.click(within(dialog).getByRole("button", { name: button }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: title })).toBeNull());
  };
  /** A link to this page, as a next step or Amr opens one while it's open. */
  const followLink = (search: string) =>
    act(() => {
      window.history.replaceState(null, "", `/know-each-other${search}`);
      useWorkspaceStore.setState({ workingAgreements: [] });
    });

  it("keeps the round's subject, and asks before another person or removing them", async () => {
    useWorkspaceStore.setState({
      knowProfiles: [person("k1", "Maya"), person("k2", "Omar"), person("k3", "Lena")],
    });
    await renderPage();
    await startRound();
    // Nobody was chosen: the round holds the person it shows, the first here.
    expect(subject()).toBe("k1");
    // Someone added mid-round is added, not shown.
    addPerson("Ravi");
    expect(ws().knowProfiles!.map((p) => p.name)).toContain("Ravi");
    expect(subject()).toBe("k1");
    // Removing someone else asks nothing.
    await openMenu("Lena", "Remove Lena's entries");
    expect(ws().knowProfiles!.map((p) => p.id)).not.toContain("k3");
    expect(screen.queryByRole("dialog")).toBeNull();
    // Another person from the People panel asks; Keep going changes nothing.
    await openMenu("Omar", "Open Omar's map");
    await answerAsk("Stop this round?", "Keep going");
    expect(subject()).toBe("k1");
    expect(screen.getByRole("tab", { name: "Johari" })).toHaveAttribute("aria-selected", "true");
    expect(johari.stops).toBe(0);
    // Removing the subject asks too.
    await openMenu("Maya", "Remove Maya's entries");
    await answerAsk("Stop this round?", "Keep going");
    expect(ws().knowProfiles!.map((p) => p.id)).toContain("k1");
    // The tab's own picker asks; on yes the round stops, then the person changes.
    fireEvent.click(screen.getByRole("button", { name: "Pick the last person" }));
    await answerAsk("Stop this round?", "Stop the round");
    expect(johari.stops).toBe(1);
    const ravi = ws().knowProfiles!.find((p) => p.name === "Ravi")!;
    expect(subject()).toBe(ravi.id);
  });

  it("asks before a ?tab= or ?person= link would end the round", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya"), person("k2", "Omar")] });
    await renderPage();
    await startRound();
    followLink("?tab=maps");
    await answerAsk("Stop this round?", "Keep going");
    expect(screen.getByRole("tab", { name: "Johari" })).toHaveAttribute("aria-selected", "true");
    expect(window.location.search).toBe("");
    followLink("?person=k2");
    await answerAsk("Stop this round?", "Stop the round");
    expect(johari.stops).toBe(1);
    expect(
      await screen.findByRole("heading", { name: "Omar's user manual" }, LOADED)
    ).toBeInTheDocument();
  });

  it("stops the round when Clear example's ask is confirmed, so the ask is true", async () => {
    await renderPage();
    await loadExample();
    await startRound();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    await answerAsk("Stop this round?", "Stop the round");
    expect(johari.stops).toBe(1);
    expect(ws().knowProfiles).toEqual([]);
    // The round reported that it ended: leaving the tab asks nothing now.
    tab("User manuals");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("tab", { name: "User manuals" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
  });

  it("names a game on this screen and a round in one ask, and stops both on yes", async () => {
    await renderPage();
    await loadExample();
    tab("Game");
    fireEvent.click(await screen.findByRole("button", { name: "Play here" }, LOADED));
    await startRound();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    const dialog = await screen.findByRole("dialog", { name: "Stop the game?" });
    expect(
      within(dialog).getByText(
        "The score so far is lost. The Johari round stops too, and its picks so far are dropped."
      )
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Stop the game" }));
    expect(game.stops).toBe(1);
    expect(johari.stops).toBe(1);
    await waitFor(() => expect(ws().knowProfiles).toEqual([]));
  });

  it("says in Remove everyone's ask that the round stops too, and stops it", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("k1", "Maya"), person("k2", "Omar")] });
    await renderPage();
    await startRound();
    fireEvent.click(screen.getByRole("button", { name: "Remove everyone" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Remove everyone's entries?" });
    expect(dialog).toHaveTextContent(
      "The Johari round stops too, and its picks so far are dropped."
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove everyone" }));
    expect(johari.stops).toBe(1);
    expect(ws().knowProfiles).toEqual([]);
  });
});
