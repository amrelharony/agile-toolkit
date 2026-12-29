import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { BacklogItem, PrioritizationItem } from "@/lib/stores/workspace-types";

/**
 * MoSCoW on the method-tool shell (Phase 7): no default bucket (required to
 * save; legacy rows under "Not sorted yet"), the Must budget bar (Won't
 * left out, from three sized items, a linked item's job size first), Move
 * and rename written through to the backlog item, Undo, the example, the
 * Markdown and the page and the agent reading the same budget.
 */

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => ({ markdown: "" as string | undefined }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { markdown?: string }) => {
    exported.markdown = p.markdown;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { MoscowClient } from "@/app/(tools)/moscow/moscow-client";
import { buildExample } from "@/app/(tools)/moscow/example";
import { toMarkdown } from "@/app/(tools)/moscow/markdown";
import { excessText, moscowVerdict } from "@/app/(tools)/moscow/verdict";
import { budgetOf } from "@/app/(tools)/moscow/budget";
import { rankMethodRows } from "@/lib/prioritization/rank";
import { mustBudget } from "@/lib/prioritization/methods/moscow";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/moscow";

const TITLE = /Scope item/;
const state = () => useWorkspaceStore.getState();
const rows = () => (state().prioritizations ?? []).filter((r) => r.framework === "moscow");
const stored = (id: string) => rows().find((r) => r.id === id);
const storedItem = (id: string) => (state().backlogItems ?? []).find((b) => b.id === id);
const group = (label: string) => screen.getByRole("region", { name: label });

const row = (
  id: string,
  title: string,
  fields: Record<string, number | string>,
  extra: Partial<PrioritizationItem> = {}
): PrioritizationItem => ({
  id,
  framework: "moscow",
  title,
  fields,
  status: "scored",
  updatedAt: "2026-10-20T09:00:00.000Z",
  ...extra,
});

async function moveTo(title: string, bucket: RegExp, verb = "Move") {
  fireEvent.pointerDown(screen.getByRole("button", { name: `${verb} ${title}` }), {
    button: 0,
    ctrlKey: false,
    pointerType: "mouse",
  });
  fireEvent.click(await screen.findByRole("menuitem", { name: bucket }));
}

beforeEach(() => {
  toastSpy.mockReset();
  exported.markdown = "";
  useWorkspaceStore.setState({ backlogItems: [], prioritizations: [] });
});

describe("MoSCoW bucket", () => {
  it("starts with no bucket picked and won't save without one", () => {
    render(<MoscowClient />);
    const buckets = within(screen.getByRole("radiogroup", { name: "Bucket" })).getAllByRole(
      "radio"
    );
    // By name: a tile also shows what its bucket means.
    const names = ["Must have", "Should have", "Could have", "Won't have (this time)"];
    expect(buckets).toHaveLength(names.length);
    buckets.forEach((b, i) => expect(b).toHaveAccessibleName(names[i]));
    expect(buckets.every((b) => b.getAttribute("aria-checked") === "false")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      "Enter a title.",
      "Pick a bucket.",
    ]);
    fireEvent.change(screen.getByLabelText(TITLE), { target: { value: "Guest checkout" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(rows()).toEqual([]);

    fireEvent.click(screen.getByRole("radio", { name: "Should have" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    // The registry's priority is stored, as the agent's rows have it.
    expect(rows()[0]).toMatchObject({
      title: "Guest checkout",
      fields: { bucket: "should" },
      score: 3,
      status: "scored",
    });
    expect(within(group("Should have")).getByText("Guest checkout")).toBeInTheDocument();
  });

  it("lists a legacy row with no or an unknown bucket under Not sorted yet, never Must", async () => {
    useWorkspaceStore.setState({
      prioritizations: [
        row("x", "Mystery", { bucket: "critical" }, { score: undefined }),
        row("y", "Blank", {}, { score: undefined }),
      ],
    });
    render(<MoscowClient />);
    expect(within(group("Must have")).queryByText("Mystery")).toBeNull();
    expect(within(group("Not sorted yet")).getByText("Mystery")).toBeInTheDocument();
    expect(within(group("Not sorted yet")).getByText("Blank")).toBeInTheDocument();
    expect(screen.getByText("2 items: 2 not sorted yet.")).toBeInTheDocument();

    await moveTo("Mystery", /^Could have/, "Sort");
    expect(stored("x")).toMatchObject({ fields: { bucket: "could" }, score: 2 });
    expect(within(group("Could have")).getByText("Mystery")).toBeInTheDocument();
    // The moved row's menu button keeps the focus in its new place.
    expect(screen.getByRole("button", { name: "Move Mystery" })).toHaveFocus();
  });
});

describe("MoSCoW Must budget", () => {
  const sized = (id: string, bucket: string, effort?: number) =>
    row(id, `Item ${id}`, effort === undefined ? { bucket } : { bucket, effort });

  it("leaves Won't out, counts unsized items and waits for three sized ones", () => {
    const b = (list: PrioritizationItem[]) => budgetOf(rankMethodRows("moscow", list), []);
    expect(b([sized("a", "must", 3), sized("b", "should", 2)])).toMatchObject({
      share: null,
      sized: 2,
    });
    expect(
      b([
        sized("a", "must", 6),
        sized("b", "should", 2),
        sized("c", "could", 2),
        sized("d", "wont", 50),
        sized("e", "should"),
      ])
    ).toMatchObject({ share: 0.6, over: false, sized: 3, unsized: 1, plannedEffort: 10 });
    expect(
      b([sized("a", "must", 7), sized("b", "should", 2), sized("c", "could", 1)])
    ).toMatchObject({ share: 0.7, over: true, excess: 1 });
    // Zero effort everywhere: no share to show, not 0%.
    expect(
      mustBudget([
        { bucket: "must", effort: 0 },
        { bucket: "should", effort: 0 },
        { bucket: "could", effort: 0 },
      ]).share
    ).toBeNull();
  });

  it("shows Not enough data below three sized items, then the bar and its limit", () => {
    useWorkspaceStore.setState({
      prioritizations: [sized("a", "must", 3), sized("b", "should", 2)],
    });
    render(<MoscowClient />);
    expect(
      screen.getByText(
        "Size 1 more planned item with an effort to see how much of the plan the Musts take."
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("meter")).toBeNull();

    act(() => state().upsertPrioritization(sized("c", "could", 5)));
    const meter = screen.getByRole("meter", { name: "Musts' share of the planned effort" });
    expect(meter).toHaveAttribute("aria-valuenow", "30");
    expect(
      screen.getByText(
        "3 items: 1 Must, 1 Should and 1 Could. The Must takes 30% of the planned effort, inside the limit of about 60%."
      )
    ).toBeInTheDocument();
  });

  describe("on one scale", () => {
    const backlog = (id: string, moscow: BacklogItem["moscow"], jobSize?: number): BacklogItem => ({
      id: `b-${id}`,
      name: `Item ${id}`,
      moscow,
      jobSize,
      updatedAt: "2026-10-20T09:00:00.000Z",
    });
    const linked = (id: string, bucket: string, effort?: number) => ({
      ...sized(id, bucket, effort),
      backlogItemId: `b-${id}`,
    });

    it("keeps the typed points when an item is linked, and shows its job size beside them", () => {
      // PR-11: linking the 40-point Must to an item of job size 20 read
      // "50% of the planned effort, inside the limit", as "20 of 40 points".
      useWorkspaceStore.setState({
        backlogItems: [backlog("a", "must", 20)],
        // The bucket still comes from the item.
        prioritizations: [
          linked("a", "should", 40),
          sized("b", "should", 10),
          sized("c", "could", 10),
        ],
      });
      render(<MoscowClient />);
      expect(
        within(group("Must have")).getByText("40 points · backlog job size 20")
      ).toBeInTheDocument();
      expect(screen.getByRole("meter")).toHaveAttribute("aria-valuenow", "67");
      expect(
        screen.getByText(
          "3 items: 1 Must, 1 Should and 1 Could. The Must takes 67% of the planned effort, over the limit of about 60%. Move about 4 points of Musts down to Should or Could."
        )
      ).toBeInTheDocument();
      expect(
        screen.getByText("Musts: 67% of the planned effort (40 of 60 points; limit about 60%).")
      ).toBeInTheDocument();
      expect(screen.queryByText(/Counted by/)).toBeNull();
      // Every planned item has an effort, so none is named.
      expect(screen.queryByText(/planned items? ha(s|ve) no effort/)).toBeNull();
    });

    it("counts job sizes when the whole plan has them, and says what they are", () => {
      useWorkspaceStore.setState({
        backlogItems: [
          backlog("a", "must", 13),
          backlog("b", "should", 3),
          backlog("c", "could", 2),
        ],
        prioritizations: [linked("a", "must"), linked("b", "should"), linked("c", "could", 5)],
      });
      render(<MoscowClient />);
      expect(
        screen.getByText(
          "Musts: 72% of the planned effort (13 of 18 in relative job size; limit about 60%)."
        )
      ).toBeInTheDocument();
      expect(
        screen.getByText("Move Musts worth about 3 in job size down to Should or Could.")
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Counted by the backlog's job sizes. They're relative and stop at 20, so one very big item can count for too little."
        )
      ).toBeInTheDocument();
    });

    it("says when the typed points put a job-size plan on the other side of the limit", () => {
      const items = [
        backlog("a", "must", 20),
        backlog("b", "should", 8),
        backlog("c", "could", 8),
        backlog("d", "could", 8),
      ];
      const list = [
        linked("a", "must", 60),
        linked("b", "should", 10),
        linked("c", "could", 10),
        linked("d", "could", 8),
      ];
      useWorkspaceStore.setState({ backlogItems: items, prioritizations: list });
      render(<MoscowClient />);
      expect(
        screen.getByText(
          "4 items: 1 Must, 1 Should and 2 Could. The Must takes 45% of the planned effort, inside the limit of about 60%. By the efforts typed here it's 68%, over the limit."
        )
      ).toBeInTheDocument();
      expect(screen.getByText(/^Counted by the backlog's job sizes\./)).toHaveTextContent(
        "By the efforts typed here, the Musts take 68%."
      );
      expect(
        screen.getByText(
          "Inside the limit by job size, but over it by the efforts typed here: check the biggest Must."
        )
      ).toBeInTheDocument();
      expect(screen.queryByText(/leave room to absorb surprises/)).toBeNull();
      // The same on the other side, and nothing to add when both agree.
      const smaller = items.map((it) => ({ ...it, jobSize: it.moscow === "must" ? 20 : 3 }));
      const verdict = (must: number) =>
        moscowVerdict(
          rankMethodRows("moscow", [linked("a", "must", must), ...list.slice(1)], smaller),
          smaller
        );
      expect(verdict(10)).toContain(
        "Move Musts worth about 3 in job size down to Should or Could. By the efforts typed here it's 26%, inside the limit."
      );
      expect(verdict(60)).not.toContain("By the efforts typed here");
    });

    it("keeps saying so while an item has no size at all", () => {
      const plan = (must: number, rest: number, points: [number, number, number, number]) => {
        const items = [
          backlog("a", "must", must),
          backlog("b", "should", rest),
          backlog("c", "could", rest),
          backlog("d", "could", rest),
        ];
        const list = [
          linked("a", "must", points[0]),
          linked("b", "should", points[1]),
          linked("c", "could", points[2]),
          linked("d", "could", points[3]),
        ];
        return { items, list };
      };
      const verdict = (p: ReturnType<typeof plan>, extra: PrioritizationItem) =>
        moscowVerdict(rankMethodRows("moscow", [...p.list, extra], p.items), p.items);

      // Inside by job size, over by the points: 5 points on the blank Could made it "over" at once.
      const big = plan(20, 8, [60, 10, 10, 8]);
      useWorkspaceStore.setState({
        backlogItems: big.items,
        prioritizations: [...big.list, sized("e", "could")],
      });
      render(<MoscowClient />);
      expect(
        screen.getByText(
          "5 items: 1 Must, 1 Should and 3 Could. The Must takes 45% of the planned effort, inside the limit of about 60%. By the efforts typed here it's 68% so far, over the limit."
        )
      ).toBeInTheDocument();
      expect(screen.getByRole("meter")).toHaveClass("bg-warning");
      expect(screen.queryByText(/leave room to absorb surprises/)).toBeNull();
      expect(screen.getByText(/^Counted by the backlog's job sizes\./)).toHaveTextContent(
        "By the efforts typed here, the Musts take 68% so far."
      );
      expect(verdict(big, sized("e", "could", 5))).toContain("over the limit of about 60%");

      // A Must without a size: what's typed already says over, so say it.
      expect(verdict(big, sized("e", "must"))).toContain(
        "so the share can only rise: size it before trusting the budget. By the efforts typed here it's 68% so far, over the limit."
      );
      // The other way round: over by job size, far inside by the points.
      expect(verdict(plan(20, 3, [5, 20, 20, 20]), sized("e", "must"))).toContain(
        "Move Musts worth about 3 in job size down to Should or Could. By the efforts typed here it's 8% so far, inside the limit."
      );
    });

    it("asks for one job size, not twenty efforts, when a single item counts in points", () => {
      const buckets = ["must", "should", "could"] as const;
      const twenty = Array.from({ length: 20 }, (_, i) => ({
        id: `n${i}`,
        bucket: buckets[i % 3],
      }));
      const cookie = row("cookie", "Cookie banner", { bucket: "could", effort: 2 });
      useWorkspaceStore.setState({
        backlogItems: twenty.map((t) => backlog(t.id, t.bucket, 3)),
        prioritizations: [...twenty.map((t) => linked(t.id, t.bucket)), cookie],
      });
      render(<MoscowClient />);
      expect(
        screen.getByText(
          /1 item counts in points, not by backlog job size, so the share could still rise or fall: give it a job size in the Backlog Prioritizer before trusting the budget\.$/,
          { selector: "p:not(.text-xs)" }
        )
      ).toBeInTheDocument();
      const where = screen.getByText(/^Counted in points:/);
      expect(where).toHaveTextContent(
        "Counted in points: “Cookie banner”. Give it a job size in the Backlog Prioritizer. Use Add to backlog on a row that isn't there yet."
      );
      expect(within(where).getByRole("link", { name: "Backlog Prioritizer" })).toHaveAttribute(
        "href",
        "/prioritizer"
      );
      expect(screen.queryByText(/Counted by backlog job size/)).toBeNull();
    });

    it("asks for points where the plan mixes both, and doesn't settle the share", () => {
      useWorkspaceStore.setState({
        backlogItems: [backlog("a", "must", 13)],
        prioritizations: [linked("a", "must"), sized("b", "should", 3), sized("c", "could", 2)],
      });
      render(<MoscowClient />);
      expect(
        screen.getByText(
          "3 items: 1 Must, 1 Should and 1 Could. The Must takes 72% of the planned effort so far, over the limit of about 60%, but 1 item counts by backlog job size, not in points, so the share could still rise or fall: give it an effort before moving any Musts down."
        )
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Musts: 72% of the planned effort so far (13 of 18 on two scales; limit about 60%)."
        )
      ).toBeInTheDocument();
      expect(
        screen.getByText(
          "Counted by backlog job size: “Item a”. Use Edit on the row to give it an effort."
        )
      ).toBeInTheDocument();

      // One more without any size is asked for the same way.
      act(() => state().upsertPrioritization(sized("d", "could")));
      expect(screen.getByRole("meter")).toHaveAttribute(
        "aria-valuetext",
        "72% so far, limit about 60%"
      );
      expect(
        screen.getByText(
          /^72% so far: 1 item counts by backlog job size, not in points, and 1 Should/
        )
      ).toHaveTextContent(
        "72% so far: 1 item counts by backlog job size, not in points, and 1 Should or Could item has no effort yet, so the share could still rise or fall: give them an effort before moving any Musts down."
      );
      expect(
        screen.getByText(
          "1 planned item has no effort: “Item d”. Use Edit on the row to give it an effort."
        )
      ).toBeInTheDocument();
    });
  });

  it("rounds the points to move up, so following the advice ends at the limit or under", () => {
    const text = (excess: number) => excessText({ ...mustBudget([]), excess });
    expect(text(2.3999999999999986)).toBe("Move about 3 points of Musts down to Should or Could.");
    // Float noise on a whole excess doesn't add a point; a sliver still asks for one.
    expect(text(1.0000000000000009)).toBe("Move about 1 point of Musts down to Should or Could.");
    expect(text(0.2)).toBe("Move about 1 point of Musts down to Should or Could.");
    // Moving 3 of the example's 18 Must points: 15 of 26 = 58%, under 60%.
    expect(15 / 26).toBeLessThanOrEqual(0.6);
  });

  it("holds the share back while no Must has an effort, never 0% inside the limit", () => {
    const list = [
      sized("m1", "must"),
      sized("m2", "must"),
      sized("s", "should", 3),
      sized("c1", "could", 2),
      sized("c2", "could", 1),
    ];
    useWorkspaceStore.setState({ prioritizations: list });
    render(<MoscowClient />);
    expect(
      screen.getByText(
        "5 items: 2 Must, 1 Should and 2 Could. The 2 Musts have no effort yet, so the Must budget can't be judged: size them."
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("meter")).toBeNull();
    expect(screen.queryByText(/Inside the limit/)).toBeNull();
    expect(
      screen.getByText(
        "The 2 Musts have no effort yet, so the budget can't be judged: size them first."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "2 planned items have no effort: “Item m1” and “Item m2”. Use Edit on each row to give them an effort."
      )
    ).toBeInTheDocument();
    expect(toMarkdown(rankMethodRows("moscow", list), [])).not.toContain("Musts: 0%");
  });

  it("reads a partly sized Must list as a floor, never inside the limit", () => {
    const list = [
      sized("m1", "must", 1),
      sized("m2", "must"),
      sized("s", "should", 3),
      sized("c", "could", 2),
    ];
    useWorkspaceStore.setState({ prioritizations: list });
    render(<MoscowClient />);
    expect(
      screen.getByText(
        "4 items: 2 Must, 1 Should and 1 Could. The sized Must takes 17% of the planned effort, but 1 more Must has no effort yet, so the share can only rise: size it before trusting the budget."
      )
    ).toBeInTheDocument();
    const meter = screen.getByRole("meter");
    expect(meter).toHaveAttribute("aria-valuetext", "at least 17%, limit about 60%");
    expect(meter.className).toContain("bg-warning");
    expect(
      screen.getByText(
        "Musts: at least 17% of the planned effort (1 of 6 points; limit about 60%; 1 more Must not sized)."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText("At least 17%: 1 more Must has no effort yet, so the share can only rise.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/Inside the limit/)).toBeNull();
  });

  it("over the limit with an unsized Must still says what to move", () => {
    const list = [
      sized("m1", "must", 8),
      sized("m2", "must"),
      sized("s", "should", 2),
      sized("c", "could", 1),
    ];
    expect(moscowVerdict(rankMethodRows("moscow", list), [])).toBe(
      "4 items: 2 Must, 1 Should and 1 Could. The sized Must takes 73% of the planned effort, over the limit of about 60%, and 1 more Must has no effort yet. Move about 2 points of Musts down to Should or Could."
    );
  });

  it("calls the share a ceiling while only a Should or Could is unsized: no move to make yet", () => {
    // 7 of 11 = 64%; sizing Unknown at 2 makes it 7 of 13 = 54%, with no Must moved.
    const list = [
      sized("core", "must", 7),
      sized("decor", "should", 3),
      sized("unknown", "could"),
      sized("extra", "could", 1),
    ];
    expect(budgetOf(rankMethodRows("moscow", list), [])).toMatchObject({
      over: true,
      bound: "upper",
    });
    useWorkspaceStore.setState({ prioritizations: list });
    render(<MoscowClient />);
    expect(
      screen.getByText(
        "4 items: 1 Must, 1 Should and 2 Could. The Must takes 64% of the planned effort so far, over the limit of about 60%, but 1 Should or Could item has no effort yet, so the share can only fall: size it before moving any Musts down."
      )
    ).toBeInTheDocument();
    const meter = screen.getByRole("meter");
    expect(meter).toHaveAttribute("aria-valuetext", "at most 64%, limit about 60%");
    expect(meter.className).toContain("bg-warning");
    expect(
      screen.getByText(
        "Musts: at most 64% of the planned effort (7 of 11 points; limit about 60%; 1 Should or Could item not sized)."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "At most 64%: 1 Should or Could item has no effort yet, so the share can only fall: size it before moving any Musts down."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/Move about/)).toBeNull();
  });

  it("claims no floor while a Must and a Should or Could are both unsized", () => {
    // 6 of 12 = 50%; sizing Needed at 1 and Optional at 20 makes it 7 of 33 = 21%.
    const list = [
      sized("core", "must", 6),
      sized("decor", "should", 4),
      sized("extra", "could", 2),
      sized("needed", "must"),
      sized("optional", "could"),
    ];
    expect(budgetOf(rankMethodRows("moscow", list), [])).toMatchObject({
      unsized: 2,
      unsizedMusts: 1,
      bound: "provisional",
    });
    useWorkspaceStore.setState({ prioritizations: list });
    render(<MoscowClient />);
    expect(
      screen.getByText(
        "5 items: 2 Must, 1 Should and 2 Could. The sized Must takes 50% of the planned effort so far, but 1 more Must and 1 Should or Could item have no effort yet, so the share could still rise or fall: size them before trusting the budget."
      )
    ).toBeInTheDocument();
    const meter = screen.getByRole("meter");
    expect(meter).toHaveAttribute("aria-valuetext", "50% so far, limit about 60%");
    expect(meter.className).toContain("bg-warning");
    expect(
      screen.getByText(
        "Musts: 50% of the planned effort so far (6 of 12 points; limit about 60%; 1 more Must and 1 Should or Could item not sized)."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/at least|can only rise|Inside the limit/i)).toBeNull();
    // Over the limit with both unsized: no move to make either.
    const over = [
      sized("m1", "must", 8),
      sized("m2", "must"),
      sized("s", "should", 2),
      sized("c", "could"),
      sized("c2", "could", 1),
    ];
    expect(moscowVerdict(rankMethodRows("moscow", over), [])).toBe(
      "5 items: 2 Must, 1 Should and 2 Could. The sized Must takes 73% of the planned effort so far, over the limit of about 60%, but 1 more Must and 1 Should or Could item have no effort yet, so the share could still rise or fall: size them before moving any Musts down."
    );
  });

  it("gives a share that can't move as it is: 0% with no Musts, 100% with only Musts", () => {
    // No Must effort and only a Should unsized: sizing it leaves the share at 0%.
    const none = [
      sized("s", "should", 3),
      sized("c1", "could", 2),
      sized("c2", "could", 2),
      sized("s2", "should"),
    ];
    expect(budgetOf(rankMethodRows("moscow", none), [])).toMatchObject({
      share: 0,
      unsized: 1,
      bound: "final",
    });
    useWorkspaceStore.setState({ prioritizations: none });
    const { unmount } = render(<MoscowClient />);
    expect(
      screen.getByText("4 items: 2 Should and 2 Could. No Musts yet: the whole plan can bend.")
    ).toBeInTheDocument();
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuetext", "0%, limit about 60%");
    expect(
      screen.getByText(
        "Musts: 0% of the planned effort (0 of 7 points; limit about 60%; 1 Should or Could item not sized)."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/at most/i)).toBeNull();
    unmount();
    // Only Musts, one unsized: sizing it leaves the share at 100%.
    const all = [
      sized("m1", "must", 3),
      sized("m2", "must", 2),
      sized("m3", "must", 2),
      sized("m4", "must"),
    ];
    expect(budgetOf(rankMethodRows("moscow", all), [])).toMatchObject({
      share: 1,
      unsizedMusts: 1,
      bound: "final",
    });
    expect(toMarkdown(rankMethodRows("moscow", all), [])).toContain(
      "Musts: 100% of the planned effort (7 of 7 points; limit about 60%; 1 more Must not sized)."
    );
  });

  it("asks for one kind of size: points, or job sizes when every item can have one", () => {
    const item: BacklogItem = {
      id: "b1",
      name: "Card payments",
      moscow: "must",
      updatedAt: "2026-10-20T09:00:00.000Z",
    };
    useWorkspaceStore.setState({
      backlogItems: [item],
      prioritizations: [
        row("l", "Card payments", { bucket: "must" }, { backlogItemId: "b1" }),
        sized("u", "should"),
        sized("w", "wont"),
      ],
    });
    render(<MoscowClient />);
    const note = screen.getByText(/2 planned items have no effort/);
    // Won't is out of the plan, so it isn't asked for an effort.
    expect(note).toHaveTextContent(
      "2 planned items have no effort: “Card payments” and “Item u”. Use Edit on each row to give them an effort."
    );

    // With only backlog items to size, their job sizes will do.
    act(() => state().removePrioritization("u"));
    const linkedOnly = screen.getByText(/1 planned item has no effort/);
    expect(linkedOnly).toHaveTextContent(
      "1 planned item has no effort: “Card payments”. Give it a job size in the Backlog Prioritizer."
    );
    expect(within(linkedOnly).getByRole("link", { name: "Backlog Prioritizer" })).toHaveAttribute(
      "href",
      "/prioritizer"
    );

    // A plan already in job sizes asks for another, on the backlog.
    act(() => {
      state().upsertBacklogItem({ ...item, jobSize: 5 });
      state().upsertPrioritization(sized("v", "could"));
    });
    expect(screen.getByText(/1 planned item has no effort/)).toHaveTextContent(
      "1 planned item has no effort: “Item v”. Give it a job size in the Backlog Prioritizer. Use Add to backlog on a row that isn't there yet."
    );
  });
});

describe("MoSCoW live binding", () => {
  const item: BacklogItem = {
    id: "b1",
    name: "Saved addresses",
    moscow: "should",
    updatedAt: "2026-10-20T09:00:00.000Z",
  };
  const linked = row("l", "Saved addresses", { bucket: "must" }, { backlogItemId: "b1" });

  it("moves a linked row through its item, with Undo, and a hub change moves it back", async () => {
    useWorkspaceStore.setState({ backlogItems: [item], prioritizations: [linked] });
    render(<MoscowClient />);
    // The item owns the bucket: the row's stale "must" isn't shown.
    expect(within(group("Should have")).getByText("Saved addresses")).toBeInTheDocument();

    await moveTo("Saved addresses", /^Could have/);
    expect(storedItem("b1")?.moscow).toBe("could");
    expect(within(group("Could have")).getByText("Saved addresses")).toBeInTheDocument();
    const [label, opts] = toastSpy.mock.calls[0];
    expect(label).toBe("Updated “Saved addresses” in the backlog");
    act(() => opts.action.onClick());
    expect(storedItem("b1")?.moscow).toBe("should");

    act(() => state().upsertBacklogItem({ ...storedItem("b1")!, moscow: "wont" }));
    expect(
      within(group("Won't have (this time)")).getByText("Saved addresses")
    ).toBeInTheDocument();
  });

  it("renames the item with the row", () => {
    useWorkspaceStore.setState({ backlogItems: [item], prioritizations: [linked] });
    render(<MoscowClient />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Saved addresses" }));
    const editor = screen.getByRole("button", { name: "Save" }).closest("form")!;
    fireEvent.change(within(editor).getByLabelText(TITLE), {
      target: { value: "Saved delivery addresses" },
    });
    fireEvent.click(within(editor).getByRole("button", { name: "Save" }));
    expect(stored("l")?.title).toBe("Saved delivery addresses");
    expect(storedItem("b1")?.name).toBe("Saved delivery addresses");
  });

  it("deletes with Undo", () => {
    useWorkspaceStore.setState({ prioritizations: [row("a", "Gift wrap", { bucket: "could" })] });
    render(<MoscowClient />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Gift wrap" }));
    expect(rows()).toEqual([]);
    const [label, opts] = toastSpy.mock.calls[0];
    expect(label).toBe("Deleted “Gift wrap”");
    act(() => opts.action.onClick());
    expect(rows().map((r) => r.id)).toEqual(["a"]);
  });
});

describe("MoSCoW rows and the row editor", () => {
  const editorOf = () =>
    screen.getByRole("button", { name: "Save" }).closest("form") as HTMLElement;
  const EFFORT = /^Effort \(points, optional\)/;

  it("shows no rank or score on a row, and no Re-sort after a move", async () => {
    useWorkspaceStore.setState({
      prioritizations: [
        row("a", "Alpha", { bucket: "should" }, { score: 3 }),
        row("b", "Beta", { bucket: "must" }, { score: 4 }),
      ],
    });
    render(<MoscowClient />);
    expect(screen.queryByLabelText(/^Rank \d/)).toBeNull();
    expect(screen.queryByLabelText("Not ranked")).toBeNull();
    for (const g of ["Must have", "Should have"]) {
      expect(within(group(g)).queryByText(/^[1-4](\.00)?$/)).toBeNull();
    }
    await moveTo("Alpha", /^Must have/);
    expect(within(group("Must have")).getByText("Alpha")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Re-sort" })).toBeNull();
  });

  it("announces a bucket changed in the row editor, and keeps focus on the row", async () => {
    useWorkspaceStore.setState({ prioritizations: [row("a", "Gift wrap", { bucket: "could" })] });
    render(
      <LiveAnnouncerProvider>
        <MoscowClient />
      </LiveAnnouncerProvider>
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit Gift wrap" }));
    fireEvent.click(within(editorOf()).getByRole("radio", { name: "Won't have (this time)" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(stored("a")?.fields).toEqual({ bucket: "wont" });
    expect(
      within(group("Won't have (this time)")).getByRole("button", { name: "Edit Gift wrap" })
    ).toHaveFocus();
    await waitFor(() =>
      expect(screen.getByTestId("live-polite")).toHaveTextContent(
        "Moved “Gift wrap” to Won't have (this time)."
      )
    );
  });

  it("keeps the Effort input for a linked item, with its job size below", () => {
    const sizedItem: BacklogItem = {
      id: "b1",
      name: "Card payments",
      moscow: "must",
      jobSize: 8,
      updatedAt: "2026-10-20T09:00:00.000Z",
    };
    useWorkspaceStore.setState({
      backlogItems: [sizedItem],
      prioritizations: [
        row("l", "Card payments", { bucket: "must", effort: 2 }, { backlogItemId: "b1" }),
        row("u", "Gift wrap", { bucket: "could", effort: 3 }),
      ],
    });
    render(<MoscowClient />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Card payments" }));
    let editor = editorOf();
    expect(within(editor).getByLabelText(EFFORT)).toHaveValue(2);
    expect(editor).toHaveTextContent(
      "Its backlog job size is 8. The Must budget counts it once every item with a size has one, or while Effort is blank."
    );
    // The points are the row's; the backlog item keeps its job size.
    fireEvent.change(within(editor).getByLabelText(EFFORT), { target: { value: "5" } });
    fireEvent.click(within(editor).getByRole("button", { name: "Save" }));
    expect(stored("l")?.fields).toEqual({ bucket: "must", effort: 5 });
    expect(storedItem("b1")?.jobSize).toBe(8);

    // An unlinked row has no job size to show.
    fireEvent.click(screen.getByRole("button", { name: "Edit Gift wrap" }));
    editor = editorOf();
    expect(within(editor).getByLabelText(EFFORT)).toHaveValue(3);
    expect(editor).not.toHaveTextContent("backlog job size");
  });

  it("shows the job size in the add form for an item imported with one", () => {
    useWorkspaceStore.setState({
      backlogItems: [
        { id: "b2", name: "Passkeys", jobSize: 1, updatedAt: "2026-10-20T09:00:00.000Z" },
      ],
    });
    window.history.replaceState({}, "", "/moscow?backlogItem=b2");
    try {
      render(<MoscowClient />);
      expect(screen.getByLabelText(TITLE)).toHaveValue("Passkeys");
      expect(screen.getByLabelText(EFFORT)).toHaveValue(null);
      expect(screen.getByText(/^Its backlog job size is/)).toHaveTextContent(
        "Its backlog job size is 1. The Must budget counts it once every item with a size has one, or while Effort is blank."
      );
    } finally {
      window.history.replaceState({}, "", "/moscow");
    }
  });
});

describe("MoSCoW example and export", () => {
  it("loads an over-budget release from the empty state and clears it", () => {
    render(<MoscowClient />);
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(rows()).toHaveLength(10);
    expect(screen.getByText(/Example data\./)).toBeInTheDocument();
    expect(
      screen.getByText(
        // 18 of 26 points, but Apple Pay (a Should) isn't sized: at 4 points it'd be 18 of 30, 60%.
        "10 items: 4 Must, 3 Should, 2 Could and 1 Won't. The 4 Musts take 69% of the planned effort so far, over the limit of about 60%, but 1 Should or Could item has no effort yet, so the share can only fall: size it before moving any Musts down."
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/Move about/)).toBeNull();
    // The panel names the unsized item and, as it isn't on the backlog, points to Edit.
    expect(
      screen.getByText(
        "1 planned item has no effort: “Apple Pay”. Use Edit on the row to give it an effort."
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(rows()).toEqual([]);
  });

  it("exports the buckets, the budget and the verdict", () => {
    const md = toMarkdown(rankMethodRows("moscow", buildExample()), [], new Date(2026, 9, 18));
    expect(md).toContain("# MoSCoW — 18 Oct 2026");
    expect(md).toContain("## Must have (4)");
    expect(md).toContain("- Card payments through the new provider (8 points)");
    expect(md).toContain("- Apple Pay\n");
    expect(md).toContain("## Won't have (this time) (1)");
    expect(md).toContain(
      "Musts: at most 69% of the planned effort (18 of 26 points; limit about 60%; 1 Should or Could item not sized)."
    );
    expect(md).toContain("**10 items: 4 Must, 3 Should, 2 Could and 1 Won't.");
    expect(moscowVerdict([], [])).toBe("Nothing sorted yet.");
  });
});

describe("MoSCoW page and agent agree", () => {
  it("list_items has the page's buckets and Must budget", async () => {
    const item: BacklogItem = {
      id: "b1",
      name: "Linked",
      moscow: "must",
      jobSize: 8,
      updatedAt: "2026-10-20T09:00:00.000Z",
    };
    const list = [
      row("l", "Linked", { bucket: "could" }, { backlogItemId: "b1" }),
      row("s", "Should", { bucket: "should", effort: 3 }),
      row("c", "Could", { bucket: "could", effort: 2 }),
      row("w", "Wont", { bucket: "wont", effort: 40 }),
      row("u", "Unsorted", { bucket: "nope", effort: 5 }),
    ];
    useWorkspaceStore.setState({ backlogItems: [item], prioritizations: list });
    const listed = (await registry
      .get("tool.moscow.list_items")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      must: { id: string }[];
      unsorted: { id: string }[];
      budget: Record<string, unknown>;
    };
    const page = budgetOf(rankMethodRows("moscow", list, [item]), [item]);
    expect(listed.must.map((r) => r.id)).toEqual(["l"]);
    expect(listed.unsorted.map((r) => r.id)).toEqual(["u"]);
    expect(listed.budget).toMatchObject({ ...page, limit: 0.6 });
    expect(page).toMatchObject({ mustEffort: 8, plannedEffort: 13, sized: 3, unsizedMusts: 0 });
    // A job size among typed points: both say it's a mix, so neither settles it.
    expect(page).toMatchObject({ scale: "mixed", byJobSize: 1, bound: "provisional" });
  });

  it("list_items counts the unsized Musts as the page does", async () => {
    const list = [
      row("m1", "Sized must", { bucket: "must", effort: 2 }),
      row("m2", "Unsized must", { bucket: "must" }),
      row("s", "Should", { bucket: "should", effort: 3 }),
      row("c", "Could", { bucket: "could", effort: 1 }),
    ];
    useWorkspaceStore.setState({ prioritizations: list });
    const listed = (await registry
      .get("tool.moscow.list_items")!
      .handler({}, { userId: "u", source: "agent", squadProfileIds: [] })) as {
      budget: Record<string, unknown>;
    };
    const page = budgetOf(rankMethodRows("moscow", list), []);
    expect(page.unsizedMusts).toBe(1);
    expect(page.bound).toBe("lower");
    expect(listed.budget).toMatchObject({ ...page, limit: 0.6 });
  });
});
