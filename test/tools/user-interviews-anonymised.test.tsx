import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Interview, InterviewQuote } from "@/lib/stores/workspace-types";
import { addDays } from "@/lib/flow/days";
import { todayLocalISO } from "@/lib/utils/formatters";
import { UI_ID } from "@/lib/interviews/model";
import { OPPORTUNITY_TREE_ID } from "@/lib/opportunity-tree/model";

/**
 * What "Anonymise" (on by default) leaves in the User Interview Log's
 * anonymised outputs: no participant's name, email or phone number in the
 * CSV, the JSON, the Markdown or the AI prompt, tags and theme names
 * included, with the theme counts the page shows with it off; a rename
 * that carries the new name into the notes, quotes and tags, so the old
 * one never reaches an anonymised output or the Opportunity Tree; and an
 * interview list beside an open theme that names people as its quotes do.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => (
    <pre data-testid="ai-prompt">{config.prompts.map((p) => p.prompt).join("\n")}</pre>
  ),
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({
    markdown,
    csvData,
    jsonData,
  }: {
    markdown?: string;
    csvData?: unknown;
    jsonData?: unknown;
  }) => (
    <>
      <pre data-testid="export-markdown">{markdown}</pre>
      <pre data-testid="export-csv">{JSON.stringify(csvData)}</pre>
      <pre data-testid="export-json">{JSON.stringify(jsonData)}</pre>
    </>
  ),
}));

import { UserInterviewsClient } from "@/app/(tools)/user-interviews/user-interviews-client";
import { buildExample } from "@/app/(tools)/user-interviews/example";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/user-interviews";
import "@/lib/actions/workspace";

const TODAY = todayLocalISO();
const ago = (n: number) => addDays(TODAY, -n) as string;
const OUTPUTS = ["export-csv", "export-json", "export-markdown", "ai-prompt"] as const;

const quote = (id: string, text: string, tags: string[] = []): InterviewQuote => ({
  id,
  text,
  tags,
});
const interview = (id: string, participant: string, over: Partial<Interview> = {}): Interview => ({
  id,
  participant,
  date: ago(5),
  quotes: [],
  ...over,
});

const ws = () => useWorkspaceStore.getState();
const stored = () => (ws().userInterviewLogs ?? []).find((d) => d.id === UI_ID)?.interviews ?? [];
const one = (id: string) => stored().find((i) => i.id === id);
const nodes = () =>
  (ws().opportunityTrees ?? []).find((d) => d.id === OPPORTUNITY_TREE_ID)?.nodes ?? [];
const seed = (list: Interview[]) =>
  useWorkspaceStore.setState({
    userInterviewLogs: [{ id: UI_ID, interviews: list }],
    opportunityTrees: [],
  });

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <UserInterviewsClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );
const list = () => screen.getByRole("list", { name: "Interviews, newest first" });
const rows = () => within(list()).getAllByRole("button");
const openInterview = (name: RegExp) =>
  fireEvent.click(within(list()).getByRole("button", { name }));
const pane = () => screen.getByRole("region", { name: /^Interview with/ });
const output = (id: (typeof OUTPUTS)[number]) => screen.getByTestId(id).textContent ?? "";

/** Runs an agent action in the browser, as the page's agent does. */
const agent = async (id: string, params: Record<string, unknown>) => {
  const action = registry.get(id)!;
  const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
  let out: unknown;
  await act(async () => {
    out = await action.handler!(action.paramsSchema.parse(params), ctx);
  });
  return out;
};

/** The Markdown theme table's rows: [theme, "n of m", quotes]. */
const themeRows = (md: string) =>
  md
    .split("\n")
    .filter((l) => /^\| .+ \| \d+ of \d+ \| \d+ \|$/.test(l))
    .map((l) => l.slice(2, -2).split(" | "));

beforeEach(() => {
  toastSpy.mockReset();
  toastSpy.warning.mockReset();
  seed([]);
});

/* ── Tags and themes ────────────────────────────────────────────────── */

