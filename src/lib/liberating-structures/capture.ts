/**
 * What a workshop run keeps (P3.8 a2): for each of the 16 formats whose
 * card says a run keeps the room's results (`capture` in the catalog), the
 * sections a run holds, on the sectioned kit (lib/sectioned). A section
 * names what its lines are, how many it takes, whether a line has an
 * owner, the marks a line can carry (votes, a strength, a Now/How/Wow
 * colour, effort and impact), where a line can be sent, which live rooms
 * can fill it, and which section its lines answer.
 *
 * Every label, prompt and hint here is in our own words. A format takes
 * its name, its "when to use it" line, its time and its credit from the
 * catalog, so the run and the card never disagree.
 *
 * Loaded with the run panel, the run verbs and the next steps, never with
 * the catalog: the page's first load doesn't carry it. Pure and
 * server-safe: no store, no React, no zod.
 */

import type { SectionDef, SectionFormat } from "@/lib/sectioned/model";
import type { HandoffRouteId, WorkshopColour, WorkshopRunItem } from "@/lib/stores/workspace-types";
import { LS_CATALOG, lsStructure } from "./catalog";

/** What a line can be marked with. */
export type LsMark = "votes" | "strength" | "colour" | "effort-impact";

/** The live rooms that can fill a section: the wall collects lines, the others vote on them. */
export type LsRoom = "collect" | "dots" | "colour" | "strength" | "rating";
export type LsVoteRoom = Exclude<LsRoom, "collect">;

/** One line a run starts with and nobody can delete (STAR's four qualities). */
export interface LsFixedLine {
  id: string;
  text: string;
}

export interface LsCaptureSectionDef extends SectionDef {
  /** The lines have an owner (from the team list). A section with an owner never collects from the room. */
  owner?: true;
  /** The marks a line here can carry. */
  marks?: readonly LsMark[];
  /** What the votes box is called here ("Score" for 25/10); default "Votes". */
  votesLabel?: string;
  /** Where a line here can be sent. */
  routes?: readonly HandoffRouteId[];
  /** How-Now-Wow: the routes a line takes by its colour (a line with another colour, or none, takes none). */
  colourRoutes?: Partial<Record<WorkshopColour, readonly HandoffRouteId[]>>;
  /** The live rooms that can fill or mark this section. */
  rooms?: readonly LsRoom[];
  /** A dots room: how many dots each person spreads. */
  dots?: number;
  /** The id of the section whose lines a line here answers. */
  covers?: string;
  /** What a line's answer is called ("Reframes"), beside the line it answers. */
  coversLabel?: string;
  /** Lines the run starts with and nobody can delete; the section holds only these. */
  fixed?: readonly LsFixedLine[];
}

/** A run's format: the kit's, plus a note the run shows under its title. */
export interface LsCaptureFormat extends SectionFormat<LsCaptureSectionDef> {
  note?: string;
}

/* ── The sections, by structure ───────────────────────────────────── */

const LDJ_ID = "ws-lightning-decision-jam";
export const HOW_NOW_WOW_ID = "ws-how-now-wow";
export const FORCE_FIELD_ID = "ws-force-field";
export const STAR_ID = "ls-star";

/** STAR's four qualities, as its ratings start. */
export const STAR_QUALITIES: readonly LsFixedLine[] = [
  { id: "star-difference", text: "Enough difference between us" },
  { id: "star-listening", text: "Listening to each other" },
  { id: "star-action", text: "Chances to act together" },
  { id: "star-reason", text: "A reason to work together" },
];

/** A list section: required is false unless said. */
const list = (
  id: string,
  label: string,
  max: number,
  prompt: string,
  extra: Partial<LsCaptureSectionDef> = {}
): LsCaptureSectionDef => ({ id, label, prompt, kind: "list", max, required: false, ...extra });

const single = (
  id: string,
  label: string,
  prompt: string,
  extra: Partial<LsCaptureSectionDef> = {}
): LsCaptureSectionDef => ({
  id,
  label,
  prompt,
  kind: "single",
  max: 1,
  required: false,
  ...extra,
});

