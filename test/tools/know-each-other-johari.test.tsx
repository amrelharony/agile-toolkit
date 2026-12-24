import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { KnowProfile, KnowWindow } from "@/lib/stores/workspace-types";
import { KNOW_EACH_OTHER_ACTIONS } from "@/lib/history/event-actions";
import { KNOW_SETTINGS_INITIAL } from "@/lib/know-each-other/state";
import { knowSettings, useKnowSettings } from "@/lib/know-each-other/store";
import { exampleId } from "@/lib/utils/example-id";
import {
  KNOW_JOHARI_PAPER_NOTE,
  KNOW_JOHARI_PASS_NOTE,
  KNOW_JOHARI_WINDOW_NOTE,
} from "@/lib/site/know-disclosure";

/**
 * Know Each Other's Johari tab, on the page: own words up to 4 as
 * checkboxes, saved with Undo; Pass the phone (each sheet leaves the
 * screen, focus on the status line, no totals before the window, nothing
 * below KNOW_JOHARI_MIN, Show the window closes the round and saves with
 * Undo, Start a new round asks first and replaces); Enter counts from paper
 * (validation, save, the replace line, Undo); a person, a tab or a set
 * switched mid-round asks first; a subject removed mid-round saves nothing;
 * the team's words and the window's four panes.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/know-each-other",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));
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
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { KnowEachOtherClient } from "@/app/(tools)/know-each-other/know-each-other-client";

const ws = () => useWorkspaceStore.getState();
const AT = "2026-11-20T09:00:00.000Z";
const LOADED = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const person = (id: string, name: string, over: Partial<KnowProfile> = {}): KnowProfile => ({
  id,
  name,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const row = (id: string) => (ws().knowProfiles ?? []).find((p) => p.id === id);
const windowOf = (id: string): KnowWindow | undefined =>
  row(id)?.windows?.find((w) => w.setId === "with-people");
const logged = (action: string) => logs.filter((l) => l.action === action);
const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};

const renderJohari = async () => {
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <KnowEachOtherClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  fireEvent.mouseDown(await screen.findByRole("tab", { name: "Johari" }, LOADED), { button: 0 });
  await screen.findByLabelText("Whose window", undefined, LOADED);
};
const sheetForm = () => screen.getByRole("group", { name: /words that fit Maya\. Maya, skip/ });
const pick = (container: HTMLElement, ...labels: string[]) => {
  for (const label of labels)
    fireEvent.click(within(container).getByRole("checkbox", { name: label }));
};
/** One person's sheet on the passed phone. */
const passSheet = async (...labels: string[]) => {
  const group = sheetForm();
  pick(group, ...labels);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Done, hide my picks" }));
  });
};
const choose = (way: "Pass the phone" | "Enter counts from paper") =>
  fireEvent.click(screen.getByRole("button", { name: way }));