describe("tags and themes in the anonymised outputs", () => {
  // Names, emails and phone numbers typed as tags, as well as in the text.
  const LOG = [
    interview("n", "Nora Orbit", {
      date: ago(2),
      context: "Nora Orbit, pilot lead. Email nora@example.com or call +1 202-555-0142.",
      quotes: [
        quote("q1", "Nora needs export, call +1 202-555-0142.", [
          "exports",
          "nora orbit",
          "channel@example.com",
          "sam",
        ]),
        quote("q2", "Reports again", ["ops@example.com"]),
      ],
    }),
    interview("s", "Sam, engineering manager", {
      date: ago(9),
      context: "Sam runs the platform team.",
      quotes: [quote("q3", "Sam said exports time out", ["Exports", "nora orbit"])],
    }),
  ];
  const IDENTIFYING = /nora|orbit|\bsam\b|engineering manager|example\.com|555-0142/i;

  it("leave no participant's name, email or phone in the CSV, JSON, Markdown or AI prompt", () => {
    seed(LOG);
    renderPage();
    expect(screen.getByRole("checkbox", { name: "Anonymise" })).toBeChecked();
    for (const id of OUTPUTS) expect(output(id), id).not.toMatch(IDENTIFYING);
    // The files and the prompt say so, and now it is true.
    expect(output("export-markdown")).toContain("_Anonymised: participants are numbered.");
    expect(output("ai-prompt")).toContain("Participants are anonymised as “Participant N”");
    // A tag naming a participant reads as their pseudonym, wherever it is tagged.
    const json = output("export-json");
    expect(json).toContain('"tags":["exports","participant 2","[redacted:email]","participant 1"]');
    expect(json).toContain('"tags":["exports","participant 2"]');
    expect(output("export-markdown")).toContain(
      "_(exports, participant 2, [redacted:email], participant 1)_"
    );
  });

  it("keep the theme counts the page shows with Anonymise off", () => {
    seed(LOG);
    renderPage();
    /** The prompts' theme lines, without the theme: "2 of 2 participants (2 quotes)". */
    const promptCounts = () =>
      Array.from(
        output("ai-prompt").matchAll(/^- .+: (\d+ of 2 participants \(\d+ quotes?\))$/gm),
        (m) => m[1]
      );
    const on = themeRows(output("export-markdown"));
    const onPrompt = promptCounts();
    fireEvent.click(screen.getByRole("checkbox", { name: "Anonymise" }));
    const off = themeRows(output("export-markdown"));
    const offPrompt = promptCounts();
    expect(off.map((r) => r[0])).toEqual([
      "exports",
      "nora orbit",
      "channel@example.com",
      "ops@example.com",
      "sam",
    ]);
    // Same rows, same counts: the two email tags stay two themes.
    expect(on.map((r) => r.slice(1))).toEqual(off.map((r) => r.slice(1)));
    expect(on.map((r) => r[0])).toEqual([
      "exports",
      "participant 2",
      "[redacted:email]",
      "[redacted:email]",
      "participant 1",
    ]);
    // Both prompts list the five themes.
    expect(onPrompt).toHaveLength(10);
    expect(onPrompt).toEqual(offPrompt);
  });

  it("name the themes on the page as the exports do while Anonymise is on", () => {
    seed([
      interview("n", "Nora Orbit", {
        quotes: [quote("q1", "Slow", ["nora orbit"]), quote("q2", "Slower", ["nora orbit"])],
      }),
    ]);
    renderPage();
    // The page's own verdict line, not the copies in the exports.
    const verdict = () =>
      screen.getAllByText(/is the strongest theme/).find((el) => el.tagName === "P");
    expect(verdict()).toHaveTextContent(/^“participant 1” is the strongest/);
    const theme = screen.getByRole("button", { name: /^participant 1 · 1 of 1 person/ });
    fireEvent.click(theme);
    const tagged = screen.getByRole("region", { name: "Quotes tagged participant 1" });
    expect(tagged.textContent).not.toMatch(/nora/i);
    expect(screen.getByText("1 interview with “participant 1”")).toBeInTheDocument();
    // Off, the theme reads as typed, and stays open.
    fireEvent.click(screen.getByRole("checkbox", { name: "Anonymise" }));
    expect(verdict()).toHaveTextContent(/^“nora orbit” is the strongest/);
    expect(screen.getByRole("region", { name: "Quotes tagged nora orbit" })).toBeInTheDocument();
  });
});

/* ── Renaming a participant ─────────────────────────────────────────── */

