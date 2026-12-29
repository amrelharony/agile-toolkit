/** Meet the Cast and Which Colleague Are You?: whose thing is drawn where, and how many. */

import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";

vi.mock("server-only", () => ({}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import { CastCardView } from "@/app/(tools)/meet-the-cast/cast-card";
import { WhichColleagueClient } from "@/app/(tools)/which-colleague/which-colleague-client";
import { CAST_ART } from "@/lib/ink/drawings/options/meet-the-cast";
import { QUESTION_ART } from "@/lib/ink/drawings/options/which-colleague";
import { CAST } from "@/lib/vip/cast.generated";
import { WHICH_COLLEAGUE_GAME } from "@/lib/vip/which-colleague-questions";

afterEach(cleanup);

const { questions } = WHICH_COLLEAGUE_GAME;

describe("the drawings", () => {
  it("are one a colleague and one a question, Amr aside", () => {
    expect(Object.keys(CAST_ART).sort()).toEqual(
      CAST.filter((c) => c.name !== "Amr").map((c) => c.id)
    );
    expect(new Set(Object.values(CAST_ART)).size).toBe(CAST.length - 1);
    expect(Object.keys(QUESTION_ART).sort()).toEqual(questions.map((q) => q.id).sort());
  });

  it("name nobody and quote no question: their files are public", () => {
    for (const set of ["meet-the-cast", "which-colleague"]) {
      const src = readFileSync(
        path.join(process.cwd(), `src/lib/ink/drawings/options/${set}.ts`),
        "utf8"
      );
      for (const c of CAST) if (c.name !== "Amr") expect(src, c.name).not.toContain(c.name);
      for (const q of questions) expect(src).not.toContain(q.prompt);
    }
  });
});

describe("a card", () => {
  const byName = (name: string) => CAST.find((c) => c.name === name)!;

  it("ties one string, with a thing at its end, to each colleague it names", () => {
    render(<CastCardView card={byName("Assurance Badger")} cast={CAST} onOpen={() => {}} />);
    const strings = screen.getAllByRole("listitem");
    expect(strings).toHaveLength(2);
    // "A or B" is one string to two things.
    const links = strings.map((s) => within(s).getAllByRole("link"));
    expect(links.map((l) => l.length)).toEqual([2, 1]);
    for (const link of links.flat()) expect(link.querySelectorAll("svg")).toHaveLength(1);
    expect(strings[0].textContent).toContain("Automation Raccoon or Overengineering Octopus");
  });

  it("stays plain text where nothing can be opened, and with nobody it knows", () => {
    const card = { ...byName("Dinosaur"), relationship_hooks: [] };
    const { rerender } = render(<CastCardView card={byName("Dinosaur")} cast={CAST} />);
    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(screen.getByText("Experiment Mouse")).toBeInTheDocument();
    rerender(<CastCardView card={byName("Dinosaur")} />);
    expect(screen.getByText("Experiment Mouse")).toBeInTheDocument();
    rerender(<CastCardView card={card} cast={CAST} />);
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("gives a colleague with no drawing their initials", () => {
    const { container } = render(
      <CastCardView card={{ ...byName("Dinosaur"), id: "AAW-99", name: "New Person" }} />
    );
    expect(container.textContent).toContain("NP");
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^New Person$/);
  });
});

describe("the game", () => {
  it("marks where it is, and lines up one thing for each person who has played", () => {
    const { container } = render(
      <LiveAnnouncerProvider>
        <WhichColleagueClient game={WHICH_COLLEAGUE_GAME} cast={CAST} />
      </LiveAnnouncerProvider>
    );
    const trail = () => container.querySelector("[data-trail]")?.getAttribute("data-trail");
    const play = () => {
      for (const q of questions) {
        fireEvent.click(screen.getByRole("button", { name: q.answers[0].text }));
      }
    };
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    const rest = questions.length - 2;
    expect(trail()).toBe(["now", "open", ...Array(rest).fill("open")].join(" "));
    fireEvent.click(screen.getByRole("button", { name: questions[0].answers[0].text }));
    expect(trail()).toBe(["asked", "now", ...Array(rest).fill("open")].join(" "));
    for (const q of questions.slice(1)) {
      fireEvent.click(screen.getByRole("button", { name: q.answers[0].text }));
    }
    expect(container.querySelector("[data-round]")).toBeNull();
    for (const people of [2, 3]) {
      fireEvent.click(screen.getByRole("button", { name: "Next person" }));
      play();
      expect(container.querySelector("[data-round]")?.children).toHaveLength(people);
    }
  });
});