beforeAll(async () => {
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
  localStorage.clear();
  window.history.replaceState(null, "", "/know-each-other");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({
    knowProfiles: [person("know_maya", "Maya"), person("know_omar", "Omar")],
    teamMembers: [],
    workingAgreements: [],
  });
  useKnowSettings.setState({ ...KNOW_SETTINGS_INITIAL });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("own words", () => {
  it("picks up to 4 as checkboxes, saves with Undo, and keeps them out of sight", async () => {
    await renderJohari();
    fireEvent.click(screen.getByRole("button", { name: "Hand the screen to Maya" }));
    const form = screen.getByRole("group", { name: "Pick up to 4 words that fit you, Maya" });
    expect(within(form).getAllByRole("checkbox")).toHaveLength(12);
    expect(screen.getByText("Only Maya picks here.")).toHaveFocus();
    pick(form, "Fair", "Honest", "Funny", "Tactful");
    expect(within(form).getByRole("checkbox", { name: "Encouraging" })).toBeDisabled();
    // The team's picks hide while the person picks.
    expect(screen.queryByRole("button", { name: "Pass the phone" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save my words" }));
    });
    expect(windowOf("know_maya")?.self?.sort()).toEqual(["fair", "funny", "honest", "tactful"]);
    const saved = screen.getByText(/Maya picked 4 words for themselves/);
    expect(saved).toHaveFocus();
    // The words themselves show only in the window.
    expect(screen.queryByText("Honest")).toBeNull();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.ENTRIES_SAVED)).toEqual([
      { action: "entries_saved", payload: { part: "words", count: 1 } },
    ]);
    undoLast();
    expect(windowOf("know_maya")).toBeUndefined();
  });

  it("leaves words picked again since alone when the first save is undone", async () => {
    await renderJohari();
    fireEvent.click(screen.getByRole("button", { name: "Hand the screen to Maya" }));
    pick(screen.getByRole("group", { name: "Pick up to 4 words that fit you, Maya" }), "Fair");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save my words" }));
    });
    const maya = row("know_maya")!;
    act(() =>
      ws().upsertKnowProfile({
        ...maya,
        windows: maya.windows!.map((w) => ({ ...w, self: ["honest", "funny"] })),
      })
    );
    undoLast();
    expect(windowOf("know_maya")?.self).toEqual(["honest", "funny"]);
  });

  it("says nothing on Undo when the words were taken out again by hand", async () => {
    await renderJohari();
    fireEvent.click(screen.getByRole("button", { name: "Hand the screen to Maya" }));
    pick(screen.getByRole("group", { name: "Pick up to 4 words that fit you, Maya" }), "Fair");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save my words" }));
    });
    const maya = row("know_maya")!;
    act(() =>
      ws().upsertKnowProfile({
        ...maya,
        windows: maya.windows!.map((w) => ({ ...w, self: [] })),
      })
    );
    undoLast();
    expect(windowOf("know_maya")?.self ?? []).toEqual([]);
    expect(toastSpy).not.toHaveBeenCalledWith(expect.stringMatching(/^Not undone/), {
      kind: "warning",
    });
  });

  it("cancels back to its button", async () => {
    await renderJohari();
    fireEvent.click(screen.getByRole("button", { name: "Hand the screen to Maya" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Hand the screen to Maya" })).toHaveFocus();
  });
});

describe("pass the phone", () => {
  it("folds each sheet into totals it never shows, then saves the window with Undo", async () => {
    await renderJohari();
    choose("Pass the phone");
    expect(
      screen.getByText(KNOW_JOHARI_PASS_NOTE.replace(/\{name\}/g, "Maya").replace("{min}", "3"))
    ).toBeInTheDocument();
    const show = screen.getByRole("button", { name: "Show the window" });
    expect(show).toBeDisabled();

    await passSheet("Fair", "Honest");
    const status = screen.getByText("1 person has picked. Hand it on.");
    expect(status).toHaveFocus();
    // The sheet left the screen: the next one starts empty.
    expect(within(sheetForm()).getByRole("checkbox", { name: "Fair" })).not.toBeChecked();
    expect(show).toBeDisabled();

    await passSheet("Fair", "Good listener");
    expect(screen.getByText("2 people have picked. Hand it on.")).toHaveFocus();
    expect(show).toBeDisabled();
    // No running totals anywhere.
    expect(screen.queryByText(/of 2 people/)).toBeNull();
    expect(windowOf("know_maya")).toBeUndefined();

    await passSheet("Fair");
    expect(show).toBeEnabled();
    await act(async () => {
      fireEvent.click(show);
    });
    expect(windowOf("know_maya")?.peers).toMatchObject({
      people: 3,
      how: "pass",
      counts: { fair: 3, honest: 1, listener: 1 },
    });
    expect(logged(KNOW_EACH_OTHER_ACTIONS.WINDOW_SAVED)).toEqual([
      { action: "window_saved", payload: { set: "with-people", people: 3, how: "pass" } },
    ]);
    // The round closed: no form, no more sheets.
    expect(screen.queryByRole("button", { name: "Done, hide my picks" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Words the team picked for Maya" })).toHaveFocus();
    expect(screen.getByText("3 of 3 people")).toBeInTheDocument();
    undoLast();
    expect(windowOf("know_maya")).toBeUndefined();
  });

  it("asks before a new round, and its window replaces the old totals", async () => {
    await renderJohari();
    choose("Pass the phone");
    for (let i = 0; i < 3; i++) await passSheet("Fair");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Show the window" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Start a new round" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Start a new round?");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Start a new round" }));
    });
    // The button that asked is gone: focus lands on the new round's status line.
    await waitFor(() =>
      expect(screen.getByText("Hand the phone to the first person.")).toHaveFocus()
    );
    expect(screen.getByText(/Replaces the picks of 3 people from/)).toBeInTheDocument();
    for (let i = 0; i < 4; i++) await passSheet("Honest");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Show the window" }));
    });
    expect(windowOf("know_maya")?.peers).toMatchObject({ people: 4, counts: { honest: 4 } });
    undoLast();
    expect(windowOf("know_maya")?.peers).toMatchObject({ people: 3, counts: { fair: 3 } });
  });

  it("keeps the earlier window and the own words off the passed phone until the round ends", async () => {
    useWorkspaceStore.setState({
      knowProfiles: [
        person("know_maya", "Maya", {
          windows: [
            {
              setId: "with-people",
              self: ["fair"],
              peers: { counts: { honest: 3 }, people: 3, how: "pass", at: AT },
            },
          ],
        }),
      ],
    });
    await renderJohari();
    const results = () => screen.queryByRole("heading", { name: "Words the team picked for Maya" });
    expect(results()).toBeInTheDocument();
    const offScreen = () => {
      expect(results()).toBeNull();
      expect(screen.queryByText("3 of 3 people")).toBeNull();
      expect(screen.queryByRole("button", { name: "Show Maya's window" })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Hand the screen to Maya/ })).toBeNull();
      expect(
        screen.getByText("Maya's own words wait until this round is over.")
      ).toBeInTheDocument();
    };
    choose("Pass the phone");
    offScreen();
    await passSheet("Fair");
    offScreen();

    // Stop the round asks once anyone has picked, then brings them back.
    fireEvent.click(screen.getByRole("button", { name: "Stop the round" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Stop this round?");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Stop the round" }));
    });
    expect(results()).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Hand the screen to Maya again" })
    ).toBeInTheDocument();
    const passWay = screen.getByRole("button", { name: "Pass the phone" });
    expect(passWay).toHaveAttribute("aria-pressed", "false");
    // Stop the round went with the round: focus is back on the button that opened it.
    await waitFor(() => expect(passWay).toHaveFocus());
    expect(windowOf("know_maya")?.peers?.counts).toEqual({ honest: 3 });

    // Before anyone picks it stops at once.
    choose("Pass the phone");
    offScreen();
    fireEvent.click(screen.getByRole("button", { name: "Stop the round" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(results()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pass the phone" })).toHaveFocus();

    // A closed round shows its own window.
    choose("Pass the phone");
    for (let i = 0; i < 3; i++) await passSheet("Fair");
    offScreen();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Show the window" }));
    });
    expect(results()).toHaveFocus();
    expect(screen.getByRole("button", { name: "Show Maya's window" })).toBeInTheDocument();
    expect(windowOf("know_maya")?.peers?.counts).toEqual({ fair: 3 });
  });

  it("asks before another person, tab or set ends a round, and drops the picks on yes", async () => {
    await renderJohari();
    choose("Pass the phone");
    await passSheet("Fair");

    // Its own picker: the page asks.
    fireEvent.change(screen.getByLabelText("Whose window"), { target: { value: "know_omar" } });
    let dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Stop this round?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep going" }));
    expect(screen.getByText("1 person has picked. Hand it on.")).toBeInTheDocument();

    // Another tab: the page asks too.
    fireEvent.mouseDown(screen.getByRole("tab", { name: "User manuals" }), { button: 0 });
    dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("The picks so far are dropped.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep going" }));

    // The word set: the tab asks.
    fireEvent.change(screen.getByLabelText("Word set"), { target: { value: "how-i-work" } });
    dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Stop this round?");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Stop the round" }));
    });
    expect(screen.getByLabelText("Word set")).toHaveValue("how-i-work");
    expect(knowSettings().wordSetId).toBe("how-i-work");
    expect(row("know_maya")?.windows).toBeUndefined();

    // Not busy any more: switching goes straight through.
    fireEvent.change(screen.getByLabelText("Whose window"), { target: { value: "know_omar" } });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "Omar's own words" })).toBeInTheDocument();
  });

  it("saves nothing when the subject was removed meanwhile", async () => {
    await renderJohari();
    choose("Pass the phone");
    await passSheet("Fair");
    act(() => ws().removeKnowProfile("know_maya"));
    expect(
      await screen.findByText("Their entries were removed, so nothing was saved.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show the window" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Stop the round" }));
    });
    expect(screen.getByRole("heading", { name: "Omar's own words" })).toBeInTheDocument();
    // The tab moved on to Omar: focus is on the picker that shows him.
    await waitFor(() => expect(screen.getByLabelText("Whose window")).toHaveFocus());
    expect(screen.getByLabelText("Whose window")).toHaveValue("know_omar");
    expect(row("know_omar")?.windows).toBeUndefined();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.WINDOW_SAVED)).toEqual([]);
  });

  it("ends the round when its only person is removed, so the page stops asking about it", async () => {
    useWorkspaceStore.setState({ knowProfiles: [person("know_maya", "Maya")] });
    await renderJohari();
    choose("Pass the phone");
    await passSheet("Fair");
    // A sync (or Amr) removes Maya, the only person here.
    act(() => ws().removeKnowProfile("know_maya"));
    expect(
      await screen.findByText("Add a person above, then pick their words here.")
    ).toBeInTheDocument();
    // No round is left to stop: Load an example goes straight through, and shows its person.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByLabelText("Whose window", undefined, LOADED)).toHaveValue(
      exampleId("know-maya")
    );
  });
});

