import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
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
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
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

/** The Markdown theme table's rows: [theme, "n of m", quotes]. */
const themeRows = (md: string) =>
  md
    .split("\n")
    .filter((l) => /^\| .+ \| \d+ of \d+ \| \d+ \|$/.test(l))
    .map((l) => l.slice(2, -2).split(" | "));

beforeEach(() => {
  toastSpy.mockReset();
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
  const replaceBox = () =>
    within(pane()).queryByRole("checkbox", { name: /^Also replace “Nora Orbit”/ });

  it("offers, ticked, to replace the old name in the notes, quotes and tags, and does", () => {
    seed([NORA]);
    renderPage();
    openInterview(/Nora Orbit/);
    const name = rename("Customer 3");
    expect(replaceBox()).toHaveAccessibleName(
      "Also replace “Nora Orbit” in this interview’s notes and quotes, and in tags (4)"
    );
    expect(replaceBox()).toBeChecked();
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

  it("replaces the old name in another interview's tags too, and themes then read the new one", () => {
    seed([NORA, SAM]);
    renderPage();
    openInterview(/Nora Orbit/);
    const name = rename("Customer 3");
    // Two in the notes and quotes, two in her tags, one in Sam's.
    expect(replaceBox()).toHaveAccessibleName(/\(5\)$/);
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

  it("asks when the old name is only in a tag", () => {
    seed([interview("p", "Priya", { quotes: [quote("q", "Exports are slow.", ["priya"])] })]);
    renderPage();
    openInterview(/Priya/);
    const name = rename("Customer 4");
    expect(
      within(pane()).getByRole("checkbox", { name: /^Also replace “Priya” .* \(1\)$/ })
    ).toBeChecked();
    fireEvent.keyDown(name, { key: "Enter" });
    expect(one("p")?.quotes[0].tags).toEqual(["customer 4"]);
  });

  it("raises a quote to the Opportunity Tree with no old name afterwards", () => {
    seed([NORA]);
    renderPage();
    openInterview(/Nora Orbit/);
    fireEvent.blur(rename("Customer 3"));
    fireEvent.click(
      within(pane()).getByRole("button", { name: "Raise as an opportunity: quote 1" })
    );
    fireEvent.click(within(pane()).getByRole("button", { name: "Add to the tree" }));
    expect(nodes().map((n) => n.text)).toEqual(["The participant said the export is slow."]);
  });

  it("keeps the notes and quotes as typed when the box is unticked", () => {
    seed([NORA]);
    renderPage();
    openInterview(/Nora Orbit/);
    const name = rename("Customer 3");
    fireEvent.click(replaceBox()!);
    expect(replaceBox()).not.toBeChecked();
    fireEvent.blur(name);
    expect(one("n")).toEqual({ ...NORA, participant: "Customer 3" });
  });

  it("asks only when the old name appears, and not for a change of case", () => {
    seed([interview("p", "Priya", { quotes: [quote("q", "Exports are slow.")] }), NORA]);
    renderPage();
    openInterview(/Priya/);
    rename("Customer 4");
    expect(within(pane()).queryByRole("checkbox", { name: /^Also replace/ })).toBeNull();
    openInterview(/Nora Orbit/);
    rename("nora orbit");
    expect(replaceBox()).toBeNull();
    // Escape puts the name back, and the question goes with it, ticked again.
    const name = rename("Customer 3");
    fireEvent.click(replaceBox()!);
    expect(replaceBox()).not.toBeChecked();
    fireEvent.keyDown(name, { key: "Escape" });
    expect(replaceBox()).toBeNull();
    rename("Customer 3");
    expect(replaceBox()).toBeChecked();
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