const SECTIONS: Readonly<Record<string, readonly LsCaptureSectionDef[]>> = {
  "ls-1-2-4-all": [
    list(
      "ideas",
      "Ideas we heard",
      30,
      "What the groups of four and the whole room came up with, one idea to a line.",
      { required: true, rooms: ["collect"], routes: ["backlog-story", "retro-action"] }
    ),
  ],
  "ls-25-10": [
    list("top", "Top ideas", 10, "The ideas with the highest scores, with each one's total.", {
      required: true,
      hint: "Score the ideas with the Audience Wall's 25/10 kind, then type each total here.",
      marks: ["votes"],
      votesLabel: "Score",
      routes: ["backlog-story"],
    }),
  ],
  "ls-dad": [
    list("steps", "Next steps", 12, "What we'll try, and who takes each step.", {
      required: true,
      owner: true,
      routes: ["retro-action"],
    }),
  ],
  "ls-triz": [
    list(
      "stop",
      "What we'll stop",
      12,
      "The things we do now that lead to the worst result, and who stops each one.",
      { required: true, owner: true, routes: ["retro-action"] }
    ),
  ],
  "ls-15-percent": [
    list(
      "steps",
      "My first steps",
      30,
      "What each person can do on their own next week, with no one's permission and no budget.",
      { required: true, owner: true, routes: ["retro-action"] }
    ),
  ],
  "ls-min-specs": [
    list("must", "Must do", 12, "The few rules we can't do without to reach our purpose.", {
      required: true,
      hint: "Write each as a rule, such as “Always review before merging”.",
      rooms: ["collect"],
      routes: ["agreement-rule"],
    }),
    list("never", "Must never do", 12, "The few things that would stop us reaching it.", {
      hint: "Write each as a rule, such as “Never ship on a Friday”.",
      rooms: ["collect"],
      routes: ["agreement-rule"],
    }),
  ],
  "ls-what-so-what": [
    list("what", "What happened", 30, "The facts people noticed, before anyone judges them.", {
      required: true,
      rooms: ["collect"],
    }),
    list("so-what", "So what", 20, "What the facts mean: the patterns, and why they matter."),
    list("now-what", "Now what", 12, "What we'll do about it, and who does each.", {
      owner: true,
      routes: ["retro-action"],
    }),
  ],
  "ls-wicked-questions": [
    list(
      "questions",
      "Our wicked questions",
      12,
      "Questions that hold two things we need at once: “How can we … while we also …?”",
      { required: true, rooms: ["collect"], routes: ["retro-topic"] }
    ),
  ],
  "ls-critical-uncertainties": [
    list(
      "axes",
      "The two uncertainties",
      2,
      "The two things we can't predict that would change the most.",
      { required: true }
    ),
    list(
      "futures",
      "Possible futures",
      4,
      "A short name for each future where the two uncertainties meet."
    ),
    list(
      "moves",
      "Moves for any future",
      12,
      "What we can do now that helps whichever future comes.",
      { routes: ["backlog-story"] }
    ),
  ],
  "ls-appreciative-interviews": [
    list(
      "conditions",
      "What made it work",
      20,
      "The conditions behind the success stories the pairs told each other.",
      { required: true, rooms: ["collect"] }
    ),
    list(
      "recreate",
      "How we'll make it happen again",
      5,
      "What we'll do to bring those conditions about more often, and who does it.",
      { owner: true, routes: ["retro-action"] }
    ),
  ],
  "ls-purpose-to-practice": [
    single("purpose", "Purpose", "Why the work matters, in one sentence.", { required: true }),
    list("principles", "Principles", 8, "The rules we'll hold to while we do the work.", {
      routes: ["agreement-rule"],
    }),
    list("who", "Who takes part", 20, "Who needs to be involved, inside and outside the team."),
    list("how", "How we'll organise", 12, "How the work is shared out, and how we'll meet."),
    list("do", "What we'll do", 12, "The first things to do, and who does each.", {
      owner: true,
      routes: ["backlog-story"],
    }),
  ],
  [STAR_ID]: [
    list(
      "ratings",
      "How we rate ourselves",
      4,
      "Rate each quality from 1 (weak) to 5 (strong), or vote on them in the room.",
      { required: true, marks: ["strength"], rooms: ["rating"], fixed: STAR_QUALITIES }
    ),
    list(
      "work-on",
      "What we'll work on",
      5,
      "A step or two to strengthen the weakest quality, and who takes each.",
      { owner: true, routes: ["retro-action"] }
    ),
  ],
  [LDJ_ID]: [
    list("well", "What's going well", 20, "What's working, one point to a line.", {
      required: true,
      rooms: ["collect"],
    }),
    list("problems", "Problems", 30, "What gets in the way, one problem to a line.", {
      rooms: ["collect", "dots"],
      dots: 3,
      marks: ["votes"],
    }),
    list(
      "hmw",
      "How might we",
      6,
      "The top problems turned into questions that start “How might we…”.",
      { covers: "problems", coversLabel: "Reframes" }
    ),
    list("ideas", "Ideas", 30, "Ideas for the questions, one to a line.", {
      rooms: ["collect", "dots"],
      dots: 6,
      marks: ["votes", "effort-impact"],
    }),
    list("steps", "First steps", 12, "A first step for each idea worth trying, and who takes it.", {
      owner: true,
      covers: "ideas",
      coversLabel: "For the idea",
      routes: ["retro-action", "backlog-story"],
    }),
  ],
  [HOW_NOW_WOW_ID]: [
    list("ideas", "Ideas", 30, "The ideas to sort, one to a line. Mark each Now, How or Wow.", {
      required: true,
      hint: "Now: familiar and easy to do. How: bold, but out of reach for now. Wow: bold and doable.",
      rooms: ["collect", "colour"],
      marks: ["colour"],
      routes: ["backlog-story", "hypothesis"],
      colourRoutes: { now: ["backlog-story"], wow: ["hypothesis"] },
    }),
  ],
  "ws-sparring": [
    list("works", "What works", 20, "What's working in the piece as it stands.", {
      required: true,
      rooms: ["collect"],
    }),
    list("change", "What to change", 20, "What would make it better.", { rooms: ["collect"] }),
    list("cut", "What to cut", 20, "What the piece could do without.", { rooms: ["collect"] }),
    list("wonder", "What we wonder about", 20, "Questions the piece leaves open.", {
      rooms: ["collect"],
    }),
    list("next", "Next steps", 5, "What the author will do next."),
  ],
  [FORCE_FIELD_ID]: [
    single("change", "The change", "The change we want, in one line.", { required: true }),
    list(
      "push",
      "Pushing for it",
      15,
      "What helps the change happen. Rate each from 1 (weak) to 5 (strong).",
      { marks: ["strength"], rooms: ["strength"] }
    ),
    list(
      "hold",
      "Holding it back",
      15,
      "What works against it. Rate each from 1 (weak) to 5 (strong).",
      { marks: ["strength"], rooms: ["strength"] }
    ),
    list(
      "do",
      "What we'll do",
      10,
      "Steps to weaken the strongest forces holding it back, and who takes each.",
      { owner: true, covers: "hold", coversLabel: "Weakens", routes: ["retro-action"] }
    ),
  ],
};