describe("renaming a participant", () => {
  // Logged under the real name, notes in first names and the name as a
  // tag, then pseudonymised.
  const NORA = interview("n", "Nora Orbit", {
    date: ago(3),
    context: "Nora Orbit runs the pilot. Email nora@example.com.",
    quotes: [quote("q1", "Nora said the export is slow.", ["exports", "nora orbit", "nora"])],
  });
  // Another interview whose quote is tagged with her name.
  const SAM = interview("s", "Sam", {
    date: ago(1),
    quotes: [quote("q2", "Same for us.", ["nora orbit", "exports"])],
  });
  const rename = (to: string) => {
    const name = within(pane()).getByLabelText(/^Participant/);
    fireEvent.change(name, { target: { value: to } });
    return name;
  };
  const replaceBox = (from = "Nora Orbit") =>
    within(pane()).queryByRole("checkbox", { name: new RegExp(`^Also replace “${from}”`) });
  const tagsBox = () => within(pane()).queryByRole("checkbox", { name: /^Also rename tags/ });
  /** Clicks Undo on the last toast. */
  const undoLast = () => {
    const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } };
    act(() => opts.action?.onClick());
  };
  /** Raises the interview's first quote at the tree's root; the new node's title. */
  const raiseFirst = () => {
    fireEvent.click(
      within(pane()).getByRole("button", { name: "Raise as an opportunity: quote 1" })
    );
    fireEvent.click(within(pane()).getByRole("button", { name: "Add to the tree" }));
    return nodes().at(-1)?.text ?? "";
  };

  it("offers, ticked, to replace the old name in the notes and quotes and in the tags, and does", () => {
    seed([NORA]);
    renderPage();
    openInterview(/Nora Orbit/);
    const name = rename("Customer 3");
    expect(replaceBox()).toHaveAccessibleName(
      "Also replace “Nora Orbit” in this interview’s notes and quotes (2)"
    );
    // Each tag it would change, and what it would read.
    expect(tagsBox()).toHaveAccessibleName(
      "Also rename tags in this interview: “nora orbit” to “customer 3”, “nora” to “customer 3”"
    );
    expect(replaceBox()).toBeChecked();
    expect(tagsBox()).toBeChecked();
    fireEvent.blur(name);
    expect(one("n")).toMatchObject({
      participant: "Customer 3",
      context: "Customer 3 runs the pilot. Email nora@example.com.",
      quotes: [
        { id: "q1", text: "Customer 3 said the export is slow.", tags: ["exports", "customer 3"] },
      ],
    });
    expect(JSON.stringify(one("n"))).not.toMatch(/Nora|Orbit/);
    expect(replaceBox()).toBeNull();
    expect(tagsBox()).toBeNull();
    // Said in a toast with Undo, and the toast doesn't repeat the old name.
    expect(toastSpy).toHaveBeenLastCalledWith(
      "Renamed to Customer 3",
      expect.objectContaining({
        description: "Also replaced the old name in the notes and quotes (2) and 2 tags.",
        action: expect.objectContaining({ label: "Undo" }),
      })
    );
    expect(JSON.stringify(toastSpy.mock.calls.at(-1)?.[1])).not.toMatch(/Nora|Orbit/);
  });

  it("leaves no old name in any anonymised output afterwards", () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    fireEvent.keyDown(rename("Customer 3"), { key: "Enter" });
    for (const id of OUTPUTS) {
      expect(output(id), id).not.toMatch(/nora|orbit|example\.com/i);
    }
    expect(output("export-markdown")).toContain("- “Participant 1 said the export is slow.”");
    // Nor in the themes on the page.
    expect(
      screen.getByRole("list", { name: "Themes, most participants first" })
    ).not.toHaveTextContent(/nora|orbit/i);
  });

  // The old name in another case than the label's: the anonymiser masked
  // each of these before the rename, so the rename must leave none.
  it.each([
    [
      "a first name in lower case",
      interview("n", "Nora Orbit", {
        context: "met nora at the pilot.",
        quotes: [quote("q1", "nora said the export is slow.", ["exports"])],
      }),
    ],
    [
      "a label typed in capitals",
      interview("n", "NORA ORBIT", {
        quotes: [quote("q1", "Nora said the export is slow.", ["exports"])],
      }),
    ],
    [
      "a one-word label",
      interview("n", "Nora", {
        quotes: [quote("q1", "we asked nora about exports. @nora agreed.", ["exports"])],
      }),
    ],
  ])("leaves no old name anywhere anonymised after renaming %s", (_case, before) => {
    seed([before]);
    renderPage();
    for (const id of OUTPUTS) expect(output(id), `${id} before`).not.toMatch(/nora/i);
    openInterview(/nora/i);
    const name = rename("Customer 3");
    expect(replaceBox(before.participant)).toBeChecked();
    fireEvent.keyDown(name, { key: "Enter" });
    expect(JSON.stringify(one("n"))).not.toMatch(/nora/i);
    for (const id of OUTPUTS) expect(output(id), id).not.toMatch(/nora/i);
    expect(raiseFirst()).not.toMatch(/nora/i);
  });

  it("replaces the old name in another interview's tags too, and themes then read the new one", () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    const name = rename("Customer 3");
    expect(tagsBox()).toHaveAccessibleName(
      "Also rename tags in this interview and 1 other: “nora orbit” to “customer 3”, “nora” to “customer 3”"
    );
    fireEvent.keyDown(name, { key: "Enter" });
    expect(one("s")?.quotes[0]).toEqual({ ...SAM.quotes[0], tags: ["customer 3", "exports"] });
    expect(JSON.stringify(stored())).not.toMatch(/orbit|"nora"/i);
    fireEvent.click(screen.getByRole("checkbox", { name: "Anonymise" }));
    const themes = screen.getByRole("list", { name: "Themes, most participants first" });
    expect(
      within(themes).getByRole("button", { name: /^customer 3 · 2 of 2 people/ })
    ).toBeVisible();
    expect(themes).not.toHaveTextContent(/nora|orbit/i);
  });

  // "summer" is Summer Lee's first name, and a word in other people's tags.
  const SUMMER = [
    interview("u", "Summer Lee", {
      date: ago(4),
      quotes: [quote("q1", "Slow in summer.", ["summer lee", "exports"])],
    }),
    interview("b", "Ben", { date: ago(2), quotes: [quote("q2", "Pricey.", ["summer sale"])] }),
    interview("c", "Cara", {
      date: ago(1),
      quotes: [quote("q3", "Cheap.", ["summer sale", "pricing"])],
    }),
  ];

  it("names a tag in other interviews that only holds the old first name, and keeps it when unticked", () => {
    seed(SUMMER);
    renderPage();
    openInterview(/Summer Lee/);
    const name = rename("Customer 3");
    expect(tagsBox()).toHaveAccessibleName(
      "Also rename tags in this interview and 2 others: “summer lee” to “customer 3”, “summer sale” to “customer 3 sale”"
    );
    fireEvent.click(tagsBox()!);
    expect(tagsBox()).not.toBeChecked();
    expect(replaceBox("Summer Lee")).toBeChecked();
    fireEvent.keyDown(name, { key: "Enter" });
    // Only her notes changed: every tag, hers and theirs, stays as typed.
    expect(stored()).toEqual([
      {
        ...SUMMER[0],
        participant: "Customer 3",
        quotes: [{ ...SUMMER[0].quotes[0], text: "Slow in Customer 3." }],
      },
      SUMMER[1],
      SUMMER[2],
    ]);
    // The theme still counts the two people who raised it.
    fireEvent.click(screen.getByRole("checkbox", { name: "Anonymise" }));
    expect(screen.getByRole("button", { name: /^summer sale · 2 of 3 people/ })).toBeVisible();
  });

  it("takes a whole rename back with Undo, the other interviews' tags included", () => {
    seed(SUMMER);
    renderPage();
    openInterview(/Summer Lee/);
    fireEvent.keyDown(rename("Customer 3"), { key: "Enter" });
    expect(one("b")?.quotes[0].tags).toEqual(["customer 3 sale"]);
    expect(one("c")?.quotes[0].tags).toEqual(["customer 3 sale", "pricing"]);
    undoLast();
    expect(stored()).toEqual(SUMMER);
    expect(toastSpy.warning).not.toHaveBeenCalled();
    expect(within(pane()).getByLabelText(/^Participant/)).toHaveValue("Summer Lee");
  });

  /** Clicks Undo on the latest toast titled `title`. */
  const undoToast = (title: string) => {
    const call = [...toastSpy.mock.calls].reverse().find((c) => c[0] === title);
    const opts = call?.[1] as { action?: { onClick: () => void } } | undefined;
    expect(opts?.action, title).toBeDefined();
    act(() => opts?.action?.onClick());
  };

  const REFUSED = "The rename wasn't undone";
  const REFUSED_WHY = "The interview was deleted, or its participant renamed again, since.";

  it("puts nothing back when the participant was renamed again before Undo", () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    fireEvent.keyDown(rename("Customer 3"), { key: "Enter" });
    fireEvent.keyDown(rename("Customer 3, PM"), { key: "Enter" });
    const kept = stored();
    expect(one("n")?.participant).toBe("Customer 3, PM");
    // Undo on the first rename's toast: the notes and tags would name Nora
    // again under a participant called something else, so nothing goes back.
    expect(toastSpy.warning).not.toHaveBeenCalled();
    undoToast("Renamed to Customer 3");
    expect(stored()).toEqual(kept);
    // Said on screen, not only to screen readers, and with no name in it.
    expect(toastSpy.warning).toHaveBeenCalledTimes(1);
    expect(toastSpy.warning).toHaveBeenCalledWith(REFUSED, { description: REFUSED_WHY });
    for (const id of OUTPUTS) {
      expect(output(id), id).not.toMatch(/nora|orbit|example\.com/i);
    }
    expect(raiseFirst()).not.toMatch(/nora|orbit/i);
  });

  it("puts nothing back when the interview was deleted before Undo", () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    fireEvent.keyDown(rename("Customer 3"), { key: "Enter" });
    expect(one("s")?.quotes[0].tags).toEqual(["customer 3", "exports"]);
    fireEvent.click(within(pane()).getByRole("button", { name: "Delete interview" }));
    expect(one("n")).toBeUndefined();
    undoToast("Renamed to Customer 3");
    expect(toastSpy.warning).toHaveBeenCalledWith(REFUSED, { description: REFUSED_WHY });
    // Sam's tag stays as the rename left it: no participant is called Nora Orbit any more.
    expect(one("s")?.quotes[0].tags).toEqual(["customer 3", "exports"]);
    for (const id of OUTPUTS) {
      expect(output(id), id).not.toMatch(/nora|orbit/i);
    }
  });

  it("keeps an edit made since when a rename is undone", () => {
    const may = interview("m", "May Chen", {
      context: "You may want to ask May.",
      quotes: [quote("q1", "We may ship in May.", ["exports"])],
    });
    seed([may]);
    renderPage();
    openInterview(/May Chen/);
    const name = rename("Customer 3");
    // An ordinary word that is also her name is counted before it changes.
    expect(replaceBox("May Chen")).toHaveAccessibleName(
      "Also replace “May Chen” in this interview’s notes and quotes (4)"
    );
    fireEvent.keyDown(name, { key: "Enter" });
    expect(one("m")?.quotes[0].text).toBe("We Customer 3 ship in Customer 3.");
    // A quote added before Undo stays; the rest goes back as it was.
    act(() => {
      useWorkspaceStore.getState().upsertUserInterviewLog({
        id: UI_ID,
        interviews: [{ ...one("m")!, quotes: [...one("m")!.quotes, quote("q2", "Later.")] }],
      });
    });
    undoLast();
    expect(one("m")).toEqual({ ...may, quotes: [...may.quotes, quote("q2", "Later.")] });
  });

  it("asks when the old name is only in a tag", () => {
    seed([interview("p", "Priya", { quotes: [quote("q", "Exports are slow.", ["priya"])] })]);
    renderPage();
    openInterview(/Priya/);
    const name = rename("Customer 4");
    expect(replaceBox("Priya")).toBeNull();
    expect(tagsBox()).toHaveAccessibleName(
      "Also rename tags in this interview: “priya” to “customer 4”"
    );
    expect(tagsBox()).toBeChecked();
    fireEvent.keyDown(name, { key: "Enter" });
    expect(one("p")?.quotes[0].tags).toEqual(["customer 4"]);
  });

  it("raises a quote to the Opportunity Tree with no old name afterwards", () => {
    seed([NORA]);
    renderPage();
    openInterview(/Nora Orbit/);
    fireEvent.blur(rename("Customer 3"));
    expect(raiseFirst()).toBe("The participant said the export is slow.");
  });

  /* A quote editor open while the participant is renamed. */

  const editQuote1 = () =>
    fireEvent.click(within(pane()).getByRole("button", { name: "Edit quote 1" }));
  /** The open quote editor. */
  const editor = () =>
    within(within(pane()).getByRole("button", { name: "Save quote" }).closest("form")!);
  const editText = () => editor().getByLabelText(/^Quote 1/);
  const editTags = () => editor().getByLabelText(/^Tags/);
  const typeIn = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
  const leaks = () => OUTPUTS.filter((id) => /nora|orbit/i.test(output(id)));

  it("follows a rename in an open quote editor nothing was typed in, so Save keeps the new name", () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    editQuote1();
    expect(editText()).toHaveValue("Nora said the export is slow.");
    fireEvent.keyDown(rename("Customer 3"), { key: "Enter" });
    expect(editText()).toHaveValue("Customer 3 said the export is slow.");
    expect(editTags()).toHaveValue("exports, customer 3");
    // Nothing typed was changed, so there is nothing to say.
    expect(editor().queryByRole("status")).toBeNull();
    fireEvent.click(editor().getByRole("button", { name: "Save quote" }));
    expect(one("n")?.quotes).toEqual([
      quote("q1", "Customer 3 said the export is slow.", ["exports", "customer 3"]),
    ]);
    expect(leaks()).toEqual([]);
    expect(raiseFirst()).toBe("The participant said the export is slow.");
  });

  /**
   * A tap on Save quote while the Participant field holds a new name: focus
   * leaves the field (which saves the rename) and the click lands in the
   * same task, with no act() between them to render what React has queued.
   */
  const tapSaveAfterRename = async () => {
    const save = editor().getByRole("button", { name: "Save quote" });
    const name = within(pane()).getByLabelText(/^Participant/);
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const wasAct = env.IS_REACT_ACT_ENVIRONMENT;
    env.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      name.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: save }));
      // The rename renders in a microtask, as after a real blur: saved before the click.
      for (let k = 0; k < 5; k++) await Promise.resolve();
      expect(one("n")?.participant).toBe("Customer 3");
      save.click();
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = wasAct;
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
  };

  it("saves the followed quote when one tap on Save quote also saves the rename", async () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    editQuote1();
    rename("Customer 3");
    await tapSaveAfterRename();
    expect(one("n")?.quotes).toEqual([
      quote("q1", "Customer 3 said the export is slow.", ["exports", "customer 3"]),
    ]);
    expect(leaks()).toEqual([]);
  });

  it("saves the typed quote with the new name when one tap on Save quote also saves the rename", async () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    editQuote1();
    typeIn(editText(), "Nora said the export is very slow.");
    rename("Customer 3");
    await tapSaveAfterRename();
    expect(one("n")?.quotes).toEqual([
      quote("q1", "Customer 3 said the export is very slow.", ["exports", "customer 3"]),
    ]);
    expect(leaks()).toEqual([]);
  });

  it("keeps what was typed in an open quote editor, with the rename carried into it", () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    editQuote1();
    typeIn(editText(), "Nora said the export is very slow.");
    typeIn(editTags(), "exports, nora orbit, Speed");
    fireEvent.keyDown(rename("Customer 3"), { key: "Enter" });
    expect(editText()).toHaveValue("Customer 3 said the export is very slow.");
    expect(editTags()).toHaveValue("exports, customer 3, speed");
    expect(editor().getByRole("status")).toHaveTextContent(
      "A participant was renamed while you edited: what you typed now has the new name in place of the old one."
    );
    expect(editor().getByRole("status").textContent).not.toMatch(/nora|orbit|customer/i);
    fireEvent.click(editor().getByRole("button", { name: "Save quote" }));
    expect(one("n")?.quotes).toEqual([
      quote("q1", "Customer 3 said the export is very slow.", ["exports", "customer 3", "speed"]),
    ]);
    expect(leaks()).toEqual([]);
  });

  it("leaves typed words as typed where the rename kept the quotes as typed", () => {
    seed([NORA]);
    renderPage();
    openInterview(/Nora Orbit/);
    editQuote1();
    typeIn(editText(), "Nora said the export is very slow.");
    typeIn(editTags(), "exports, nora orbit, speed");
    const name = rename("Customer 3");
    fireEvent.click(replaceBox()!);
    fireEvent.keyDown(name, { key: "Enter" });
    // The box kept her words as typed; the tags, still ticked, took the new name.
    expect(editText()).toHaveValue("Nora said the export is very slow.");
    expect(editTags()).toHaveValue("exports, customer 3, speed");
  });

  it("carries an agent's rename into an open quote editor", async () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    editQuote1();
    typeIn(editText(), "Nora said the export is very slow.");
    await agent("tool.user_interviews.update_interview", {
      interviewId: "n",
      participant: "Customer 3",
    });
    expect(editText()).toHaveValue("Customer 3 said the export is very slow.");
    // Not typed in, the tags follow the stored quote.
    expect(editTags()).toHaveValue("exports, customer 3");
    fireEvent.click(editor().getByRole("button", { name: "Save quote" }));
    expect(leaks()).toEqual([]);
  });

  it("carries a rename into the tags typed in another interview's open quote editor", async () => {
    // Sam's quote is tagged with her name: the generic update renames her
    // while his quote is open with tags typed.
    seed([NORA, SAM]);
    renderPage();
    openInterview(/^Sam/);
    editQuote1();
    typeIn(editTags(), "nora orbit, exports, later");
    const doc = (ws().userInterviewLogs ?? []).find((d) => d.id === UI_ID)!;
    await agent("workspace.user_interview_log.update", {
      id: UI_ID,
      patch: {
        interviews: doc.interviews.map((i) =>
          i.id === "n" ? { ...i, participant: "Customer 3" } : i
        ),
      },
    });
    expect(one("s")?.quotes[0].tags).toEqual(["customer 3", "exports"]);
    expect(editTags()).toHaveValue("customer 3, exports, later");
    fireEvent.click(editor().getByRole("button", { name: "Save quote" }));
    expect(one("s")?.quotes[0].tags).toEqual(["customer 3", "exports", "later"]);
    expect(leaks()).toEqual([]);
  });

  it("raises a quote whose Raise form was open before the rename with no old name", () => {
    seed([NORA]);
    renderPage();
    openInterview(/Nora Orbit/);
    fireEvent.click(
      within(pane()).getByRole("button", { name: "Raise as an opportunity: quote 1" })
    );
    fireEvent.keyDown(rename("Customer 3"), { key: "Enter" });
    fireEvent.click(within(pane()).getByRole("button", { name: "Add to the tree" }));
    expect(nodes().at(-1)?.text).toBe("The participant said the export is slow.");
  });

  it("says on the Raise form which name it reads as “the participant”, and no more", () => {
    seed([
      interview("n", "Nora Orbit", {
        quotes: [quote("q1", "Orbit here: Nora and Sam think exports are slow.")],
      }),
    ]);
    renderPage();
    openInterview(/Nora Orbit/);
    fireEvent.click(
      within(pane()).getByRole("button", { name: "Raise as an opportunity: quote 1" })
    );
    const form = within(pane()).getByRole("form", { name: "Raise quote 1 as an opportunity" });
    expect(within(form).getByText(/^The opportunity gets/)).toHaveTextContent(
      "The opportunity gets the quote’s words with emails and phone numbers taken out, and the name in the Participant field, in full or by first name, read as “the participant”. A surname alone or anyone else’s name stays as typed."
    );
    fireEvent.click(within(form).getByRole("button", { name: "Add to the tree" }));
    // As it says: her first name goes; her surname alone, and Sam, stay.
    expect(nodes().at(-1)?.text).toBe(
      "Orbit here: the participant and Sam think exports are slow."
    );
  });

  it("hands an agent's quote over as its description says, a surname alone left as typed", async () => {
    const { description } = registry.get("tool.user_interviews.send_quote_to_opportunity")!;
    expect(description).toContain(
      "(the whole label, its name and the name's first word, in any case; a surname alone or any other name stays as typed)"
    );
    seed([
      interview("n", "Nora Orbit, PM", {
        quotes: [quote("q1", "Orbit here: nora orbit, PM, and Nora think exports are slow.")],
      }),
    ]);
    expect(
      await agent("tool.user_interviews.send_quote_to_opportunity", {
        interviewId: "n",
        quoteId: "q1",
      })
    ).toMatchObject({
      sent: true,
      text: "Orbit here: the participant, and the participant think exports are slow.",
    });
  });

  /* A delete whose Undo comes after a rename. */

  it("puts back an interview deleted before a rename with the new name in its tags", () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/^Sam/);
    fireEvent.click(within(pane()).getByRole("button", { name: "Delete interview" }));
    openInterview(/Nora Orbit/);
    fireEvent.keyDown(rename("Customer 3"), { key: "Enter" });
    undoToast("Deleted the interview with Sam (1 quote)");
    // Back in its place, his tag reads her new name, as the rename would have left it.
    expect(stored().map((i) => i.id)).toEqual(["n", "s"]);
    expect(one("s")).toEqual({
      ...SAM,
      quotes: [{ ...SAM.quotes[0], tags: ["customer 3", "exports"] }],
    });
    expect(leaks()).toEqual([]);
  });

  it("puts back a quote deleted before a rename with the new name in it", () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    fireEvent.click(within(pane()).getByRole("button", { name: "Delete quote 1" }));
    fireEvent.keyDown(rename("Customer 3"), { key: "Enter" });
    undoToast("Deleted the quote");
    expect(one("n")?.quotes).toEqual([
      quote("q1", "Customer 3 said the export is slow.", ["exports", "customer 3"]),
    ]);
    expect(leaks()).toEqual([]);
    expect(raiseFirst()).toBe("The participant said the export is slow.");
  });

  // An ordinary word that is also her first name: the reason the box can be unticked.
  const MAY = interview("m", "May Chen", {
    quotes: [quote("q1", "We may ship in June."), quote("q2", "We may cut the price.")],
  });

  it("puts back a quote deleted before a rename as the rename's unticked box kept the others", () => {
    seed([MAY]);
    renderPage();
    openInterview(/May Chen/);
    fireEvent.click(within(pane()).getByRole("button", { name: "Delete quote 2" }));
    const name = rename("Customer 3");
    fireEvent.click(replaceBox("May Chen")!);
    fireEvent.keyDown(name, { key: "Enter" });
    expect(one("m")?.quotes.map((q) => q.text)).toEqual(["We may ship in June."]);
    undoToast("Deleted the quote");
    expect(one("m")).toEqual({ ...MAY, participant: "Customer 3" });
  });

  it("puts back a quote deleted before two renames as each rename's boxes said", () => {
    seed([MAY]);
    renderPage();
    openInterview(/May Chen/);
    fireEvent.click(within(pane()).getByRole("button", { name: "Delete quote 2" }));
    const name = rename("Customer 3");
    fireEvent.click(replaceBox("May Chen")!);
    fireEvent.keyDown(name, { key: "Enter" });
    // Nothing reads "Customer 3" to replace: this one asks nothing, and its boxes stay ticked.
    fireEvent.keyDown(rename("Customer 4"), { key: "Enter" });
    expect(one("m")?.participant).toBe("Customer 4");
    undoToast("Deleted the quote");
    expect(one("m")).toEqual({ ...MAY, participant: "Customer 4" });
  });

  it("puts back an interview deleted before a rename as the rename's unticked tags box kept the others", () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/^Sam/);
    fireEvent.click(within(pane()).getByRole("button", { name: "Delete interview" }));
    openInterview(/Nora Orbit/);
    const name = rename("Customer 3");
    fireEvent.click(tagsBox()!);
    fireEvent.keyDown(name, { key: "Enter" });
    expect(one("n")?.quotes[0].tags).toEqual(["exports", "nora orbit", "nora"]);
    undoToast("Deleted the interview with Sam (1 quote)");
    // His tag stays as typed, as hers did.
    expect(one("s")).toEqual(SAM);
  });

  it("puts back a quote deleted before an agent's rename with the new name in it", async () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    fireEvent.click(within(pane()).getByRole("button", { name: "Delete quote 1" }));
    await agent("tool.user_interviews.update_interview", {
      interviewId: "n",
      participant: "Customer 3",
    });
    undoToast("Deleted the quote");
    // The agent's choice isn't known here: both boxes count as ticked.
    expect(one("n")?.quotes).toEqual([
      quote("q1", "Customer 3 said the export is slow.", ["exports", "customer 3"]),
    ]);
    expect(leaks()).toEqual([]);
  });

  it("keeps the notes and quotes as typed when the box is unticked", () => {
    seed([NORA]);
    renderPage();
    openInterview(/Nora Orbit/);
    const name = rename("Customer 3");
    fireEvent.click(replaceBox()!);
    expect(replaceBox()).not.toBeChecked();
    fireEvent.blur(name);
    // The tags, still ticked, read the new name.
    expect(one("n")).toEqual({
      ...NORA,
      participant: "Customer 3",
      quotes: [{ ...NORA.quotes[0], tags: ["exports", "customer 3"] }],
    });
  });

  it("asks only when the old name appears, and not for a change of case", () => {
    seed([interview("p", "Priya", { quotes: [quote("q", "Exports are slow.")] }), NORA]);
    renderPage();
    openInterview(/Priya/);
    const priya = rename("Customer 4");
    expect(within(pane()).queryByRole("checkbox", { name: /^Also/ })).toBeNull();
    // A rename with nothing else to replace saves with no Undo toast.
    fireEvent.keyDown(priya, { key: "Enter" });
    expect(one("p")?.participant).toBe("Customer 4");
    expect(toastSpy).not.toHaveBeenCalled();
    openInterview(/Nora Orbit/);
    rename("nora orbit");
    expect(replaceBox()).toBeNull();
    expect(tagsBox()).toBeNull();
    // Escape puts the name back, and the questions go with it, ticked again.
    const name = rename("Customer 3");
    fireEvent.click(replaceBox()!);
    fireEvent.click(tagsBox()!);
    expect(replaceBox()).not.toBeChecked();
    expect(tagsBox()).not.toBeChecked();
    fireEvent.keyDown(name, { key: "Escape" });
    expect(replaceBox()).toBeNull();
    rename("Customer 3");
    expect(replaceBox()).toBeChecked();
    expect(tagsBox()).toBeChecked();
    fireEvent.keyDown(name, { key: "Escape" });
    expect(one("n")).toEqual(NORA);
  });
});

