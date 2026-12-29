import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { bonesOf, breaksAfter } from "@/app/(tools)/post-mortem/components/report-art";
import { PM_ID } from "@/app/(tools)/post-mortem/constants";
import { PostMortemClient } from "@/app/(tools)/post-mortem/post-mortem-client";
import type { PostMortem } from "@/app/(tools)/post-mortem/types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/** The post-mortem's pictures: as many bones, knots, breaks and ticks as the lists say. */

const event = (id: string, ts: string) => ({ id, ts, author: "Priya", text: `Event ${id}` });
const seed = (patch: Partial<PostMortem> = {}) =>
  useWorkspaceStore.setState({
    postMortemLogs: [
      {
        id: PM_ID,
        postmortems: [
          {
            id: "p",
            title: "Checkout down",
            incidentDate: "2026-12-10",
            status: "review",
            contributingFactors: ["One", "Two"],
            timeline: [
              event("a", "2026-12-10T20:00:00.000Z"),
              event("b", "2026-12-10T20:20:00.000Z"),
              event("c", "2026-12-11T08:00:00.000Z"),
            ],
            actions: [{ id: "x", text: "Fix it", status: "open" }],
            ...patch,
          },
        ],
      },
    ],
  });
const attr = (name: string) =>
  Array.from(document.querySelectorAll(`[${name}]`)).map((el) => el.getAttribute(name));

beforeEach(() => seed());

describe("the fish", () => {
  it("has a bone a factor, numbered as the list is", () => {
    expect(bonesOf(4).bones.map((b) => b.label)).toEqual(["1", "2", "3", "4"]);
    expect(bonesOf(8).bones.at(-1)!.label).toBe("8");
  });

  it("says how many more there are once it is full", () => {
    const { bones } = bonesOf(50);
    expect(bones).toHaveLength(8);
    expect(bones.at(-1)!.label).toBe("+43");
  });

  it("misses bones until there are two: one factor isn't the whole story", () => {
    expect(bonesOf(0).bones.map((b) => b.label)).toEqual([null, null, null]);
    expect(bonesOf(1).bones.map((b) => b.label)).toEqual(["1", null, null]);
    expect(bonesOf(2).bones.map((b) => b.label)).toEqual(["1", "2"]);
  });

  it("fits a phone however many there are", () => {
    for (let n = 0; n <= 60; n++) expect(bonesOf(n).width).toBeLessThanOrEqual(280);
  });
});

describe("the timeline", () => {
  it("breaks the line after more than an hour, and never after the last event", () => {
    const at = (...times: string[]) => times.map((ts) => ({ ts }));
    const line = at("2026-12-10T20:00:00Z", "2026-12-10T21:00:00Z", "2026-12-10T22:00:01Z");
    expect(line.map((_, i) => breaksAfter(line, i))).toEqual([false, true, false]);
    // A time that can't be read says nothing about a gap.
    expect(breaksAfter(at("?", "2026-12-10T22:00:00Z"), 0)).toBe(false);
  });

  it("draws one break here, and keeps each event's words and button", () => {
    render(<PostMortemClient />);
    expect(attr("data-break")).toHaveLength(1);
    expect(screen.getByText("Event a")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^Remove timeline entry/ })).toHaveLength(3);
  });
});

describe("the state and the actions", () => {
  it("has the trail at the state the box says, for the eye alone", () => {
    render(<PostMortemClient />);
    expect(attr("data-trail")).toEqual(["review"]);
    expect(document.querySelector("[data-trail]")).toHaveAttribute("aria-hidden", "true");
  });

  it("ticks the drawn box with the checkbox under it", () => {
    render(<PostMortemClient />);
    const box = screen.getByRole("checkbox", { name: "Toggle done for Fix it" });
    expect(attr("data-tick")).toEqual(["open"]);
    fireEvent.click(box);
    expect(box).toBeChecked();
    expect(attr("data-tick")).toEqual(["done"]);
  });
});
