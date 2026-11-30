import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import {
  QUIZ_ROOM_CONSENT_TEXT,
  VISITOR_ROOM_CONSENT_TEXT,
  WALL_ROOM_CONSENT_TEXT,
  VisitorRoomConsent,
} from "@/components/collab/visitor-room-consent";
import * as disclosures from "@/lib/site/disclosures";
import * as quiz from "@/lib/site/quiz-disclosure";

/**
 * The consent step before a show room, a wall room and a quiz room. A wall
 * room's text says what happens to a post: shared with the room without a
 * name, kept by the host only as anonymous text, a raised hand named, and
 * the AI line. A quiz room's says picks are scored under a name and what
 * the room and the host can see and keep.
 */

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_VISITOR_ROOMS", "1");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function renderConsent(variant: "show" | "wall") {
  const onConfirm = vi.fn();
  render(
    <VisitorRoomConsent
      open
      mode="join"
      variant={variant}
      toolName={variant === "wall" ? "Audience Wall" : "Picker"}
      onConfirm={onConfirm}
      onOpenChange={() => {}}
    />
  );
  return { onConfirm, dialog: screen.getByRole("dialog") };
}

describe("the wall room's consent", () => {
  it("is lib/site/disclosures.ts's text, and the dialog's description", () => {
    expect(WALL_ROOM_CONSENT_TEXT).toBe(disclosures.WALL_ROOM_CONSENT_TEXT);
    const { dialog } = renderConsent("wall");
    expect(dialog).toHaveAccessibleDescription(WALL_ROOM_CONSENT_TEXT);
    expect(
      within(dialog).getByRole("checkbox", { name: /sees my posts, without my name/ })
    ).toBeVisible();
  });

  it("says what is shared, what the host may keep, and that no names are kept", () => {
    expect(WALL_ROOM_CONSENT_TEXT).toMatch(/without your name/);
    expect(WALL_ROOM_CONSENT_TEXT).toMatch(/save the posts and their votes as anonymous text/);
    expect(WALL_ROOM_CONSENT_TEXT).toMatch(/no names are kept/);
    expect(WALL_ROOM_CONSENT_TEXT).toMatch(/raise your hand/);
    // Timing can give a writer away when posts show as they arrive.
    expect(WALL_ROOM_CONSENT_TEXT).toContain(
      "When the host shows posts as they arrive, others in the room could tell who sent a post or an upvote."
    );
    expect(WALL_ROOM_CONSENT_TEXT).toMatch(/realtime provider \(Supabase\)/);
    expect(WALL_ROOM_CONSENT_TEXT).toMatch(/AI service/);
    expect(WALL_ROOM_CONSENT_TEXT).toMatch(/Share the link only with your team\.$/);
  });

  it("still asks for a name and the box before it confirms", () => {
    const { onConfirm, dialog } = renderConsent("wall");
    fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: "Sam" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Join room" }));
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Join room" }));
    expect(onConfirm).toHaveBeenCalledWith("Sam");
  });
});

describe("the show room's consent", () => {
  it("uses the live-room notice and asks about the name only", () => {
    const { dialog } = renderConsent("show");
    expect(dialog).toHaveAccessibleDescription(VISITOR_ROOM_CONSENT_TEXT);
    expect(
      within(dialog).getByRole("checkbox", {
        name: "I understand that everyone in the room sees my name.",
      })
    ).toBeVisible();
  });
});

describe("the quiz room's consent", () => {
  function renderQuiz() {
    const onConfirm = vi.fn();
    render(
      <VisitorRoomConsent
        open
        mode="join"
        variant="quiz"
        toolName="Quiz"
        onConfirm={onConfirm}
        onOpenChange={() => {}}
      />
    );
    return { onConfirm, dialog: screen.getByRole("dialog") };
  }

  it("is the quiz leaf's text, re-exported for the dialog, and its description", () => {
    expect(QUIZ_ROOM_CONSENT_TEXT).toBe(quiz.QUIZ_ROOM_CONSENT_TEXT);
    const { dialog } = renderQuiz();
    expect(dialog).toHaveAccessibleDescription(quiz.QUIZ_ROOM_CONSENT_TEXT);
    expect(within(dialog).getByRole("heading", { name: "Join the live Quiz room" })).toBeVisible();
    expect(within(dialog).getByRole("checkbox", { name: quiz.QUIZ_ROOM_CHECKBOX })).toBeVisible();
    expect(quiz.QUIZ_ROOM_CHECKBOX).toBe(
      "I understand that everyone in the room sees my name, and my points if the host shows a leaderboard."
    );
  });

  it("says picks are scored under a name, what everyone sees, and that no AI reads the room", () => {
    const text = quiz.QUIZ_ROOM_CONSENT_TEXT;
    expect(text).toMatch(/scores them under the name you give here; a nickname is fine/);
    expect(text).toMatch(/a poll's picks stay hidden until 3 people have answered/);
    expect(text).toMatch(/everyone sees names and points/);
    expect(text).toMatch(/without player names/);
    expect(text).toContain("Nothing anyone sends in the room goes to an AI service.");
    expect(text).toMatch(/realtime provider \(Supabase\), and we don't store it/);
    expect(text).toMatch(/Share the link only with your team\.$/);
    // It never promises anonymity: names show on the board.
    expect(text).not.toMatch(/anonymous/i);
  });

  it("still asks for a name and the box before it confirms", () => {
    const { onConfirm, dialog } = renderQuiz();
    fireEvent.change(within(dialog).getByLabelText(/your name/i), { target: { value: "Sam" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Join room" }));
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Join room" }));
    expect(onConfirm).toHaveBeenCalledWith("Sam");
  });
});