describe("counts from paper", () => {
  it("checks the counts, saves the totals with Undo, and says what it replaces", async () => {
    useWorkspaceStore.setState({
      knowProfiles: [
        person("know_maya", "Maya", {
          windows: [
            {
              setId: "with-people",
              self: ["fair"],
              peers: { counts: { honest: 3 }, people: 3, how: "pass", at: AT },
            },
          ],
        }),
      ],
    });
    await renderJohari();
    choose("Enter counts from paper");
    expect(
      screen.getByText(KNOW_JOHARI_PAPER_NOTE.replace(/\{name\}/g, "Maya"))
    ).toBeInTheDocument();
    expect(screen.getByText("Replaces the picks of 3 people from 20 Nov.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("People who took part"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Fair"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save counts" }));
    expect(screen.getByText("That's more than the 4 people who took part.")).toBeInTheDocument();
    expect(windowOf("know_maya")?.peers?.people).toBe(3);

    fireEvent.change(screen.getByLabelText("Fair"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Honest"), { target: { value: "2" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save counts" }));
    });
    expect(windowOf("know_maya")).toMatchObject({
      self: ["fair"],
      peers: { people: 4, how: "paper", counts: { fair: 4, honest: 2 } },
    });
    expect(logged(KNOW_EACH_OTHER_ACTIONS.WINDOW_SAVED)).toEqual([
      { action: "window_saved", payload: { set: "with-people", people: 4, how: "paper" } },
    ]);
    expect(screen.getByLabelText("People who took part")).toHaveValue(null);
    undoLast();
    expect(windowOf("know_maya")).toMatchObject({
      self: ["fair"],
      peers: { people: 3, counts: { honest: 3 } },
    });
  });

  it("leaves the team's words counted again since alone when older counts are undone", async () => {
    await renderJohari();
    choose("Enter counts from paper");
    fireEvent.change(screen.getByLabelText("People who took part"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Fair"), { target: { value: "4" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save counts" }));
    });
    const maya = row("know_maya")!;
    const newer = { counts: { funny: 5 }, people: 5, how: "pass" as const, at: AT };
    act(() =>
      ws().upsertKnowProfile({
        ...maya,
        windows: maya.windows!.map((w) => ({ ...w, peers: newer })),
      })
    );
    undoLast();
    expect(windowOf("know_maya")?.peers).toEqual(newer);
  });

  it("asks before typed counts are dropped", async () => {
    await renderJohari();
    choose("Enter counts from paper");
    fireEvent.change(screen.getByLabelText("People who took part"), { target: { value: "5" } });
    choose("Pass the phone");
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Stop this round?");
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Stop the round" }));
    });
    expect(screen.getByRole("button", { name: "Pass the phone" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });
});

