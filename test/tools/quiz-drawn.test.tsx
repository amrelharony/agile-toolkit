/**
 * The quiz's drawings that carry data: the podium, the places, the row of
 * questions, the score wheel, the answers in and the pictures of what is
 * picked. Each says what the words beside it say, for none, a few and many.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { KIND_PICTURES, SET_PICTURES, sourcePicture } from "@/app/(tools)/quiz/pictures";
import { QuizBigScreenView } from "@/components/collab/quiz-room/quiz-big-screen-view";
import { QuizBoard } from "@/components/collab/quiz-room/quiz-board";
import {
  AnswerTrail,
  AnswerWheel,
  FeedbackMark,
  questionMarks,
  roomMarks,
  slicePath,
  type MarkedQuestion,
} from "@/components/quiz/answer-marks";
import { BUILT_IN_SET_IDS } from "@/lib/quiz/banks";
import { gameFromQuestions } from "@/lib/quiz/game";
import { QUIZ_ITEM_KINDS } from "@/lib/quiz/limits";
import { practiceInit, practiceReducer, type PracticeAnswer } from "@/lib/quiz/practice";
import type { QuizScreen } from "@/lib/realtime/quiz-room/use-quiz-room";
import type { QuizItem } from "@/lib/stores/workspace-types";

afterEach(cleanup);

const rows = (...points: number[]) =>
  points.map((p, i) => ({
    id: `p${i}`,
    name: `Player ${i + 1}`,
    points: p,
    gain: 0,
    rank: points.filter((x) => x > p).length + 1,
  }));

describe("the podium at the end", () => {
  const top = (...points: number[]) =>
    render(<QuizBoard rows={rows(...points)} top={3} title="Top 3" showGain={false} />).container;
  const heights = () =>
    screen.getAllByRole("listitem").map((li) => {
      const step = li.querySelector<HTMLElement>("[style*='height']")!;
      return parseInt(step.style.height, 10);
    });
  const medals = (el: HTMLElement) =>
    Array.from(el.querySelectorAll("[data-medal]"), (m) => m.getAttribute("data-medal"));

  it("stands each place on its own step, the first highest", () => {
    const el = top(900, 600, 100);
    const [first, second, third] = heights();
    expect(first).toBeGreaterThan(second);
    expect(second).toBeGreaterThan(third);
    expect(medals(el)).toEqual(["1", "2", "3"]);
  });

  it("stands people who tie on steps as high as each other", () => {
    const el = top(900, 900, 100);
    const [a, b, c] = heights();
    expect(a).toBe(b);
    expect(c).toBeLessThan(a);
    expect(medals(el)).toEqual(["1", "1", "3"]);
    expect(screen.getAllByText("1.")).toHaveLength(2);
  });

  it("leaves the steps nobody took empty, outside the list a screen reader hears", () => {
    const el = top(900);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(
      Array.from(el.querySelectorAll("[data-empty-step]"), (s) => s.getAttribute("data-empty-step"))
    ).toEqual(["2", "3"]);
  });

  it("goes back to rows when too many tie to stand side by side", () => {
    const el = top(5, 5, 5, 5, 5, 5);
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
    expect(medals(el)).toEqual(["1", "1", "1", "1", "1", "1"]);
    expect(el.querySelector("[data-empty-step]")).toBeNull();
  });
});

it("gives the leaderboard's first three medals and circles the places after them", () => {
  const { container } = render(<QuizBoard rows={rows(9, 8, 8, 7, 1)} />);
  expect(
    Array.from(container.querySelectorAll("li"), (li) => ({
      medal: li.querySelector("[data-medal]")?.getAttribute("data-medal") ?? null,
      words: li.querySelector(".sr-only")?.textContent,
    }))
  ).toEqual([
    { medal: "1", words: "1." },
    { medal: "2", words: "2." },
    { medal: "2", words: "2." },
    { medal: null, words: "4." },
    { medal: null, words: "5." },
  ]);
});

describe("how each question went", () => {
  const items: QuizItem[] = [
    { id: "a", kind: "single", prompt: "A?", options: ["x", "y"], answer: [0] },
    { id: "b", kind: "multi", prompt: "B?", options: ["x", "y", "z", "w"], answer: [0, 1] },
    { id: "c", kind: "poll", prompt: "C?", options: ["x", "y"], answer: [] },
    { id: "d", kind: "single", prompt: "D?", options: ["x", "y"], answer: [0] },
  ];
  const game = gameFromQuestions(items, { id: "g", title: "T", seed: 1 })!;
  const play = (picks: number[][]) => {
    let s = practiceReducer(practiceInit(game), { type: "start", now: 0 });
    for (const pick of picks) {
      s = practiceReducer(s, { type: "answer", pick, now: 0 });
      s = practiceReducer(s, { type: "next", now: 0 });
    }
    return s;
  };

  it("marks the one on screen, the ones before it and the ones to come", () => {
    expect(questionMarks(play([])).map((m) => m.mark)).toEqual(["now", "open", "open", "open"]);
    const s = play([[0], [0], [1]]);
    expect(questionMarks(s).map((m) => m.mark)).toEqual(["right", "partly", "poll", "now"]);
    expect(questionMarks(play([[1], [2, 3], [0], [0]])).map((m) => m.mark)).toEqual([
      "missed",
      "missed",
      "poll",
      "right",
    ]);
  });

  it("shows a live room only how far the game has got", () => {
    expect(roomMarks({ n: 3, of: 5 }).map((m) => m.mark)).toEqual([
      "asked",
      "asked",
      "now",
      "open",
      "open",
    ]);
    expect(roomMarks({ n: 1, of: 0 })).toEqual([]);
  });

  const marks = (n: number, right: number): MarkedQuestion[] =>
    Array.from({ length: n }, (_, i) => ({
      id: String(i),
      mark: i < right ? "right" : "open",
      fraction: i < right ? 1 : 0,
    }));

  it("draws a mark for each question, and a tube once there are too many", () => {
    const few = render(<AnswerTrail marks={marks(20, 3)} />).container;
    expect(few.querySelectorAll("[data-pip]")).toHaveLength(20);
    expect(few.querySelectorAll("[data-pip='right']")).toHaveLength(3);
    cleanup();
    const many = render(<AnswerTrail marks={marks(50, 10)} />).container;
    expect(many.querySelector("[data-pip]")).toBeNull();
    expect(many.querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("20%");
    cleanup();
    expect(render(<AnswerTrail marks={marks(1, 0)} />).container).toBeEmptyDOMElement();
  });

  it("cuts the score wheel into one slice for each question that counts", () => {
    const { container } = render(<AnswerWheel marks={questionMarks(play([[0], [0], [1], [1]]))} />);
    const wheel = container.querySelector("[data-wheel]")!;
    expect(wheel.getAttribute("data-wheel")).toBe("1/3");
    expect(wheel).toHaveAttribute("aria-hidden", "true");
    expect(
      wheel
        .querySelector(".ink-rule")!
        .getAttribute("d")!
        .match(/M50 50/g)
    ).toHaveLength(3);
    cleanup();
    const none = render(<AnswerWheel marks={questionMarks(play([]))} />).container;
    expect(none).toBeEmptyDOMElement();
  });

  it("covers as much of a partly right question's slice as was right", () => {
    const wheel = (fraction: number) => {
      const { container } = render(
        <AnswerWheel
          marks={[
            { id: "a", mark: "partly", fraction },
            { id: "b", mark: "missed", fraction: 0 },
          ]}
        />
      );
      const d = container.querySelector("[data-wheel] path")!.getAttribute("d")!;
      cleanup();
      return Number(/A([\d.]+) /.exec(d)![1]);
    };
    const whole = Number(/A([\d.]+) /.exec(slicePath(50, 50, 43, 0, 0.5))![1]);
    for (const share of [0.25, 0.5, 0.75]) {
      expect(wheel(share) ** 2 / whole ** 2).toBeCloseTo(share, 2);
    }
  });

  it("works a slice out from its share of the turn", () => {
    expect(slicePath(0, 0, 10, 0, 0)).toBe("");
    expect(slicePath(0, 0, 0, 0, 0.5)).toBe("");
    expect(slicePath(0, 0, 10, 0, 0.25)).toBe("M0 0L0 -10A10 10 0 0 1 10 0Z");
    expect(slicePath(0, 0, 10, 0.25, 1)).toBe("M0 0L10 0A10 10 0 1 1 0 -10Z");
    expect(slicePath(0, 0, 10, 0, 1)).toMatch(/^M10 0A.*A.*Z$/);
  });

  it("paints the feedback's dial by the share that was right", () => {
    const answer = (over: Partial<PracticeAnswer>) =>
      ({ id: "a", pick: [0], fraction: 0, right: false, points: 0, ...over }) as PracticeAnswer;
    const share = (a: PracticeAnswer, poll = false) => {
      const { container } = render(<FeedbackMark answer={a} poll={poll} />);
      const found = container.querySelector("[data-share]")?.getAttribute("data-share") ?? null;
      cleanup();
      return found;
    };
    expect(share(answer({ right: true, fraction: 1 }))).toBe("1");
    expect(share(answer({ fraction: 0.5 }))).toBe("0.5");
    expect(share(answer({}))).toBeNull();
    expect(share(answer({ timedOut: true }))).toBeNull();
    expect(share(answer({}), true)).toBeNull();
  });
});

describe("the answers in, on the big screen", () => {
  const view = (answered: number, here: number) => {
    const s = {
      here,
      answered,
      phase: "question",
      game: { title: "Friday quiz", questions: 3 },
      question: { n: 1, of: 3, kind: "single", prompt: "Who?", options: ["x", "y"], limit: 20 },
      reveal: null,
      board: null,
    } as unknown as QuizScreen;
    return render(<QuizBigScreenView screen={s} />).container;
  };

  it("puts a slip in for each, out of the people here", () => {
    expect(view(0, 5).querySelector("[data-tally]")!.getAttribute("data-tally")).toBe("0/5");
    cleanup();
    expect(view(12, 18).querySelector("[data-tally]")!.getAttribute("data-tally")).toBe("12/18");
    cleanup();
    // Someone answered and left: never more slips than places.
    expect(view(4, 3).querySelector("[data-tally]")!.getAttribute("data-tally")).toBe("4/4");
    cleanup();
    expect(view(0, 0).querySelector("[data-tally]")).toBeNull();
  });

  it("fills a tube for a full room", () => {
    const el = view(30, 40);
    expect(el.querySelector("[data-tally]")).toBeNull();
    expect(el.querySelector<HTMLElement>(".meter-fill")!.style.width).toBe("75%");
    expect(screen.getByText("30 of 40 answered")).toBeInTheDocument();
  });
});

it("has a picture of its own for every set and every kind of question", () => {
  const sets = BUILT_IN_SET_IDS.map((id) => SET_PICTURES[id].name);
  const kinds = QUIZ_ITEM_KINDS.map((k) => KIND_PICTURES[k].name);
  expect(new Set([...sets, ...kinds]).size).toBe(sets.length + kinds.length);
  expect(sourcePicture("scrum-guide").name).toBe("set-guide");
  expect(sourcePicture("quiz_of_ours").name).toBe("set-own");
});
