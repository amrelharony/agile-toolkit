/**
 * The words people are shown about their data live in lib/site/disclosures.ts,
 * so the privacy page can quote them. Each place that shows one must show
 * that very text: these render the places and compare. (The "Your data"
 * dialog's own test, test/data/your-data-dialog.test.tsx, pins its sentences
 * word for word.)
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/shared/on-search-params", () => ({
  OnSearchParams: () => null,
  dropSearchParams: () => {},
}));

import { LlmSettingsDialog } from "@/components/ai/llm-settings-dialog";
import {
  VISITOR_AI_CONSENT_TEXT as CARD_TEXT,
  VISITOR_AI_DAILY_MESSAGES as CARD_DAILY,
  VisitorAiConsent,
} from "@/components/agent/mascot/visitor-ai-consent";
import { VoiceNotice } from "@/components/agent/mascot/voice-notice";
import {
  VISITOR_ROOM_CONSENT_TEXT as ROOM_DIALOG_TEXT,
  VOTE_ROOM_CONSENT_TEXT as VOTE_DIALOG_TEXT,
} from "@/components/collab/visitor-room-consent";
import { AiConsentCompact } from "@/components/ai/ai-consent-compact";
import { CountDisclosure } from "@/components/visits/visit-recorder";
import { estimatorNotice } from "@/app/(tools)/planning-poker/async/estimate-view";
import * as disclosures from "@/lib/site/disclosures";
import * as assessmentLeaf from "@/lib/site/assessment-disclosure";
import * as coachingLeaf from "@/lib/site/coaching-disclosure";
import * as communityLeaf from "@/lib/site/community-disclosure";
import * as feedbackLeaf from "@/lib/site/feedback-disclosure";
import * as flowGamesLeaf from "@/lib/site/flow-games-disclosure";
import * as hiringLeaf from "@/lib/site/hiring-disclosure";
import * as icebreakerLeaf from "@/lib/site/icebreaker-disclosure";
import * as knowLeaf from "@/lib/site/know-disclosure";
import * as learningLeaf from "@/lib/site/learning-disclosure";
import * as managementKitLeaf from "@/lib/site/management-kit-disclosure";
import * as orgLeaf from "@/lib/site/org-disclosure";
import * as quizLeaf from "@/lib/site/quiz-disclosure";
import * as trainingLeaf from "@/lib/site/training-disclosure";
import * as workshopLeaf from "@/lib/site/workshop-disclosure";
import { useLlmUiStore } from "@/lib/stores/llm-ui-store";
import { readFileSync } from "node:fs";
import { join } from "node:path";

afterEach(() => {
  cleanup();
});

describe("the disclosure wording", () => {
  it("is what the live-room and vote-round consent dialogs export and show", () => {
    expect(ROOM_DIALOG_TEXT).toBe(disclosures.VISITOR_ROOM_CONSENT_TEXT);
    expect(VOTE_DIALOG_TEXT).toBe(disclosures.VOTE_ROOM_CONSENT_TEXT);
  });

  it("is the card before Amr's AI, with what is sent first and what is kept second", () => {
    expect(CARD_TEXT).toBe(disclosures.VISITOR_AI_CONSENT_TEXT);
    expect(CARD_DAILY).toBe(disclosures.VISITOR_AI_DAILY_MESSAGES);
    expect(CARD_TEXT[0]).toBe(disclosures.VISITOR_AI_SENT);
    expect(CARD_TEXT[1]).toBe(disclosures.VISITOR_AI_KEPT);
    const { rerender } = render(
      <VisitorAiConsent question="" onAgree={() => {}} onDecline={() => {}} />
    );
    const points = () => screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(points()).toEqual([...disclosures.VISITOR_AI_CONSENT_TEXT]);
    expect(points()[4]).toContain(
      `${disclosures.VISITOR_AI_DAILY_MESSAGES} AI uses a day, shared by the chat and the Ask Amr buttons`
    );
    // The panel's search is the tool finder, the name the panel itself uses.
    expect(points()[4]).toContain("The tools and the tool finder always work without AI.");
    expect(disclosures.VISITOR_AI_CONSENT_TEXT.join(" ")).not.toMatch(/offline/i);
    // A question is shown in its own caption, never as one of the points.
    rerender(<VisitorAiConsent question="retro" onAgree={() => {}} onDecline={() => {}} />);
    expect(points()).toEqual([...disclosures.VISITOR_AI_CONSENT_TEXT]);
  });

  it("is the compact card before a tool's first Ask Amr, the same points in the same order", () => {
    render(<AiConsentCompact onAgree={() => {}} onDecline={() => {}} />);
    const points = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(points).toEqual([...disclosures.VISITOR_AI_CONSENT_TEXT]);
  });

  it("says, in v2 of the card, that the Ask Amr buttons send tool content and count as AI uses", () => {
    expect(disclosures.VISITOR_AI_SENT).toContain("press Ask Amr in a tool");
    expect(disclosures.VISITOR_AI_KEPT).toContain("a count of today's AI uses");
    expect(disclosures.VISITOR_AI_CONSENT_TEXT[2]).toBe(
      "Amr never changes your work without you accepting it."
    );
    expect(disclosures.YOUR_DATA_AI).toContain("A tool sends nothing until you press Ask Amr.");
    // Both room notices say the host may send answers, without names, for a summary.
    for (const text of [
      disclosures.VISITOR_ROOM_CONSENT_TEXT,
      disclosures.VOTE_ROOM_CONSENT_TEXT,
    ]) {
      expect(text).toContain(
        "The host may send the room's answers, without names, to an AI service for a summary."
      );
    }
    // Every room notice says a reaction can be traced to its sender, just
    // before the closing line.
    for (const text of [
      disclosures.VISITOR_ROOM_CONSENT_TEXT,
      disclosures.VOTE_ROOM_CONSENT_TEXT,
      disclosures.WALL_ROOM_CONSENT_TEXT,
    ]) {
      expect(text).toContain(
        "Emoji reactions carry your room id, so others in the room could tell who sent one. " +
          "Share the link only with your team."
      );
    }
  });

  it("is the voice notice before a visitor's first dictation, which the group reads as its description", () => {
    render(<VoiceNotice onChoose={() => {}} />);
    const group = screen.getByRole("group", { name: "Use your voice?" });
    expect(group).toHaveAccessibleDescription(disclosures.VOICE_INPUT_DISCLOSURE);
    expect(group.textContent).toContain(disclosures.VOICE_INPUT_DISCLOSURE);
    // What may leave, and to whom; and what this site never gets.
    expect(disclosures.VOICE_INPUT_DISCLOSURE).toContain(
      "may send the sound of your voice to the company that makes it"
    );
    expect(disclosures.VOICE_INPUT_DISCLOSURE).toContain("This site never gets the sound");
    // The narrator's words, never Amr's own.
    expect(disclosures.VOICE_INPUT_DISCLOSURE).not.toMatch(/\b(I|me|my)\b/);
  });

  it("is the count note under the comics and kudos pages, and under a weekly story", () => {
    const { container, rerender } = render(<CountDisclosure />);
    expect(container.textContent).toBe(disclosures.COUNT_DISCLOSURE);
    rerender(<CountDisclosure story />);
    expect(container.textContent).toBe(disclosures.STORY_COUNT_DISCLOSURE);
    expect(disclosures.COUNT_DISCLOSURE).toContain("no cookies and no IP address");
    expect(disclosures.STORY_COUNT_DISCLOSURE).toContain(
      "no cookies, no account and no IP address"
    );
    // A story no longer asks for a guess, so the note doesn't claim one is kept.
    expect(disclosures.STORY_COUNT_DISCLOSURE).not.toMatch(/guess/i);
    expect(disclosures.STORY_COUNT_DISCLOSURE).toContain("What you've read and loved stays");
  });

  it("is the notice at the top of the estimator's page, with the facilitator's name in it", () => {
    expect(disclosures.ASYNC_ESTIMATE_NOTICE).toBe(
      "Made in Planning Poker by {name}. Nothing you pick leaves this page until you copy or share your reply. If you send it, {name}'s toolkit keeps your name and notes until the round closes, or until {name} next opens it more than 14 days after it's due (or made, if it has no due day). Your cards stay, without your name."
    );
    expect(estimatorNotice("Lee")).toBe(
      disclosures.ASYNC_ESTIMATE_NOTICE.split("{name}").join("Lee")
    );
    expect(estimatorNotice(undefined)).toContain("If you send it, the facilitator's toolkit keeps");
  });

  it("opens the note under AI settings", () => {
    act(() => {
      useLlmUiStore.setState({ settingsOpen: true });
    });
    render(<LlmSettingsDialog />);
    const note = screen.getByText((_, el) =>
      Boolean(el?.tagName === "P" && el.textContent?.startsWith(disclosures.OWN_KEY_DISCLOSURE))
    );
    expect(note.textContent).toBe(
      `${disclosures.OWN_KEY_DISCLOSURE} Any browser extension or XSS in this app could read your key. Use session mode for the strongest default.`
    );
    act(() => {
      useLlmUiStore.setState({ settingsOpen: false });
    });
  });

  it("is plain: whole sentences, and no dash standing in for a comma", () => {
    const texts = Object.entries(disclosures).flatMap(([name, value]) =>
      typeof value === "string"
        ? [[name, value] as const]
        : Array.isArray(value)
          ? value.map((line: string, i: number) => [`${name}[${i}]`, line] as const)
          : value && typeof value === "object"
            ? // A leaf's owner-aware pair or set of lines, each a sentence of its own.
              Object.entries(value as Record<string, string>).map(
                ([key, line]) => [`${name}.${key}`, line] as const
              )
            : []
    );
    expect(texts.length).toBeGreaterThanOrEqual(15);
    for (const [name, text] of texts) {
      expect(text, name).not.toMatch(/[—–]/);
      // A line may open on the name its page puts in ("{subject} asked for …").
      expect(text, name).toMatch(/^([A-Z]|\{[a-z]+\} )/);
      // The one text that stops short of its full stop is the dialog's opening
      // claim, which the dialog finishes in two ways.
      if (name !== "YOUR_DATA_SAVED_HERE") expect(text, name).toMatch(/\.$/);
    }
  });
});

/**
 * The tools plan's phase 3 lines, one leaf module per tool or family, each
 * re-exported here for the privacy page. Listed by name: a chain may append a
 * constant to its own leaf later, and only the lead re-exports it, so this
 * never asserts that every export of a leaf is re-exported.
 */
