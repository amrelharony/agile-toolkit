/**
 * Feedback Studio's writing models, the composer's catalog: Situation,
 * behaviour, impact (SBI), COIN and a Feedback Wrap, each a few parts in
 * order, with a label, a prompt and a short "e.g." hint for something to
 * keep doing and for something to change. Every label, prompt and hint is
 * our own words; the names and credit lines follow Decisions D4 and D5.
 *
 * Pure and server-safe: the rewrite task's prompt reads the labels and
 * prompts here by part id, so the browser sends only ids and text. The
 * one import is the Management 3.0 credit line, which imports a type only.
 */

import { practiceCredit } from "@/lib/management-kit/credit";
import type { SectionCredit } from "@/lib/sectioned/model";

export const FEEDBACK_MODELS = ["sbi", "coin", "wrap"] as const;
export type FeedbackModel = (typeof FEEDBACK_MODELS)[number];

/** Something to keep doing, or something to change: the hints and one check differ by kind. */
export const FEEDBACK_KINDS = ["keep", "change"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_KIND_LABELS: Readonly<Record<FeedbackKind, string>> = {
  keep: "Something to keep doing",
  change: "Something to change",
};

/** The tones a rewrite can take. */
export const FEEDBACK_TONES = ["plain", "warm", "direct"] as const;
export type FeedbackTone = (typeof FEEDBACK_TONES)[number];

export const FEEDBACK_TONE_LABELS: Readonly<Record<FeedbackTone, string>> = {
  plain: "Plainer",
  warm: "Warmer",
  direct: "More direct",
};

/** A part's text, in characters. */
export const FEEDBACK_PART_MAX = 500;
/** Who a note is for, in characters. */
export const FEEDBACK_FOR_MAX = 120;
/** Notes kept. */
export const FEEDBACK_NOTES_MAX = 40;
/** Words before "Shorter lands better". */
export const FEEDBACK_WORDS_MAX = 120;
/** A part id's length (the rewrite task's cap). */
export const FEEDBACK_PART_ID_MAX = 24;
/** The most parts a model has. */
export const FEEDBACK_PARTS_MAX = 5;

/** Which of the checks a part takes. */
export type FeedbackPartCheck = "behaviour" | "impact" | null;

export interface FeedbackPartDef {
  /** Stable, at most FEEDBACK_PART_ID_MAX characters. */
  id: string;
  label: string;
  /** What goes in the box. */
  prompt: string;
  required: boolean;
  /** Short examples, each starting "e.g.". */
  hints: Readonly<Record<FeedbackKind, string>>;
  /** "behaviour": what was seen, checked for judgements; "impact": checked for who it touched. */
  check: FeedbackPartCheck;
  /**
   * The part may be a question (the closing ask): tidied with a "?" when it
   * opens like one. Every other part ends with a full stop, so "when we
   * demoed…" or "Will spoke over…" never turns into a question.
   */
  question?: true;
}

export interface FeedbackModelDef {
  id: FeedbackModel;
  /** The name on its card and in the export. */
  name: string;
  /** The short form a list row shows. */
  short: string;
  useWhen: string;
  parts: readonly FeedbackPartDef[];
  /** Shown as plain text where the owner hasn't cleared otherwise (D5). */
  credit?: SectionCredit;
}

/** "Feedback Wrap", its name as Decision D4 ships it; a fallback rename changes this one line. */
export const FEEDBACK_WRAP_NAME = "Feedback Wrap";

/** Said once beside the Feedback Wrap's credit (Decision D5's once-a-page line, in this tool's words). */
export const FEEDBACK_WRAP_INDEPENDENT =
  "Feedback Studio is independent and not endorsed by Management 3.0. Its words are our own.";

export const FEEDBACK_MODEL_DEFS: Readonly<Record<FeedbackModel, FeedbackModelDef>> = {
  sbi: {
    id: "sbi",
    name: "Situation, behaviour, impact",
    short: "SBI",
    useWhen: "Quick spoken feedback on one moment.",
    credit: {
      text: "The Situation-Behaviour-Impact model was developed by the Center for Creative Leadership.",
    },
    parts: [
      {
        id: "situation",
        label: "Situation",
        prompt: "When and where it happened",
        required: true,
        hints: {
          keep: "e.g. In Tuesday's sprint review",
          change: "e.g. In this morning's standup",
        },
        check: null,
      },
      {
        id: "behaviour",
        label: "What they did",
        prompt: "What you saw or heard, as a camera would record it",
        required: true,
        hints: {
          keep: "e.g. you showed the demo step by step",
          change: "e.g. you spoke over Priya twice",
        },
        check: "behaviour",
      },
      {
        id: "impact",
        label: "Impact",
        prompt: "What it did to you, the team or the work",
        required: true,
        hints: {
          keep: "e.g. the stakeholders asked us sharper questions",
          change: "e.g. she stopped her update, and we missed her blocker",
        },
        check: "impact",
      },
      {
        id: "next",
        label: "Then ask",
        prompt: "A question that opens the talk",
        required: false,
        hints: {
          keep: "e.g. Could you show the team how you prepared?",
          change: "e.g. How did that meeting feel from your side?",
        },
        check: null,
        question: true,
      },
    ],
  },
  coin: {
    id: "coin",
    name: "COIN",
    short: "COIN",
    useWhen: "A planned talk about a pattern, ending in an agreed step.",
    parts: [
      {
        id: "context",
        label: "Context",
        prompt: "Why you're raising it, and when",
        required: true,
        hints: {
          keep: "e.g. I wanted to say this before the sprint ends",
          change: "e.g. I'd like to talk about our last three releases",
        },
        check: null,
      },
      {
        id: "observation",
        label: "Observation",
        prompt: "The facts: what you saw, heard or measured",
        required: true,
        hints: {
          keep: "e.g. you paired with the new joiner every afternoon this week",
          change: "e.g. the release notes went out after the release three times",
        },
        check: "behaviour",
      },
      {
        id: "impact",
        label: "Impact",
        prompt: "What it changed for people or the work",
        required: true,
        hints: {
          keep: "e.g. she shipped her first story to our users on day four",
          change: "e.g. support heard about changes from customers first",
        },
        check: "impact",
      },
      {
        id: "next",
        label: "Next steps",
        prompt: "What you'd like to happen, or a question to agree it together",
        required: true,
        hints: {
          keep: "e.g. Could you run the pairing for the next joiner too?",
          change: "e.g. Could we agree the notes go out before the release?",
        },
        check: null,
        question: true,
      },
    ],
  },
  wrap: {
    id: "wrap",
    name: FEEDBACK_WRAP_NAME,
    short: FEEDBACK_WRAP_NAME,
    useWhen: "Written feedback, when you can't talk face to face.",
    credit: practiceCredit(FEEDBACK_WRAP_NAME),
    parts: [
      {
        id: "context",
        label: "Your context",
        prompt: "Where you're writing from: your role and how much you saw",
        required: true,
        hints: {
          keep: "e.g. I'm the PO and saw two of your demos",
          change: "e.g. I lead the team and read the last few code reviews",
        },
        check: null,
      },
      {
        id: "seen",
        label: "What you noticed",
        prompt: "Two or three things you saw, as facts",
        required: true,
        hints: {
          keep: "e.g. you answered each question in the thread within a day",
          change: "e.g. three reviews this sprint had a one-word comment",
        },
        check: "behaviour",
      },
      {
        id: "felt",
        label: "How it felt",
        prompt: "Your feelings, as your own: “I felt…”",
        required: true,
        hints: {
          keep: "e.g. I felt confident sending the release out",
          change: "e.g. I felt unsure whether the changes were checked",
        },
        check: null,
      },
      {
        id: "matters",
        label: "What matters most",
        prompt: "Which counts most, and why",
        required: true,
        hints: {
          keep: "e.g. the quick answers, because they keep the work moving",
          change: "e.g. the reviews, because they're how we catch bugs early",
        },
        check: null,
      },
      {
        id: "next",
        label: "A suggestion or question",
        prompt: "One thing to try, or a question back",
        required: true,
        hints: {
          keep: "e.g. Would you share how you keep on top of the thread?",
          change: "e.g. Could each review name one thing you checked?",
        },
        check: null,
        question: true,
      },
    ],
  },
};

/** Whether `v` is one of the models. */
export function isFeedbackModel(v: unknown): v is FeedbackModel {
  return typeof v === "string" && (FEEDBACK_MODELS as readonly string[]).includes(v);
}

/** Whether `v` is one of the kinds. */
export function isFeedbackKind(v: unknown): v is FeedbackKind {
  return typeof v === "string" && (FEEDBACK_KINDS as readonly string[]).includes(v);
}

/** Whether `v` is one of the tones. */
export function isFeedbackTone(v: unknown): v is FeedbackTone {
  return typeof v === "string" && (FEEDBACK_TONES as readonly string[]).includes(v);
}

/** A model's part by id, or undefined. */
export function feedbackPart(model: FeedbackModel, partId: string): FeedbackPartDef | undefined {
  return FEEDBACK_MODEL_DEFS[model].parts.find((p) => p.id === partId);
}
