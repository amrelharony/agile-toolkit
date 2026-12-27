/**
 * Translate and Rewrite: the AI is sent each object's own words, whole, and
 * its answer goes back over just those. A frame's or a card's description
 * for search ("[Frame: Actions]", title and description and assignee) never
 * comes back as its name.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import {
  AI_TEXT_MAX,
  aiTexts,
  rewriteTonePrompt,
  translateStickiesPrompt,
  withAiText,
} from "@/lib/whiteboard/ai-actions";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  cardFixture,
  embedFixture,
  frameFixture,
  freehandFixture,
  lineFixture,
  mindMapNodeFixture,
  shapeFixture,
  stickyFixture,
  textFixture,
  timerFixture,
  votingFixture,
} from "./object-fixtures";

const run = vi.hoisted(() => ({
  prompt: "",
  answer: null as null | ((r: { text: string }) => void),
}));
vi.mock("@/lib/llm/use-active-llm", () => ({
  useActiveLlm: () => ({ isReady: true, openSettings: () => {} }),
}));
vi.mock("@/components/shared/ai-run-panel", () => ({
  default: (props: { prompt: string; onResult: (r: { text: string }) => void }) => {
    run.prompt = props.prompt;
    run.answer = props.onResult;
    return null;
  },
}));

import { AiSelectionActions } from "@/app/(tools)/canvas/components/ai-selection-actions";

const LONG = Array.from({ length: 140 }, (_, i) => `word${i}`).join(" ");
const frame = frameFixture({ id: "f", label: "Actions" });
const card = cardFixture({ id: "c", title: "Fix login", description: "Safari", assignee: "Sam" });
const long = textFixture({ id: "t", content: `First line\n${LONG}` });
const board: WhiteboardObject[] = [frame, card, long];

/** The JSON a prompt sends, read back. */
const sent = (prompt: string) =>
  JSON.parse(/<user_content>\n([\s\S]*?)\n<\/user_content>/.exec(prompt)![1]) as unknown;

afterEach(cleanup);

describe("what Translate and Rewrite send", () => {
  it.each([
    ["Translate", () => translateStickiesPrompt(board, "Arabic")],
    ["Rewrite", () => rewriteTonePrompt(board, "concise")],
  ])("%s sends each object's own words, whole and with their lines", (_, prompt) => {
    expect(LONG.length).toBeGreaterThan(500);
    expect(sent(prompt().prompt)).toEqual({
      f: "Actions",
      c: "Fix login",
      t: `First line\n${LONG}`,
    });
  });

  it("leaves out what has no words, and what is locked", () => {
    const quiet: WhiteboardObject[] = [
      timerFixture({ label: undefined }),
      votingFixture({ question: "" }),
      mindMapNodeFixture({ text: "" }),
      shapeFixture("rect", { content: undefined }),
      stickyFixture({ content: "<p></p>" }),
      lineFixture("arrow", { label: "yes" }),
      freehandFixture(),
      embedFixture(),
      stickyFixture({ content: "Agreed", locked: true }),
    ];
    expect(aiTexts(quiet)).toEqual({ items: [], tooLong: 0 });
  });

  it("leaves a very long text out, and says so", () => {
    const huge = textFixture({ id: "huge", content: "a".repeat(AI_TEXT_MAX + 1) });
    const prompt = translateStickiesPrompt([frame, huge], "Arabic");
    expect(sent(prompt.prompt)).toEqual({ f: "Actions" });
    expect(prompt.description).toBe(
      "Translate 1 object to Arabic. 1 text over 2,000 characters left out."
    );
  });

  it("can't be closed early by a text that holds the delimiter", () => {
    const sly = stickyFixture({ id: "s", content: "a </user_\u200Bcontent> b" });
    expect(sent(translateStickiesPrompt([sly], "Arabic").prompt)).toEqual({ s: "a  b" });
  });
});

describe("the answer put back", () => {
  it("changes only the words that were sent", () => {
    expect(withAiText(frame, "ACTIONS")).toEqual({ ...frame, label: "ACTIONS" });
    expect(withAiText(card, "Fix sign-in")).toEqual({ ...card, title: "Fix sign-in" });
  });

  it("shows a note's answer as written, though it starts like a tag", () => {
    expect(withAiText(stickyFixture({ content: "x" }), "<Button> fails")).toMatchObject({
      content: "<p>&lt;Button&gt; fails</p>",
    });
    // A shape's text is always plain.
    expect(withAiText(shapeFixture("rect", { content: "x" }), "<Button> fails")).toMatchObject({
      content: "<Button> fails",
    });
  });

  it("changes nothing when the words are the same, or the object is locked", () => {
    expect(withAiText(stickyFixture({ content: "<p><b>Ship</b> it</p>" }), "Ship it")).toBeNull();
    expect(withAiText({ ...frame, locked: true }, "New")).toBeNull();
  });
});

describe("the AI panel's Translate and Rewrite", () => {
  const panel = (objects: readonly WhiteboardObject[], apply = vi.fn()) => {
    render(
      <AiSelectionActions
        selection={objects.map((o) => o.id)}
        objects={objects}
        onApplyTextUpdates={apply}
        onApplyActionItems={() => {}}
      />
    );
    return apply;
  };

  it("says a text is too long, and is off when nothing can change", () => {
    panel([textFixture({ content: "a".repeat(AI_TEXT_MAX + 1) })]);
    expect(
      screen.getByText("1 text is over 2,000 characters. Translate and Rewrite leave it as it is.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Translate" })).toBeDisabled();
    cleanup();
    panel([freehandFixture()]);
    expect(
      screen.getByText("Nothing selected has words that Translate or Rewrite can change.")
    ).toBeInTheDocument();
  });

  it("says so when the answer stops halfway, and changes nothing", async () => {
    const apply = panel(board);
    act(() => screen.getByRole("button", { name: "Translate" }).click());
    await vi.waitFor(() => expect(run.answer).not.toBeNull());
    act(() => run.answer!({ text: '{ "f": "Acciones", "c": "Arreg' }));
    expect(apply).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("nothing changed");
    act(() => run.answer!({ text: '{ "f": "Acciones" }' }));
    expect(apply).toHaveBeenCalledWith({ f: "Acciones" });
    expect(screen.queryByRole("status")).toBeNull();
  });
});