/** Notes a run shows under its title, where a format needs one. */
const NOTES: Readonly<Record<string, string>> = {
  "ws-sparring": "The feedback stays in this run: nothing is sent on from it.",
};

/** Each capture format, by structure id, in the catalog's order. */
export const LS_CAPTURE: Readonly<Record<string, LsCaptureFormat>> = Object.fromEntries(
  LS_CATALOG.filter((s) => s.capture === true && SECTIONS[s.id]).map((s) => {
    const sections = SECTIONS[s.id];
    const format: LsCaptureFormat = {
      id: s.id,
      name: s.name,
      useWhen: s.purpose,
      time: s.timing,
      lead: sections[0].id,
      credit: s.credit,
      sections,
      ...(NOTES[s.id] ? { note: NOTES[s.id] } : {}),
    };
    return [s.id, format] as const;
  })
);

/** The format a run of `structureId` keeps, or undefined when it keeps none. */
export function captureFormat(structureId: string | null | undefined): LsCaptureFormat | undefined {
  if (!structureId || !Object.prototype.hasOwnProperty.call(LS_CAPTURE, structureId)) {
    return undefined;
  }
  return lsStructure(structureId) ? LS_CAPTURE[structureId] : undefined;
}

/** A section of a format by id. */
export function captureSection(
  format: LsCaptureFormat,
  sectionId: string
): LsCaptureSectionDef | undefined {
  return format.sections.find((d) => d.id === sectionId);
}

/** Whether a section's lines carry `mark`. */
export const hasMark = (def: LsCaptureSectionDef, mark: LsMark): boolean =>
  (def.marks ?? []).includes(mark);

/** The live vote rooms a section offers (not the wall's collect). */
export function voteRooms(def: LsCaptureSectionDef): LsVoteRoom[] {
  return (def.rooms ?? []).filter((r): r is LsVoteRoom => r !== "collect");
}

/** The sections a room's posts may go in: lists that collect, never one with an owner. */
export function collectSections(format: LsCaptureFormat): LsCaptureSectionDef[] {
  return format.sections.filter(
    (d) => d.kind === "list" && !d.owner && !d.fixed && (d.rooms ?? []).includes("collect")
  );
}

/**
 * Where one line can be sent: its section's routes, or for How-Now-Wow its
 * colour's (Now to the backlog, Wow to the Hypothesis Tracker; How, and a
 * line with no colour yet, nowhere).
 */
export function lineRoutes(def: LsCaptureSectionDef, item: WorkshopRunItem): HandoffRouteId[] {
  if (def.colourRoutes) {
    return item.colour ? [...(def.colourRoutes[item.colour] ?? [])] : [];
  }
  return [...(def.routes ?? [])];
}
