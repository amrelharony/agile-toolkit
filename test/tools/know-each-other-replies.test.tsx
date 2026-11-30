import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { KnowProfile, TeamMember } from "@/lib/stores/workspace-types";
import { KNOW_EACH_OTHER_ACTIONS } from "@/lib/history/event-actions";
import { KNOW_SETTINGS_INITIAL } from "@/lib/know-each-other/state";
import { knowSettings, useKnowSettings } from "@/lib/know-each-other/store";
import {
  KNOW_LINK_NOTHING,
  KNOW_LINK_TOO_LONG,
  readFillAsk,
  replyCodes,
  type KnowReply,
} from "@/lib/know-each-other/pack";

/**
 * Know Each Other's fill-in links on the facilitator's page (P3.4 chain
 * C): Copy fill-in link (what it asks for, kept in the settings; too long;
 * nothing to ask; the QR code for a short link and the fallback line for a
 * long one; `link_made` once per link), and Paste replies (several codes,
 * counts only, a fact's text never shown, a missing code said, the match:
 * Use this reply for a person here with Undo, or Add with the Team page's
 * spelling), and a `#reply=` link offered and taken out of the address,
 * readable or not.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
const writeText = vi.hoisted(() => vi.fn<(text: string) => Promise<void>>(async () => {}));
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
// The Johari and Game tabs are other parts': nothing here opens them.
vi.mock("@/app/(tools)/know-each-other/johari-tab", () => ({ JohariTab: () => null }));
vi.mock("@/app/(tools)/know-each-other/game-tab", () => ({ GameTab: () => null }));

import { KnowEachOtherClient } from "@/app/(tools)/know-each-other/know-each-other-client";
import { REPLY_LINK_BROKEN } from "@/app/(tools)/know-each-other/reply-import";

const ws = () => useWorkspaceStore.getState();
const AT = "2026-11-20T09:00:00.000Z";
const SENTINEL = "SENTINEL-FACT-7c";
const LOADED = { timeout: 5000 };
vi.setConfig({ testTimeout: 30_000 });

const member = (id: string, name: string) => ({ id, name }) as TeamMember;
const maya = (): KnowProfile => ({
  id: "know_maya",
  name: "Maya",
  memberId: "m1",
  manual: {
    heads: [{ id: "feedback", label: "How I like feedback" }],
    answers: { feedback: [{ id: "a-old", text: "In writing" }] },
  },
  map: {
    heads: [{ id: "fun", label: "What I do for fun" }],
    items: { fun: [{ id: "i-old", text: "Hiking" }] },
  },
  createdAt: AT,
  updatedAt: AT,
});

const code = (reply: KnowReply) => {
  const made = replyCodes(reply);
  if (!made.ok) throw new Error(made.problem);
  return made.codes;
};
const MAYA_REPLY: KnowReply = {
  id: "maya0001",
  name: "maya",
  manual: [{ headId: "reach-me", label: "Best ways to reach me", text: "Chat first" }],
};
const LEE_REPLY: KnowReply = {
  id: "lee00001",
  name: "Lee",
  manual: [
    { headId: "reach-me", label: "Best ways to reach me", text: "Phone" },
    { headId: "", label: "Mornings", text: "Slow" },
  ],
  facts: [SENTINEL],
  words: { setId: "with-people", picks: ["fair"] },
};

const renderPage = async () => {
  const view = render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <KnowEachOtherClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
  await screen.findByRole("button", { name: "Copy fill-in link" }, LOADED);
  await screen.findByRole("button", { name: "Paste replies" }, LOADED);
  return view;
};
const logged = (action: string) => logs.filter((l) => l.action === action);
const undoAt = (at: number) => {
  const opts = toastSpy.mock.calls.at(at)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const undoLast = () => undoAt(-1);
/** A reply at its caps in 3-byte text: two codes, its user manual and its map. */
const longReply = (id: string, name: string): KnowReply => ({
  id,
  name,
  manual: Array.from({ length: 10 }, (_, i) => ({
    headId: "",
    label: `Prompt ${i}`,
    text: "あ".repeat(280),
  })),
  map: Array.from({ length: 8 }, (_, i) => ({
    headId: "",
    label: `Branch ${i}`,
    items: Array.from({ length: 6 }, () => "あ".repeat(60)),
  })),
});
const paste = (text: string) => {
  if (!screen.queryByRole("textbox", { name: "Reply codes" })) {
    fireEvent.click(screen.getByRole("button", { name: "Paste replies" }));
  }
  fireEvent.change(screen.getByRole("textbox", { name: "Reply codes" }), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Read replies" }));
};
const replies = () => screen.getByRole("list", { name: /to bring in/ });
const options = () => {
  fireEvent.click(screen.getByText("Change what it asks for"));
};
/** A list at its caps, with ids as the page makes them. */
const full = (n: number, prefix: string) =>
  Array.from({ length: n }, (_, i) => ({
    id: `k${prefix}${String(i).padStart(7, "0")}`,
    label: `${prefix}${i} ${"x".repeat(36)}`,
    text: `${prefix}${i} ${"q".repeat(155)}`,
  }));

beforeAll(async () => {
  await Promise.all([
    import("@/app/(tools)/know-each-other/manuals-tab"),
    import("@/app/(tools)/know-each-other/fill-link"),
    import("@/app/(tools)/know-each-other/reply-import"),
    import("@/components/collab/qr-code"),
  ]);
});

beforeEach(() => {
  toastSpy.mockReset();
  writeText.mockClear();
  logs.length = 0;
  localStorage.clear();
  window.history.replaceState(null, "", "/know-each-other");
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  useWorkspaceStore.setState({ knowProfiles: [], teamMembers: [], workingAgreements: [] });
  useKnowSettings.setState({ ...KNOW_SETTINGS_INITIAL });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/* ── Copy fill-in link ─────────────────────────────────────────────── */

describe("Copy fill-in link", () => {
  it("copies the link and logs it once, with the parts it asks for", async () => {
    await renderPage();
    expect(
      screen.getByText(
        "The link asks for a user manual (8 prompts), a personal map (8 branches), 2 game facts and their own words for the Johari window (With other people)."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy fill-in link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = writeText.mock.calls[0][0];
    expect(copied).toMatch(
      new RegExp(`^${window.location.origin}/know-each-other/fill#ask=[A-Za-z0-9_-]+$`)
    );
    expect(readFillAsk(copied.split("#ask=")[1])?.parts).toEqual([
      "manual",
      "map",
      "facts",
      "words",
    ]);
    expect(logged(KNOW_EACH_OTHER_ACTIONS.LINK_MADE)).toEqual([
      { action: "link_made", payload: { parts: ["manual", "map", "facts", "words"] } },
    ]);
    fireEvent.click(screen.getByRole("button", { name: /Copy fill-in link|Copied/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(logged(KNOW_EACH_OTHER_ACTIONS.LINK_MADE)).toHaveLength(1);
  });

  it("keeps what it asks for in the settings, with the name in the link only", async () => {
    await renderPage();
    options();
    fireEvent.click(screen.getByRole("checkbox", { name: "Personal map" }));
    await waitFor(() => expect(knowSettings().linkParts).toEqual(["manual", "facts", "words"]));
    fireEvent.change(screen.getByRole("combobox", { name: "Game facts to ask for" }), {
      target: { value: "3" },
    });
    await waitFor(() => expect(knowSettings().factsAsked).toBe(3));
    fireEvent.change(screen.getByRole("combobox", { name: "Word set to pick from" }), {
      target: { value: "how-i-work" },
    });
    await waitFor(() => expect(knowSettings().wordSetId).toBe("how-i-work"));
    expect(
      screen.getByText(
        "The link asks for a user manual (8 prompts), 3 game facts and their own words for the Johari window (How I work)."
      )
    ).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /Your name/ }), {
      target: { value: "Priya" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Copy fill-in link" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(readFillAsk(writeText.mock.calls[0][0].split("#ask=")[1])).toMatchObject({
      host: "Priya",
      parts: ["manual", "facts", "words"],
      facts: 3,
      wordSetId: "how-i-work",
    });
    expect(JSON.stringify(knowSettings())).not.toContain("Priya");
  });

  it("says when there's nothing to ask, or the link would be too long", async () => {
    await renderPage();
    options();
    for (const name of [
      "User manual",
      "Personal map",
      "Game facts",
      "Their own words for the Johari window",
    ]) {
      fireEvent.click(screen.getByRole("checkbox", { name }));
    }
    expect(await screen.findByText(KNOW_LINK_NOTHING, {}, LOADED)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy fill-in link" })).toBeNull();
    act(() =>
      useKnowSettings.setState({
        ...KNOW_SETTINGS_INITIAL,
        manualPrompts: full(10, "m"),
        mapBranches: full(8, "b"),
        factPrompts: full(10, "f"),
        factsAsked: 3,
      })
    );
    fireEvent.change(screen.getByRole("textbox", { name: /Your name/ }), {
      target: { value: "x".repeat(80) },
    });
    expect(await screen.findByText(KNOW_LINK_TOO_LONG, {}, LOADED)).toBeInTheDocument();
  });

  it("shows a QR code for a short link, logging each link it draws, and the fallback line for a long one", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Show QR code" }));
    expect(
      await screen.findByRole("img", { name: "QR code for the fill-in link" }, LOADED)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide QR code" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    await waitFor(() => expect(logged(KNOW_EACH_OTHER_ACTIONS.LINK_MADE)).toHaveLength(1));
    // A name typed while the code is open draws a new link: that one is logged too.
    options();
    fireEvent.change(screen.getByRole("textbox", { name: /Your name/ }), {
      target: { value: "Priya" },
    });
    await waitFor(() => expect(logged(KNOW_EACH_OTHER_ACTIONS.LINK_MADE)).toHaveLength(2));
    // Hiding and showing the same link again logs nothing more.
    fireEvent.click(screen.getByRole("button", { name: "Hide QR code" }));
    fireEvent.click(screen.getByRole("button", { name: "Show QR code" }));
    await screen.findByRole("img", { name: "QR code for the fill-in link" }, LOADED);
    // A link too long for a QR code shows the fallback line, and isn't logged as drawn.
    act(() => useKnowSettings.setState({ ...KNOW_SETTINGS_INITIAL, manualPrompts: full(3, "m") }));
    expect(
      await screen.findByText("Too long for a QR code: copy or share the link.", {}, LOADED)
    ).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "QR code for the fill-in link" })).toBeNull();
    await act(async () => {
      await import("@/lib/qr/encode");
    });
    expect(logged(KNOW_EACH_OTHER_ACTIONS.LINK_MADE)).toHaveLength(2);
  });

  it("logs a shared link only once the share sheet sends it", async () => {
    const share = vi
      .fn<(data: ShareData) => Promise<void>>()
      .mockRejectedValueOnce(new DOMException("Share canceled", "AbortError"))
      .mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    try {
      await renderPage();
      const button = await screen.findByRole("button", { name: "Share" }, LOADED);
      // Closed unsent: not a link made.
      fireEvent.click(button);
      await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
      await act(async () => {});
      expect(logged(KNOW_EACH_OTHER_ACTIONS.LINK_MADE)).toEqual([]);
      fireEvent.click(button);
      await waitFor(() =>
        expect(logged(KNOW_EACH_OTHER_ACTIONS.LINK_MADE)).toEqual([
          { action: "link_made", payload: { parts: ["manual", "map", "facts", "words"] } },
        ])
      );
      expect(share.mock.calls[1][0].url).toMatch(/\/know-each-other\/fill#ask=[A-Za-z0-9_-]+$/);
    } finally {
      Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    }
  });
});

/* ── Paste replies ─────────────────────────────────────────────────── */

describe("Paste replies", () => {
  it("reads several codes, showing counts only, never a fact's text", async () => {
    await renderPage();
    paste(`From Maya: ${code(MAYA_REPLY)[0]}\nand Lee sent ${code(LEE_REPLY)[0]} thanks`);
    expect(await screen.findByText("2 replies to bring in", {}, LOADED)).toBeInTheDocument();
    const list = replies();
    expect(within(list).getByText("1 answer")).toBeInTheDocument();
    expect(within(list).getByText("2 answers · 1 fact · 1 own word")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SENTINEL);
    expect(document.body.textContent).not.toContain("Chat first");
    // Nothing goes in until a button says so.
    expect(ws().knowProfiles).toEqual([]);
    expect(logs).toEqual([]);
  });

  it("says when a code is missing, can't be read, or the paste holds none", async () => {
    await renderPage();
    const [first] = code(longReply("long0001", "Ravi"));
    paste(`${first}\nKE1.broken`);
    expect(
      await screen.findByText(/1 code of this reply is missing\./, {}, LOADED)
    ).toBeInTheDocument();
    expect(
      screen.getByText("1 code couldn't be read. Ask for it again, copied in full.")
    ).toBeInTheDocument();
    paste("just a message");
    expect(
      await screen.findByText("No reply code there. A reply code starts with KE1.", {}, LOADED)
    ).toBeInTheDocument();
  });

  it("uses a reply for a person here, replacing only its parts, with Undo", async () => {
    useWorkspaceStore.setState({ knowProfiles: [maya()] });
    await renderPage();
    paste(code(MAYA_REPLY)[0]);
    const list = await screen.findByRole("list", { name: /to bring in/ }, LOADED);
    expect(
      within(list).getByText("Matches Maya here. Using it replaces their user manual here.")
    ).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: "Use this reply for Maya" }));
    const row = ws().knowProfiles![0];
    expect(row.manual?.heads).toEqual([{ id: "reach-me", label: "Best ways to reach me" }]);
    expect(row.manual?.answers["reach-me"]?.[0]?.text).toBe("Chat first");
    expect(row.map).toEqual(maya().map);
    expect(row.repliedAt).toBeTruthy();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.REPLY_IMPORTED)).toEqual([
      {
        action: "reply_imported",
        payload: { manual: 1, map: 0, facts: 0, words: 0, replaced: true },
      },
    ]);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Used Maya's reply");
    expect((toastSpy.mock.calls.at(-1)?.[1] as { id?: string }).id).toMatch(
      /^know-reply-maya0001-/
    );
    expect(screen.queryByRole("list", { name: /to bring in/ })).toBeNull();
    undoLast();
    // The row as it was, stamped as changed now (so a sync takes the Undo).
    expect(ws().knowProfiles![0]).toEqual({ ...maya(), updatedAt: expect.any(String) });
  });

  it("undoes one code of a split reply without taking back the other code's part", async () => {
    useWorkspaceStore.setState({ knowProfiles: [maya()] });
    await renderPage();
    const [manualCode, mapCode] = code(longReply("split001", "Maya"));
    paste(manualCode);
    fireEvent.click(await screen.findByRole("button", { name: "Use this reply for Maya" }, LOADED));
    const firstToast = toastSpy.mock.calls.length - 1;
    paste(mapCode);
    fireEvent.click(await screen.findByRole("button", { name: "Use this reply for Maya" }, LOADED));
    const both = ws().knowProfiles![0];
    expect(both.manual?.heads).toHaveLength(10);
    expect(both.map?.heads).toHaveLength(8);
    // Each Undo toast has its own id, though both codes are one reply's.
    const ids = toastSpy.mock.calls.slice(firstToast).map((c) => (c[1] as { id?: string }).id);
    expect(new Set(ids).size).toBe(2);
    // Undo the first code while the second is in: only its user manual goes back.
    undoAt(firstToast);
    const row = ws().knowProfiles![0];
    expect(row.manual).toEqual(maya().manual);
    expect(row.map).toEqual(both.map);
    expect(row.repliedAt).toBe(both.repliedAt);
    // Then the second: the map, and no reply stamp left from either.
    undoLast();
    expect(ws().knowProfiles![0]).toEqual({ ...maya(), updatedAt: expect.any(String) });
  });

  it("numbers replies from one name, says to use the one made last, and names each button apart", async () => {
    useWorkspaceStore.setState({ knowProfiles: [maya()] });
    await renderPage();
    const newer: KnowReply = {
      id: "maya0002",
      name: "Maya",
      manual: [{ headId: "reach-me", label: "Best ways to reach me", text: "Call me" }],
    };
    const lee2: KnowReply = { ...LEE_REPLY, id: "lee00002", facts: undefined, words: undefined };
    paste([code(newer)[0], code(MAYA_REPLY)[0], code(LEE_REPLY)[0], code(lee2)[0]].join("\n"));
    const list = await screen.findByRole("list", { name: /to bring in/ }, LOADED);
    expect(
      screen.getByText("Maya sent 2 replies: use the one they made last.")
    ).toBeInTheDocument();
    expect(screen.getByText("Lee sent 2 replies: use the one they made last.")).toBeInTheDocument();
    expect(within(list).getByText("Maya: reply 1 of 2")).toBeInTheDocument();
    expect(within(list).getByText("maya: reply 2 of 2")).toBeInTheDocument();
    const names = within(list)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names).toEqual([
      "Use reply 1 for Maya",
      "Ignore reply 1 from Maya",
      "Use reply 2 for Maya",
      "Ignore reply 2 from maya",
      "Add Lee from reply 1",
      "Ignore reply 1 from Lee",
      "Add Lee from reply 2",
      "Ignore reply 2 from Lee",
    ]);
    expect(new Set(names).size).toBe(names.length);
    // Using one leaves Maya one reply: no number, no line.
    fireEvent.click(within(list).getByRole("button", { name: "Use reply 1 for Maya" }));
    expect(ws().knowProfiles![0].manual?.answers["reach-me"]?.[0]?.text).toBe("Call me");
    expect(screen.queryByText(/^Maya sent/)).toBeNull();
    expect(
      within(replies()).getByRole("button", { name: "Use this reply for Maya" })
    ).toBeInTheDocument();
  });

  it("counts a split reply's code used earlier as in, not missing, until its Undo", async () => {
    useWorkspaceStore.setState({ knowProfiles: [maya()] });
    await renderPage();
    const [manualCode, mapCode] = code(longReply("split002", "Maya"));
    paste(manualCode);
    expect(
      await screen.findByText(/1 code of this reply is missing\./, {}, LOADED)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use this reply for Maya" }));
    const used = toastSpy.mock.calls.length - 1;
    // Its other code comes later: nothing is missing, and the row says why.
    paste(mapCode);
    const list = await screen.findByRole("list", { name: /to bring in/ }, LOADED);
    expect(
      within(list).getByText("1 code of this reply was brought in earlier.")
    ).toBeInTheDocument();
    expect(within(list).queryByText(/is missing/)).toBeNull();
    // Undo of the earlier use takes its code back out: it's missing again.
    undoAt(used);
    expect(within(list).getByText(/1 code of this reply is missing\./)).toBeInTheDocument();
    expect(within(list).queryByText(/brought in earlier/)).toBeNull();
  });

  it("adds a new person from a reply, with the Team page's spelling and id", async () => {
    useWorkspaceStore.setState({ teamMembers: [member("m2", "Omar Haddad")] });
    await renderPage();
    paste(
      [code({ ...MAYA_REPLY, id: "omar0001", name: "omar haddad" })[0], code(LEE_REPLY)[0]].join(
        " "
      )
    );
    const list = await screen.findByRole("list", { name: /to bring in/ }, LOADED);
    expect(
      within(list).getByText(
        "Omar Haddad is on the Team page. Adding them brings in their user manual."
      )
    ).toBeInTheDocument();
    expect(
      within(list).getByText(
        "New person. Adding them brings in their user manual, game facts and own words in “With other people”."
      )
    ).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: "Add Omar Haddad" }));
    expect(ws().knowProfiles).toHaveLength(1);
    expect(ws().knowProfiles![0]).toMatchObject({ name: "Omar Haddad", memberId: "m2" });
    expect(ws().knowProfiles![0].repliedAt).toBeTruthy();
    // Focus moves on to the next reply.
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add Lee" }))
    );
    fireEvent.click(screen.getByRole("button", { name: "Add Lee" }));
    const lee = ws().knowProfiles!.find((p) => p.name === "Lee")!;
    expect(lee.facts?.map((f) => f.text)).toEqual([SENTINEL]);
    expect(lee.windows).toEqual([{ setId: "with-people", self: ["fair"] }]);
    expect(logged(KNOW_EACH_OTHER_ACTIONS.PERSON_ADDED)).toHaveLength(2);
    expect(logged(KNOW_EACH_OTHER_ACTIONS.REPLY_IMPORTED).map((l) => l.payload)).toEqual([
      { manual: 1, map: 0, facts: 0, words: 0, replaced: false },
      { manual: 2, map: 0, facts: 1, words: 1, replaced: false },
    ]);
    expect(JSON.stringify(logs)).not.toContain(SENTINEL);
    expect(JSON.stringify(logs)).not.toContain("Lee");
    // The list is empty: focus goes back to the paste box.
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Reply codes" }))
    );
  });

  it("says why a reply couldn't be added, and Ignore takes it off the list", async () => {
    useWorkspaceStore.setState({
      knowProfiles: Array.from({ length: 50 }, (_, i) => ({
        id: `know_p${i}`,
        name: `Person ${i}`,
        createdAt: AT,
        updatedAt: AT,
      })),
    });
    await renderPage();
    paste(code(LEE_REPLY)[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Add Lee" }, LOADED));
    expect(
      screen.getByText("There are 50 people here, the most it holds. Remove someone first.")
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ignore Lee's reply" }));
    expect(screen.queryByRole("list", { name: /to bring in/ })).toBeNull();
    expect(logged(KNOW_EACH_OTHER_ACTIONS.REPLY_IMPORTED)).toEqual([]);
  });
});

/* ── A reply link ──────────────────────────────────────────────────── */

describe("a reply link opened on the page", () => {
  it("offers the reply, and takes it out of the address", async () => {
    window.history.replaceState(null, "", `/know-each-other#reply=${code(LEE_REPLY)[0]}`);
    await renderPage();
    expect(await screen.findByRole("button", { name: "Add Lee" }, LOADED)).toBeInTheDocument();
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/know-each-other");
  });

  it("says when it can't be read, and takes that out too", async () => {
    window.history.replaceState(null, "", "/know-each-other#reply=KE1.cut-short");
    await renderPage();
    expect(await screen.findByText(REPLY_LINK_BROKEN, {}, LOADED)).toBeInTheDocument();
    expect(window.location.hash).toBe("");
  });
});
