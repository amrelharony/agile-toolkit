/**
 * Open Space's next steps (lib/open-space/next-step, through the base's
 * lazy rule): place an open event's unplaced sessions, then send a closed
 * event's actions on. Examples never count, and a malformed row is read
 * through the tool's reader.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule } from "@/lib/tools/next-steps";
import { openSpaceNextSteps } from "@/lib/open-space/next-step";
import { emptyWorkspace, type OpenSpaceEvent, type Workspace } from "@/lib/stores/workspace-types";

const AT = "2026-11-20T09:00:00.000Z";

const event = (over: Partial<OpenSpaceEvent> = {}): OpenSpaceEvent => ({
  id: "ospace_1",
  title: "Guild day",
  theme: "Why?",
  spaces: [{ id: "a", name: "A" }],
  slots: [{ id: "s1", label: "10:00" }],
  sessions: [],
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const steps = (events: unknown[]) =>
  openSpaceNextSteps({ events: events as OpenSpaceEvent[] }, "2026-11-27");

describe("openSpaceNextSteps", () => {
  it("has nothing to say without events", () => {
    expect(steps([])).toEqual([]);
    expect(openSpaceNextSteps({ events: undefined }, "2026-11-27")).toEqual([]);
  });

  it("asks to place an open event's sessions, linking to it", () => {
    const [step] = steps([
      event({
        sessions: [
          { id: "x", text: "Docs", col: null, row: null, order: 0 },
          { id: "y", text: "Tests", col: "a", row: "s1", order: 0 },
        ],
      }),
    ]);
    expect(step).toEqual({
      id: "open-space-place",
      label: "Place 1 session on the agenda",
      detail: "“Guild day” has 1 session not in a space and a time yet.",
      href: "/open-space?event=ospace_1",
    });
  });

  it("asks to send a closed event's actions that have no link", () => {
    const closed = event({
      status: "closed",
      sessions: [
        {
          id: "x",
          text: "Docs",
          col: "a",
          row: "s1",
          order: 0,
          actions: [
            { id: "a1", text: "Try search" },
            {
              id: "a2",
              text: "Sent",
              sentTo: [{ route: "retro-action", targetId: "c1", at: AT }],
            },
          ],
        },
      ],
    });
    expect(steps([closed])).toEqual([
      {
        id: "open-space-send",
        label: "Send the open space's actions on",
        detail: "“Guild day” closed with 1 action not sent to Retro Actions or the backlog.",
        href: "/open-space?event=ospace_1",
      },
    ]);
    // Every action sent: nothing to say. A closed event's unplaced sessions don't count.
    const done = {
      ...closed,
      sessions: [
        {
          id: "x",
          text: "Docs",
          col: null,
          row: null,
          order: 0,
          actions: [closed.sessions[0].actions![1]],
        },
      ],
    };
    expect(steps([done])).toEqual([]);
  });

  it("never counts the example", () => {
    expect(
      steps([
        event({
          id: "example-os-event",
          sessions: [{ id: "x", text: "Docs", col: null, row: null, order: 0 }],
        }),
      ])
    ).toEqual([]);
  });

  it("reads rows through the tool's reader", () => {
    expect(
      steps([{ id: "broken", sessions: [{ id: "x", text: "Docs", col: "nowhere" }] }])
    ).toEqual([
      expect.objectContaining({ id: "open-space-place", href: "/open-space?event=broken" }),
    ]);
  });

  describe("the lazy rule", () => {
    beforeAll(() => loadNextStepRule("open-space"));

    it("reads the workspace's events and gives the module's steps", () => {
      const rule = getNextStepRule("open-space")!;
      const ws = {
        ...emptyWorkspace,
        openSpaceEvents: [
          event({ sessions: [{ id: "x", text: "Docs", col: null, row: null, order: 0 }] }),
        ],
      } as Workspace;
      expect(rule.steps(rule.select(ws)).map((s) => s.id)).toEqual(["open-space-place"]);
    });
  });
});