const LEAVES: Record<string, { module: Record<string, unknown>; names: readonly string[] }> = {
  quiz: {
    module: quizLeaf,
    names: [
      "QUIZ_ROOM_CONSENT_TEXT",
      "QUIZ_ROOM_CHECKBOX",
      "QUIZ_DRAFT_AI_SENDS",
      "GUESS_FACT_LINE",
    ],
  },
  assessment: {
    module: assessmentLeaf,
    names: [
      "ASSESSMENT_AI_SENDS",
      "PASS_DEVICE_NOTE",
      "passDeviceNote",
      "ASSESSMENT_SENSITIVE_HOST_NOTE",
      "SELF_CHECK_SAVED_VISITOR",
      "SELF_CHECK_SAVED_OWNER",
      "TEAM_ASSESSMENT_HONESTY_LINE",
      "teamAssessmentRoomNote",
      "TEAM_ASSESSMENT_STAKEHOLDER_NOTE",
      "CONFLICT_CHECK_NOTE",
    ],
  },
  coaching: {
    module: coachingLeaf,
    names: [
      "COACHING_RECORDS_NOTICE",
      "COACHING_TALK_NOTICE",
      "COACH_TALK_AI_LINE",
      "PRACTICE_AI_LINE",
      "COACH_SELF_ONLY_LINE",
      "COACHING_SUPPORT_LINE",
      "STANCE_ROUND_LINE",
      "COACHING_AI_PAUSED_LINE",
      "PRACTICE_AI_PAUSED_LINE",
    ],
  },
  feedback: {
    module: feedbackLeaf,
    names: [
      "FEEDBACK_NOTES_SAVED_VISITOR",
      "FEEDBACK_NOTES_SAVED_OWNER",
      "FEEDBACK_REWRITE_AI_SENDS",
      "FEEDBACK_ROUNDS_LINE",
      "FEEDBACK_COLLEAGUE_TICK",
      "FEEDBACK_COLLEAGUE_HELP",
      "FEEDBACK_HOSTING_LINE",
      "FEEDBACK_ANSWER_TOO_LINE",
      "FEEDBACK_PAPER_LINE",
      "FEEDBACK_TITLE_LINE",
      "FEEDBACK_SETUP_LINES",
    ],
  },
  know: {
    module: knowLeaf,
    names: [
      "KNOW_KEPT_TEXT_VISITOR",
      "KNOW_KEPT_TEXT_OWNER",
      "KNOW_REMOVE_TEXT_VISITOR",
      "KNOW_REMOVE_TEXT_OWNER",
      "KNOW_REMOVE_ALL_TEXT_VISITOR",
      "KNOW_REMOVE_ALL_TEXT_OWNER",
      "KNOW_FILL_NOTICE",
      "KNOW_REPLY_WARNING",
      "KNOW_JOHARI_PASS_NOTE",
      "KNOW_JOHARI_PAPER_NOTE",
      "KNOW_GAME_LIVE_NOTE",
      "KNOW_EXPORT_NOTE",
      "KNOW_FILL_LINK_LINE",
      "KNOW_FILL_KEPT_LINE",
      "KNOW_ADD_HINT",
      "KNOW_PROMPTS_AI_SENDS",
    ],
  },
  learning: {
    module: learningLeaf,
    names: [
      "PATTERN_MATCH_AI_SENDS",
      "SCRUM_GUIDE_SAVED_LINE",
      "QUIZ_SAVED_LINE",
      "QUIZ_LIVE_NAMES_LINE",
      "SM_GROWTH_SAVED_LINE",
      "QUIZ_SCREEN_TEAMS_LINE",
    ],
  },
  training: {
    module: trainingLeaf,
    names: ["TRAINING_OUTLINE_AI_LINE", "TRAINING_MODULE_AI_LINE"],
  },
  community: {
    module: communityLeaf,
    names: ["COMMUNITY_CHARTER_AI_LINE", "COMMUNITY_TOPICS_AI_LINE", "COMMUNITY_PULSE_LINE"],
  },
  hiring: {
    module: hiringLeaf,
    names: [
      "HIRING_CANDIDATES_NOTICE",
      "HIRING_CHECK_LIMITS_LINE",
      "HIRING_FAIRNESS_NOTE",
      "HIRING_PRACTICE_LINE",
      "HIRING_QUESTIONS_AI_LINE",
      "HIRING_REVIEW_AI_LINE",
      "HIRING_CLOSE_OFFER_LINE",
      "HIRING_REMOVED_ROLE_LINE",
      "HIRING_REMOVE_PLAN_LINE",
    ],
  },
  "management-kit": {
    module: managementKitLeaf,
    names: [
      "AREAS_AI_LINE",
      "BEHAVIOURS_AI_LINE",
      "MERIT_POOL_NOTE",
      "MERIT_SLIPS_NOTE",
      "MERIT_WRITERS_NOTE",
      "PERSON_SORT_NOTE",
      "TEAM_VALUES_KICKOFF_NOTE",
      "VALUES_SORT_NOTE",
    ],
  },
  workshop: {
    module: workshopLeaf,
    names: [
      "LS_INVITE_AI_SENDS",
      "LS_REFRAME_AI_SENDS",
      "OPEN_SPACE_BOARD_KEEPS",
      "OPEN_SPACE_BOARD_NOTE",
      "OPEN_SPACE_AI_SENDS",
      "LOOK_BACK_AI_SENDS",
      "QV_OWN_PICTURE_NOTE",
      "QV_OWN_PICTURE_PHONE",
      "QV_OWN_PICTURE_AGAIN",
      "QV_OWN_PICTURE_ADDED",
      "OPEN_SPACE_GOING_NOTE",
      "STAR_ROOM_NOTE",
      "PRODUCT_GAME_ROOM_NOTE",
      "LS_INVITE_NOT_SAVED",
      "LS_RUN_INVITE_AI_SENDS",
    ],
  },
  icebreaker: {
    module: icebreakerLeaf,
    names: [
      "ICEBREAKER_BINGO_NOTICE",
      "ICEBREAKER_CLUES_NOTICE",
      "ICEBREAKER_AI_LINE",
      "GAME_TAB_ONLY_LINE",
      "PLAY_LINK_LINE",
      "ICEBREAKER_SAVED_LINE",
      "TWO_TRUTHS_PRIVATE_LINE",
      "TWO_TRUTHS_LIVE_LINE",
    ],
  },
  "flow-games": { module: flowGamesLeaf, names: ["FLOW_GAMES_AI_LINE"] },
  org: {
    module: orgLeaf,
    names: [
      "TEAM_TYPES_AI_SENDS",
      "RETEAMING_AI_SENDS",
      "MEDDLERS_AI_SENDS",
      "MEDDLERS_LABELS_NOTE",
      "MEDDLERS_ROOM_NOTE",
      "ADKAR_AI_SENDS",
      "ADKAR_CURVE_ROOM_NOTE",
      "OVERALL_RETRO_AI_SENDS",
      "OVERALL_RETRO_AI_ROOM_OWNER",
      "OVERALL_RETRO_ROOM_NOTE",
      "TOP_ITEMS_ROOM_NOTE",
      "REFINEMENT_TEAMS_AI_SENDS",
      "KUDOS_SCREEN_NOTE",
      "KUDOS_SCREEN_ASK",
      "KUDOS_SCREEN_EXAMPLES",
    ],
  },
};

