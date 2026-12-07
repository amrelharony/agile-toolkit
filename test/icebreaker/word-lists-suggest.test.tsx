import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * Our bingo lists' suggested words (P3.9 B2), past what the page lets a
 * person reach: suggestions that would start a new list with no name are
 * refused rather than merged into the only list there is, and an add's
 * Undo restores the list it really wrote to. Ask Amr's box is a stand-in
 * that hands the list its theme and its words straight away.
 */

type AddResult = { added: number; refused: number[]; reason?: string };
const ask = vi.hoisted(() => ({
  props: null as null | {
    onAdd: (words: string[], via: "fallback") => AddResult;
    onThemeChange?: (theme: string) => void;
  },
}));
vi.mock("@/app/(tools)/icebreaker/games/ask-amr-words", () => ({
  AskAmrWords: (props: NonNullable<typeof ask.props> & { children?: ReactNode }) => {
    ask.props = props;
    return <div>{props.children}</div>;
  },
}));
const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => undefined }),
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

import { BingoLists, NO_LIST_FOR_SUGGESTIONS } from "@/app/(tools)/icebreaker/games/word-lists";
import { GAMES_INITIAL } from "@/lib/icebreaker/games-state";
import { useIcebreakerGames } from "@/lib/icebreaker/games-store";

const WORDS = "one two three four five six seven eight nine".split(" ");
const NEW_WORDS = "ant bee cat dog eel fox gnu hen ibis jay".split(" ");
const lists = () => useIcebreakerGames.getState().bingoLists;

/** The Undo of the toast `label`. */
const undo = (label: string) => {
  const call = [...toastSpy.mock.calls].reverse().find((c) => c[0] === label) as
    | [string, { action?: { onClick: () => void } }]
    | undefined;
  expect(call, `toast "${label}"`).toBeTruthy();
  act(() => call![1].action!.onClick());
};

const add = (words: string[]) => {
  let r: AddResult | undefined;
  act(() => {
    r = ask.props!.onAdd(words, "fallback");
  });
  return r!;
};

const show = () =>
  render(
    <TooltipProvider>
      <BingoLists />
    </TooltipProvider>
  );

const theme = (t: string) => act(() => ask.props!.onThemeChange?.(t));

beforeEach(() => {
  ask.props = null;
  toastSpy.mockReset();
  localStorage.clear();
  useIcebreakerGames.setState({ ...GAMES_INITIAL });
});

describe("suggested bingo words", () => {
  it("are refused, not merged into the only list, when no list is picked and the theme is empty", () => {
    const review = { id: "bl_review", name: "Sprint review", words: WORDS };
    useIcebreakerGames.setState({ ...GAMES_INITIAL, bingoLists: [review] });
    show();
    theme("");
    const r = add(NEW_WORDS);
    expect(r).toEqual({
      added: 0,
      refused: NEW_WORDS.map((_, i) => i),
      reason: NO_LIST_FOR_SUGGESTIONS,
    });
    expect(lists()).toEqual([review]);
    expect(toastSpy).not.toHaveBeenCalled();
  });

  it("start a new list named after the theme, and its Undo removes only that list", () => {
    const review = { id: "bl_review", name: "Sprint review", words: WORDS };
    useIcebreakerGames.setState({ ...GAMES_INITIAL, bingoLists: [review] });
    show();
    theme("pets");
    expect(add(NEW_WORDS).added).toBe(NEW_WORDS.length);
    expect(lists().map((l) => l.name)).toEqual(["Sprint review", "Pets"]);
    undo(`Added ${NEW_WORDS.length} words to Pets`);
    expect(lists()).toEqual([review]);
  });

  it("go into a list already named after the theme, and Undo puts that list back as it was", () => {
    const pets = { id: "bl_pets", name: "Pets", words: WORDS };
    const review = { id: "bl_review", name: "Sprint review", words: WORDS };
    useIcebreakerGames.setState({ ...GAMES_INITIAL, bingoLists: [pets, review] });
    show();
    theme("PETS");
    expect(add(["ant"]).added).toBe(1);
    expect(lists()[0]).toMatchObject({ id: "bl_pets", words: [...WORDS, "ant"] });
    undo("Added a word to Pets");
    expect(lists()).toEqual([pets, review]);
  });
});