describe("the results", () => {
  const omar = () =>
    person("know_omar", "Omar", {
      windows: [
        {
          setId: "with-people",
          self: ["listener", "plain-spoken", "funny", "fair"],
          peers: {
            counts: { listener: 4, "plain-spoken": 2, encouraging: 3, "says-thanks": 1 },
            people: 5,
            how: "paper",
            at: AT,
          },
        },
      ],
    });

  it("shows the team's words, then the four panes on request, focus on the window", async () => {
    useWorkspaceStore.setState({ knowProfiles: [omar()] });
    await renderJohari();
    expect(
      screen.getByRole("heading", { name: "Words the team picked for Omar" })
    ).toBeInTheDocument();
    expect(screen.getByText("4 of 5 people")).toBeInTheDocument();
    // Own words stay out of sight until the window opens.
    expect(screen.queryByRole("heading", { name: "Hidden" })).toBeNull();
    expect(
      screen.getByText(KNOW_JOHARI_WINDOW_NOTE.replace(/\{name\}/g, "Omar"))
    ).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Show Omar's window" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Omar's window" })).toHaveFocus()
    );
    const pane = (name: string) =>
      screen.getByRole("heading", { name, level: 4 }).parentElement as HTMLElement;
    expect(within(pane("Open")).getByText(/Good listener/)).toBeInTheDocument();
    expect(within(pane("Blind")).getByText(/Encouraging/)).toBeInTheDocument();
    expect(within(pane("Hidden")).getByText("Funny")).toBeInTheDocument();
    expect(within(pane("Unknown")).getByText("Honest")).toBeInTheDocument();
  });

  it("says when the person hasn't picked their own words", async () => {
    const o = omar();
    o.windows = [{ ...o.windows![0], self: undefined }];
    useWorkspaceStore.setState({ knowProfiles: [o] });
    await renderJohari();
    expect(screen.getByText("Omar hasn't picked their own words yet.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Show Omar's window" })).toBeNull();
  });

  it("wraps the buttons that carry a long name, so a phone never scrolls sideways", async () => {
    const long = "Maria-Fernanda Gonzalez de la Fuente Rodriguez";
    const o = omar();
    useWorkspaceStore.setState({ knowProfiles: [{ ...o, name: long }] });
    await renderJohari();
    for (const label of [`Hand the screen to ${long} again`, `Show ${long}'s window`]) {
      const button = screen.getByRole("button", { name: label });
      expect(button).toHaveClass(
        "whitespace-normal",
        "[overflow-wrap:anywhere]",
        "max-w-full",
        "h-auto"
      );
      expect(button).not.toHaveClass("shrink-0");
    }
  });

  it("shows the credit line", async () => {
    await renderJohari();
    expect(screen.getByText(/Joseph Luft and Harrington Ingham's model/)).toBeInTheDocument();
  });
});