/* ── The interview list beside an open theme ────────────────────────── */

describe("the interview list beside an open theme", () => {
  const REAL = /Sam|engineering manager|Priya|product owner|Lee|Scrum Master/;

  it("names people by the pseudonyms the quotes use while Anonymise is on", () => {
    seed(buildExample(TODAY));
    renderPage();
    // Control: unfiltered, the list is where interviews are found by name.
    expect(rows().map((b) => b.textContent)).toEqual([
      expect.stringMatching(/^Sam, engineering manager/),
      expect.stringMatching(/^Priya, product owner/),
      expect.stringMatching(/^Lee, Scrum Master/),
    ]);
    fireEvent.click(screen.getByRole("button", { name: /^reporting/ }));
    const tagged = screen.getByRole("region", { name: "Quotes tagged reporting" });
    const said = within(tagged)
      .getAllByText(/^Participant \d · /)
      .map((el) => el.textContent ?? "");
    expect(said).toHaveLength(3);
    // Each row reads, and is named, as the quotes name its person: no
    // row maps a pseudonym to a name by its day.
    for (const row of rows()) {
      expect(row.textContent).not.toMatch(REAL);
      expect(row).not.toHaveAccessibleName(REAL);
    }
    expect(rows().map((b) => b.textContent)).toEqual(
      said.map((s) => {
        const [who, day] = s.split(" · ");
        return expect.stringMatching(new RegExp(`^${who}${day} · \\d quotes?$`));
      })
    );
  });

  it("closes an interview already open as a theme opens, so no name sits beside a pseudonym", () => {
    seed(buildExample(TODAY));
    renderPage();
    const theme = (name: RegExp) =>
      within(screen.getByRole("list", { name: "Themes, most participants first" })).getByRole(
        "button",
        { name }
      );
    const anonymise = () => fireEvent.click(screen.getByRole("checkbox", { name: "Anonymise" }));
    const opened = () => screen.queryByRole("region", { name: /^Interview with/ });
    openInterview(/^Sam, engineering manager/);
    fireEvent.click(theme(/^pricing/));
    expect(opened()).toBeNull();
    // Opened again from the list, it says who it was with.
    fireEvent.click(rows()[0]);
    expect(pane()).toHaveAccessibleName("Interview with Sam, engineering manager");
    // Anonymise turned on with the theme open closes it too.
    anonymise();
    expect(opened()).not.toBeNull();
    anonymise();
    expect(opened()).toBeNull();
    // Control: with Anonymise off, a theme leaves the open interview open.
    anonymise();
    fireEvent.click(rows()[0]);
    fireEvent.click(theme(/^reporting/));
    expect(pane()).toHaveAccessibleName("Interview with Sam, engineering manager");
  });

  it("opens the interview from a pseudonym, and shows names again with Anonymise off", () => {
    seed(buildExample(TODAY));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^pricing/ }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0].textContent).toMatch(/^Participant 3/);
    fireEvent.click(rows()[0]);
    expect(pane()).toHaveAccessibleName("Interview with Sam, engineering manager");
    fireEvent.click(screen.getByRole("checkbox", { name: "Anonymise" }));
    expect(rows()[0].textContent).toMatch(/^Sam, engineering manager/);
  });
});