const PHASE3_TEXTS = Object.values(LEAVES).flatMap(({ module, names }) =>
  names.flatMap((name) => {
    const value = module[name];
    if (typeof value === "string") return [[name, value] as const];
    if (typeof value === "function")
      return [[name, String((value as (n: number) => string)(5))] as const];
    return Object.entries(value as Record<string, string>).map(
      ([key, line]) => [`${name}.${key}`, line] as const
    );
  })
);

describe("the tools plan's phase 3 notices", () => {
  it("are fourteen leaf modules with no imports, each open to a chain's appended line", () => {
    expect(Object.keys(LEAVES)).toHaveLength(14);
    for (const leaf of Object.keys(LEAVES)) {
      const src = readFileSync(join(process.cwd(), `src/lib/site/${leaf}-disclosure.ts`), "utf8");
      expect(src, leaf).not.toMatch(/^\s*import\s/m);
      expect(src.trimEnd(), leaf).toMatch(
        /\/\/ Chains append their own constants below this line\.$/
      );
    }
  });

  it("are each re-exported here by name, as their leaf has them", () => {
    const all = disclosures as unknown as Record<string, unknown>;
    for (const [leaf, { module, names }] of Object.entries(LEAVES)) {
      for (const name of names) {
        expect(module[name], `${leaf}: ${name}`).toBeDefined();
        expect(all[name], `${leaf}: ${name}`).toBe(module[name]);
      }
    }
  });

  it("are whole sentences, with no dash standing in for a comma", () => {
    expect(PHASE3_TEXTS.length).toBeGreaterThan(90);
    for (const [name, text] of PHASE3_TEXTS) {
      expect(text, name).not.toMatch(/[—–]| - /);
      expect(text, name).toMatch(/^([A-Z]|\{[a-z]+\} )/);
      expect(text, name).toMatch(/\.$/);
    }
  });

  it("word the saving lines for each reader: a visitor's browser only, the owner's account too", () => {
    const pairs = [
      [assessmentLeaf.SELF_CHECK_SAVED_VISITOR, assessmentLeaf.SELF_CHECK_SAVED_OWNER],
      [feedbackLeaf.FEEDBACK_NOTES_SAVED_VISITOR, feedbackLeaf.FEEDBACK_NOTES_SAVED_OWNER],
      [knowLeaf.KNOW_KEPT_TEXT_VISITOR, knowLeaf.KNOW_KEPT_TEXT_OWNER],
      [learningLeaf.SCRUM_GUIDE_SAVED_LINE.visitor, learningLeaf.SCRUM_GUIDE_SAVED_LINE.owner],
      [learningLeaf.QUIZ_SAVED_LINE.visitor, learningLeaf.QUIZ_SAVED_LINE.owner],
      [learningLeaf.SM_GROWTH_SAVED_LINE.visitor, learningLeaf.SM_GROWTH_SAVED_LINE.owner],
      [icebreakerLeaf.ICEBREAKER_SAVED_LINE.visitor, icebreakerLeaf.ICEBREAKER_SAVED_LINE.owner],
    ] as const;
    for (const [visitor, owner] of pairs) {
      expect(visitor).toContain("saved in this browser only");
      expect(visitor).not.toMatch(/sync|account/);
      expect(owner).toContain("saved in this browser and synced to your own account");
    }
    expect(assessmentLeaf.SELF_CHECK_SAVED_OWNER).toBe(
      "Your answers are saved in this browser and synced to your own account."
    );
    expect(knowLeaf.KNOW_REMOVE_TEXT_VISITOR).not.toMatch(/account/);
    expect(knowLeaf.KNOW_REMOVE_TEXT_OWNER).toContain(
      "from this browser and, when it next syncs, from your account"
    );
    // The Hiring Kit's candidates sync like every tool store (D13's default).
    expect(hiringLeaf.HIRING_CANDIDATES_NOTICE).toContain(
      "signed in, they also sync to your own account"
    );
    expect(hiringLeaf.HIRING_CANDIDATES_NOTICE).toContain(
      "more than 90 days after their last change"
    );
  });

  it("say what each Ask Amr button sends", () => {
    const aiLines = PHASE3_TEXTS.filter(
      ([name]) => /AI_(SENDS|LINE)$/.test(name) && name !== "COACHING_AI_PAUSED_LINE"
    );
    expect(aiLines.length).toBeGreaterThanOrEqual(20);
    for (const [name, text] of aiLines) expect(text, name).toMatch(/\b[Ss]ends?\b/);
    // Most name the AI service; the Management Kit's two say Ask Amr sends.
    for (const [name, text] of aiLines) {
      if (!/^(AREAS|BEHAVIOURS)_AI_LINE$/.test(name)) expect(text, name).toMatch(/AI service/);
    }
    // The quiz room's own text says nothing anyone sends there reaches AI.
    expect(quizLeaf.QUIZ_ROOM_CONSENT_TEXT).toContain(
      "Nothing anyone sends in the room goes to an AI service."
    );
    expect(quizLeaf.QUIZ_DRAFT_AI_SENDS).toBe(
      "Sends the topic and the questions already in this quiz to the AI service."
    );
    expect(quizLeaf.GUESS_FACT_LINE).toBe("Only add a fact its owner gave you for this game.");
  });

  it("put the page's numbers and names where the placeholders are", () => {
    expect(assessmentLeaf.passDeviceNote(5)).toContain("Results show once 5 people have answered");
    expect(assessmentLeaf.passDeviceNote(5)).not.toContain("{minN}");
    expect(assessmentLeaf.teamAssessmentRoomNote(3)).toBe(
      "On phones, nobody sees what anyone answered, only who has. Results wait for 3 answers, and if everyone gives the same answer, the totals show it. Only the totals are saved."
    );
    expect(knowLeaf.KNOW_FILL_NOTICE.startsWith("Made in Know Each Other by {name}.")).toBe(true);
    // Feedback about one person waits for five, as its floor does.
    expect(feedbackLeaf.FEEDBACK_SETUP_LINES.askAtLeast).toContain("Ask at least 5 people");
    expect(Object.isFrozen(feedbackLeaf.FEEDBACK_SETUP_LINES)).toBe(true);
    expect(Object.keys(feedbackLeaf.FEEDBACK_SETUP_LINES)).toHaveLength(7);
  });
});
