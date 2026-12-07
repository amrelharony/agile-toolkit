/**
 * The workshop formats the page offers: 22 Liberating Structures and four
 * other formats (the Lightning Decision Jam, How-Now-Wow, Sparring and Force
 * Field). Shared by the page, its AI task and prompts, the next-step rule and
 * the tool.liberating_structures.* agent actions, so they agree on what each
 * format is for, who it fits and how it runs.
 *
 * The catalog carries data instead of prose: purposes and ceremonies to
 * filter on, a people range instead of one size bucket (1-2-4-All was
 * "medium (8-30)" though it runs from four people up, so a team of eight
 * lost Troika and 9 Whys), the steps with their minutes, which the page's
 * step timer runs one by one on the docked timer, and the run aids a card
 * shows: the question to ask (`invite`, one [bracket] the goal fills), what
 * to bring, how to set the room, the tools that help, and the credit.
 *
 * Every purpose, description, question, hint and list here is in our own
 * words. Only the names and the credit lines refer to others' work, and no
 * licence is shown until the owner clears one.
 *
 * The ids are saved: users' favourites (`LsFavorite.structureId`), workshop
 * runs and the agent actions use them, so an id never changes, and new ones
 * are appended after the first twelve, never reordered.
 *
 * Pure and server-safe: the link targets are tool ids, resolved on the page,
 * so this module never loads the tool registry (and its icons).
 */

import type { SectionCredit } from "@/lib/sectioned/model";
import type { CeremonyKind } from "@/lib/sprints/cadence";
import { cutText } from "@/lib/utils/cut-text";

/** What a group should leave with, the first question when choosing a structure. */
export type LsPurpose =
  | "ideas"
  | "connect"
  | "plan"
  | "get-help"
  | "prioritize"
  | "make-sense"
  | "stop-doing"
  | "self-organize";

export const LS_PURPOSES: readonly LsPurpose[] = [
  "ideas",
  "prioritize",
  "get-help",
  "make-sense",
  "stop-doing",
  "plan",
  "connect",
  "self-organize",
];

/** For chips and sentences: "Ideas", "Get help". */
export const LS_PURPOSE_LABEL: Record<LsPurpose, string> = {
  ideas: "Ideas",
  connect: "Connect",
  plan: "Plan",
  "get-help": "Get help",
  prioritize: "Prioritize",
  "make-sense": "Make sense",
  "stop-doing": "Stop doing",
  "self-organize": "Self-organize",
};

/** Where a format comes from: one of the Liberating Structures, or another workshop format. */
export type LsFamily = "ls" | "other";

export const LS_FAMILIES: readonly LsFamily[] = ["ls", "other"];

/** For the From chips and the Markdown: "Liberating Structures", "Other formats". */
export const LS_FAMILY_LABEL: Record<LsFamily, string> = {
  ls: "Liberating Structures",
  other: "Other formats",
};

/** One timed part of a structure, as the step timer runs it. */
export interface LsStep {
  /** Stable within its structure. */
  id: string;
  label: string;
  minutes: number;
  /** What happens in it, one sentence. */
  hint: string;
}

export interface LsStructure {
  /** Saved in favourites and runs: never changes. */
  id: string;
  name: string;
  /** One of the Liberating Structures, or another workshop format. */
  family: LsFamily;
  /** What it's for, one sentence. */
  purpose: string;
  /** What it's for, as filters. */
  purposes: LsPurpose[];
  /** The Scrum events it suits; empty when it's a workshop of its own. */
  ceremonies: CeremonyKind[];
  /** The fewest people it works with. */
  minPeople: number;
  /** The most, or null when it scales to any size (in groups or tables). */
  maxPeople: number | null;
  /** The timing as people say it: "12 min", "60-95 min". */
  timing: string;
  /** The planned length in minutes, for the timing filter. */
  timingMinutes: number;
  description: string;
  /** Where it comes from, in a few words: the CSV export's Source column. */
  source: string;
  /** Who created it, shown under the card (the sectioned kit's credit line). */
  credit: SectionCredit;
  /**
   * The question to ask the room, in our words, at most LS_INVITE_MAX
   * characters, with exactly one [bracket] that the goal fills.
   */
  invite: string;
  /** What to bring: at most LS_MATERIALS_MAX lines of LS_MATERIAL_MAX. */
  materials?: readonly string[];
  /** How to set the room, where it matters: at most LS_SETUP_MAX. */
  setup?: string;
  /** A workshop run keeps what the room said (its capture format). */
  capture?: true;
  /** Tools that help run it, by tool id; the card names each (LS_LINK_LEAD). */
  links?: readonly string[];
  /** The steps with their minutes; null when it runs as one open session. */
  steps: LsStep[] | null;
  /** The Ceremony Timer agenda that runs it, when there is one. */
  ceremonyTimerAgenda?: "one-two-four-all";
}

/** A structure's question at most this long (= WORKSHOP_INVITE_MAX, a test pins it). */
export const LS_INVITE_MAX = 200;
export const LS_MATERIALS_MAX = 4;
export const LS_MATERIAL_MAX = 60;
export const LS_SETUP_MAX = 140;

/** Where the Liberating Structures come from, linked under each of their cards. */
export const LS_SOURCE_URL = "https://www.liberatingstructures.com/";

/** The credit the 22 Liberating Structures share. No licence until the owner clears one. */
export const LS_CREDIT: SectionCredit = {
  text: "Liberating Structures were created by Henri Lipmanowicz and Keith McCandless (liberatingstructures.com). The words here are our own.",
  url: LS_SOURCE_URL,
};

const LDJ_CREDIT: SectionCredit = {
  text: "After AJ&Smart's Lightning Decision Jam",
  url: "https://www.ajsmart.com/",
};

const HOW_NOW_WOW_CREDIT: SectionCredit = {
  text: "After the How-Now-Wow matrix in Gamestorming",
  url: "https://gamestorming.com/",
};

const SPARRING_CREDIT: SectionCredit = {
  text: "After the Sparring play in Atlassian's Team Playbook",
  url: "https://www.atlassian.com/team-playbook/plays/sparring",
};

const FORCE_FIELD_CREDIT: SectionCredit = {
  text: "After Kurt Lewin's force field analysis",
  url: "https://en.wikipedia.org/wiki/Force-field_analysis",
};

/**
 * How a card leads in to each tool it links to: "Make the groups in Team
 * Mixer". Keyed by tool id; the card names the tool by its registry name.
 */
export const LS_LINK_LEAD: Readonly<Record<string, string>> = {
  "open-space": "Run it on the board in",
  canvas: "Draw the web in",
  "value-effort-matrix": "Place the ideas in",
  "team-mixer": "Make the groups in",
  picker: "Pick who goes first in",
  "audience-wall": "Score the ideas with the 25/10 kind in",
  adkar: "Plan the change in",
};

const SOURCE = "liberatingstructures.com";

/** Numbered rounds of the same step: "Round 1 of 5", "Round 2 of 5", … */
function rounds(count: number, minutes: number, label: string, hint: string): LsStep[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `round-${i + 1}`,
    label: `${label} (round ${i + 1} of ${count})`,
    minutes,
    hint,
  }));
}

/** A step from its label, minutes and hint, with an id made from its place. */
const step = (n: number, label: string, minutes: number, hint: string): LsStep => ({
  id: `step-${n}`,
  label,
  minutes,
  hint,
});

export const LS_CATALOG: readonly LsStructure[] = [
  {
    id: "ls-1-2-4-all",
    name: "1-2-4-All",
    family: "ls",
    purpose: "Hear from everyone at once, before a few voices set the course",
    purposes: ["ideas"],
    ceremonies: ["retro", "planning", "review", "refinement"],
    minPeople: 4,
    maxPeople: null,
    timing: "12 min",
    timingMinutes: 12,
    description:
      "One question, four widening rounds: a minute alone, two in pairs, four in groups of four, then five with the whole room. Everyone has thought and spoken before the open discussion starts, so the first loud answer doesn't decide it.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "What ideas do you have for [the goal]?",
    materials: ["Paper and a pen for everyone", "A timer everyone can see"],
    setup: "Chairs that move easily, so pairs and fours form quickly.",
    capture: true,
    links: ["team-mixer"],
    steps: [
      { id: "one", label: "1: alone", minutes: 1, hint: "Think about the question in silence." },
      { id: "two", label: "2: in pairs", minutes: 2, hint: "Build on each other's ideas." },
      {
        id: "four",
        label: "4: in fours",
        minutes: 4,
        hint: "Notice the similarities and differences.",
      },
      {
        id: "all",
        label: "All: whole group",
        minutes: 5,
        hint: "Each group shares one idea that stood out.",
      },
    ],
    ceremonyTimerAgenda: "one-two-four-all",
  },
  {
    id: "ls-impromptu",
    name: "Impromptu Networking",
    family: "ls",
    purpose: "Warm up a room: people meet, say what they bring and what they hope for",
    purposes: ["connect"],
    ceremonies: ["review", "retro"],
    // Three rounds with a new partner each time: four people is the
    // smallest group where nobody meets the same person twice.
    minPeople: 4,
    maxPeople: null,
    timing: "15-20 min",
    timingMinutes: 18,
    description:
      "People stand, pair up with someone they know least and take two minutes each on the same two questions, then find a new partner, three times over. It mixes a group quickly and gives a fast read of what's on people's minds.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "What challenge do you bring to [the session], and what do you hope to take away?",
    materials: ["The two questions on a slide or flip chart", "A chime for each swap"],
    setup: "Open floor where people can stand and move around.",
    steps: [
      {
        id: "invite",
        label: "Ask the questions",
        minutes: 2,
        hint: "Put up the two questions: the challenge you bring, and what you hope to get.",
      },
      ...rounds(3, 4, "Pairs", "Find someone you know least; two minutes each, then move on."),
      {
        id: "debrief",
        label: "Debrief",
        minutes: 4,
        hint: "Ask the whole group which patterns and surprises came up.",
      },
    ],
  },
  {
    id: "ls-9-whys",
    name: "9 Whys",
    family: "ls",
    purpose: "Get to the purpose behind a piece of work",
    purposes: ["plan"],
    ceremonies: ["planning"],
    minPeople: 2,
    maxPeople: null,
    timing: "20 min",
    timingMinutes: 20,
    description:
      "In pairs, one person says what they do and the other keeps asking why it matters to them, up to nine times, until a real reason shows. Then they swap. Useful before planning, when a goal is stated but nobody has said why.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "Why does [the work] matter to you?",
    materials: ["Paper to note the purpose each pair finds"],
    steps: [
      {
        id: "setup",
        label: "Set up",
        minutes: 2,
        hint: "Name the work, then pair people up.",
      },
      {
        id: "first",
        label: "First person is asked",
        minutes: 8,
        hint: "Ask what they do, then 'Why is that important to you?' until the purpose is clear.",
      },
      {
        id: "second",
        label: "Second person is asked",
        minutes: 8,
        hint: "Swap roles and dig as deep.",
      },
      {
        id: "share",
        label: "Share purposes",
        minutes: 2,
        hint: "Each pair shares the purpose statement they arrived at.",
      },
    ],
  },
  {
    id: "ls-wise-crowds",
    name: "Wise Crowds",
    family: "ls",
    purpose: "Give one person's challenge the whole group's thinking, a turn at a time",
    purposes: ["get-help"],
    ceremonies: ["retro", "refinement"],
    // A client and at least three consultants; with three people it is
    // Troika Consulting.
    minPeople: 4,
    maxPeople: null,
    timing: "15 min per round",
    timingMinutes: 15,
    description:
      "One person, the client, describes a challenge and the help they want. The others ask questions until they understand it, then talk it over while the client turns away and only listens. The client says what helped, and the next person takes a turn.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "What help do you need with [the challenge] right now?",
    materials: ["A notepad for the client", "A timer everyone can see"],
    setup: "A chair for the client that can turn its back to the group.",
    links: ["team-mixer", "picker"],
    steps: [
      {
        id: "present",
        label: "Client presents",
        minutes: 2,
        hint: "The client describes the challenge and the help they want.",
      },
      {
        id: "questions",
        label: "Clarifying questions",
        minutes: 3,
        hint: "Consultants ask questions; no advice yet.",
      },
      {
        id: "consult",
        label: "Consult, client's back turned",
        minutes: 8,
        hint: "The client listens and takes notes while the consultants talk it through.",
      },
      {
        id: "reflect",
        label: "Client reflects",
        minutes: 2,
        hint: "The client says what was useful. Start again for the next client.",
      },
    ],
  },
  {
    id: "ls-25-10",
    name: "25/10 Crowd Sourcing",
    family: "ls",
    purpose: "Find a large group's boldest ideas and rank them without a debate",
    purposes: ["prioritize", "ideas"],
    ceremonies: ["retro", "planning"],
    // Five rounds of passing cards need enough people that a card meets
    // five new readers.
    minPeople: 10,
    maxPeople: null,
    timing: "30 min",
    timingMinutes: 30,
    description:
      "Everyone writes one bold idea and a first step on a card. The cards change hands five times, and each holder scores the card in their hand from 1 to 5. Adding up the scores ranks the ideas, so the strongest rise without anyone having to argue for them.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite:
      "If nothing held us back, what bold step would you take toward [the goal], and what would you do first?",
    materials: ["An index card and a pen for everyone", "A chime or music for the swaps"],
    setup: "Room to mill around: the cards need to change hands freely.",
    capture: true,
    links: ["audience-wall"],
    steps: [
      {
        id: "write",
        label: "Write a bold idea",
        minutes: 5,
        hint: "Each person writes one bold idea and its first step on a card.",
      },
      ...rounds(
        5,
        3,
        "Pass and score",
        "Mill around, swap cards until the bell, then score the card in hand from 1 to 5."
      ),
      {
        id: "tally",
        label: "Add up the scores",
        minutes: 5,
        hint: "Each card's five scores are added; count down from 25 to find the top ten.",
      },
      {
        id: "share",
        label: "Share the top ten",
        minutes: 5,
        hint: "Read out the top ideas and ask who wants to take them forward.",
      },
    ],
  },
  {
    id: "ls-troika",
    name: "Troika Consulting",
    family: "ls",
    purpose: "Get quick, practical help from two peers",
    purposes: ["get-help"],
    ceremonies: ["retro"],
    // Trios: any group of three or more, in parallel.
    minPeople: 3,
    maxPeople: null,
    timing: "30 min",
    timingMinutes: 30,
    description:
      "In threes, each person takes a turn as the client: they explain a challenge, then turn their back while the other two talk about it openly. Turning round again, the client says what was useful. Three turns of about ten minutes each.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "What challenge with [the topic] would you like two colleagues' help on?",
    materials: ["Three chairs for each group", "A timer everyone can see"],
    setup: "Groups of three, with room for the client to turn their chair away.",
    links: ["team-mixer", "picker"],
    steps: rounds(
      3,
      10,
      "Consult",
      "The client asks (2 min), the others talk with the client's back turned, then the client says what helped."
    ),
  },
  {
    id: "ls-winfy",
    name: "What I Need From You (WINFY)",
    family: "ls",
    purpose: "Make the requests between teams clear, and get a straight answer to each",
    purposes: ["plan"],
    ceremonies: ["planning"],
    minPeople: 8,
    maxPeople: null,
    timing: "55-70 min",
    timingMinutes: 60,
    description:
      "Each team or function writes its most important requests for each of the others. Spokespeople read them out, the receiving groups decide, and every request gets a short answer, such as yes, no or I'll try, with no bargaining on the spot.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "To make [the goal] happen, what do you need from each of the other groups?",
    materials: ["A flip chart for each group", "Cards for the requests"],
    setup: "A table for each group, with a chair at the front for its spokesperson.",
    steps: [
      {
        id: "requests",
        label: "Write requests",
        minutes: 15,
        hint: "Each function writes its two most important requests for each other function.",
      },
      {
        id: "deliver",
        label: "Deliver requests",
        minutes: 15,
        hint: "Spokespeople read the requests out; no replies yet.",
      },
      {
        id: "responses",
        label: "Write answers",
        minutes: 15,
        hint: "Each function decides its answer to every request it received.",
      },
      {
        id: "answer",
        label: "Give answers",
        minutes: 15,
        hint: "Yes, no, I'll try or whatever, with no negotiation in the moment.",
      },
    ],
  },
  {
    id: "ls-dad",
    name: "Discovery & Action Dialogue (DAD)",
    family: "ls",
    purpose: "Find the people already beating a stubborn problem, and spread what they do",
    purposes: ["make-sense"],
    ceremonies: ["retro"],
    minPeople: 8,
    maxPeople: null,
    timing: "25-70 min",
    timingMinutes: 50,
    description:
      "A guided conversation through a short set of questions: how we know the problem is there, who already handles it well, what they do differently, and what stops the rest of us. The group then invents its own next steps from what it found.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "Who among us already handles [the problem] well, and what do they do differently?",
    materials: ["The questions on a flip chart", "Sticky notes for the next steps"],
    setup: "One circle of chairs, so everyone can see everyone.",
    capture: true,
    // One open dialogue through the questions, at the group's pace.
    steps: null,
  },
  {
    id: "ls-ecocycle",
    name: "Ecocycle Planning",
    family: "ls",
    purpose: "Look at everything a group does at once, and see what to grow, keep or let go",
    purposes: ["plan"],
    ceremonies: ["review", "planning"],
    minPeople: 4,
    maxPeople: null,
    timing: "60-95 min",
    timingMinutes: 75,
    description:
      "People place every activity on one cycle with four stages: just starting, at its peak, coming to an end, and clearing the way for something new. Seeing them side by side shows where the group holds on to too much and where new work gets no room to grow.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite:
      "Where does each of our activities in [the area] sit on the cycle, and what should we let go?",
    materials: ["The cycle drawn large on a wall chart", "Sticky notes"],
    setup: "Wall space for the big map, and tables for pairs and fours.",
    steps: [
      {
        id: "intro",
        label: "Introduce the ecocycle",
        minutes: 5,
        hint: "Show the four stages and the two traps.",
      },
      {
        id: "list",
        label: "List activities alone",
        minutes: 5,
        hint: "Each person lists the activities the group spends time on.",
      },
      {
        id: "pairs",
        label: "Place them in pairs",
        minutes: 10,
        hint: "Agree where each activity sits on the cycle.",
      },
      {
        id: "fours",
        label: "Map in fours",
        minutes: 20,
        hint: "Put the activities on the shared map.",
      },
      {
        id: "group",
        label: "Read the whole map",
        minutes: 15,
        hint: "Look for clusters, traps and what's missing.",
      },
      {
        id: "act",
        label: "Plan next steps",
        minutes: 20,
        hint: "Decide what to stop, start, grow or let go of.",
      },
    ],
  },
  {
    id: "ls-cafe",
    name: "Conversation Café",
    family: "ls",
    purpose: "Help a group talk through something hard and make sense of it together",
    purposes: ["make-sense"],
    ceremonies: ["retro"],
    // Tables of five to seven; more people means more tables.
    minPeople: 5,
    maxPeople: null,
    timing: "60-90 min",
    timingMinutes: 75,
    description:
      "Small tables of five to seven agree a few simple rules. In the first rounds each person speaks in turn, holding an object, while the others only listen. Then the table talks freely, and a last round has everyone say what they take away.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "What is [the change] stirring up for you, and what do you make of it?",
    materials: ["An object to hold for each table", "The table rules on a card"],
    setup: "Small round tables of five to seven chairs.",
    links: ["team-mixer"],
    steps: [
      {
        id: "agree",
        label: "Agreements and question",
        minutes: 5,
        hint: "Read the agreements and the question.",
      },
      {
        id: "round-1",
        label: "Round 1: talking object",
        minutes: 10,
        hint: "Each person in turn says what they think and feel; no replies.",
      },
      {
        id: "round-2",
        label: "Round 2: talking object",
        minutes: 10,
        hint: "Each person in turn adds what they heard and how it moved them.",
      },
      {
        id: "open",
        label: "Open conversation",
        minutes: 40,
        hint: "Talk freely; the agreements still hold.",
      },
      {
        id: "final",
        label: "Final round: takeaways",
        minutes: 10,
        hint: "Each person says what they take away.",
      },
    ],
  },
  {
    id: "ls-triz",
    name: "TRIZ",
    family: "ls",
    purpose: "Make room for better work by naming what to stop doing",
    purposes: ["stop-doing"],
    ceremonies: ["retro"],
    minPeople: 4,
    maxPeople: null,
    timing: "35 min",
    timingMinutes: 35,
    description:
      "The group lists everything that would guarantee the worst result, then honestly marks which of those it already does a little. For each one it picks a first step to stop. Laughing at the worst case makes the uncomfortable truths easier to say.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "If we wanted [the result] to fail completely, what would we do?",
    materials: ["A flip chart for each group", "Markers"],
    setup: "Small groups of four to seven, each at its own flip chart.",
    capture: true,
    steps: [
      {
        id: "setup",
        label: "Set up the question",
        minutes: 5,
        hint: "Name the result you want, then turn it around: how do we get the worst?",
      },
      {
        id: "worst",
        label: "List the worst outcomes",
        minutes: 10,
        hint: "In small groups, list everything that would guarantee the worst result.",
      },
      {
        id: "match",
        label: "Match to what we do now",
        minutes: 10,
        hint: "Mark each item that resembles something you already do.",
      },
      {
        id: "stop",
        label: "Decide what to stop",
        minutes: 10,
        hint: "Pick the first step to stop each marked item.",
      },
    ],
  },
  {
    id: "ls-open-space",
    name: "Open Space Technology",
    family: "ls",
    purpose: "Let a large group set its own agenda and run the sessions that matter to it",
    purposes: ["self-organize"],
    ceremonies: [],
    minPeople: 20,
    maxPeople: null,
    timing: "90 min – 3 days",
    timingMinutes: 180,
    description:
      "Harrison Owen's format, also part of the Liberating Structures. Around one big question, anyone can propose a session; people join the ones they care about and move on when they're neither learning nor adding anything. It runs for hours or days, not to a clock.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "What do you most want to talk about or work on to move [the question] forward?",
    materials: ["A wall for the agenda", "Big cards for proposals", "Markers"],
    setup: "One big circle of chairs to open and close in, plus breakout spaces.",
    links: ["open-space"],
    // Sessions run in parallel at the participants' pace: no shared clock.
    steps: null,
  },
  // ── Phase 3 (P3.8): ten more Liberating Structures ─────────────
  {
    id: "ls-15-percent",
    name: "15% Solutions",
    family: "ls",
    purpose: "Turn a big problem into small first steps each person can take on their own",
    purposes: ["plan", "get-help"],
    ceremonies: ["retro"],
    minPeople: 2,
    maxPeople: null,
    timing: "20 min",
    timingMinutes: 20,
    description:
      "Each person writes the small steps they can take on their own, without waiting for more time, money or permission. In small groups they compare and help each other make the first move smaller and sharper. A big problem feels lighter once everyone has a first step.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "What first step on [the problem] could you take this week without asking anyone?",
    materials: ["Paper and a pen for everyone"],
    capture: true,
    steps: [
      step(
        1,
        "Ask the question",
        2,
        "Put the challenge up and ask what each person can do with what they have."
      ),
      step(
        2,
        "Alone: first steps",
        5,
        "Each person writes the steps they can take without anyone's say-so."
      ),
      step(
        3,
        "Share in small groups",
        8,
        "In threes or fours, listen, ask questions and help make each step smaller."
      ),
      step(4, "Name this week's step", 5, "Each person says the one step they'll take this week."),
    ],
  },
  {
    id: "ls-min-specs",
    name: "Min Specs",
    family: "ls",
    purpose: "Cut a long list of rules down to the few that really matter",
    purposes: ["stop-doing", "plan"],
    ceremonies: ["retro", "planning"],
    minPeople: 4,
    maxPeople: null,
    timing: "35-50 min",
    timingMinutes: 40,
    description:
      "The group lists every must-do and must-never-do for a goal, then tests each one: could we still reach the goal if we broke it? What survives is the short list of rules worth keeping; everything else is room to choose.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "Which few rules really matter if we're to reach [the goal]?",
    materials: ["Sticky notes in two colours", "A flip chart for each group"],
    capture: true,
    steps: [
      step(1, "Name the goal", 5, "Say what the group is trying to achieve, in one line."),
      step(
        2,
        "List every must and must-not",
        10,
        "Alone, then in small groups, list all we must and must never do."
      ),
      step(
        3,
        "Strike what we could break",
        15,
        "Cross out each rule we could break and still reach the goal."
      ),
      step(4, "Agree the shortest list", 10, "Agree the few rules left: a handful at most."),
    ],
  },
  {
    id: "ls-what-so-what",
    name: "What, So What, Now What?",
    family: "ls",
    purpose: "Make sense of something the group went through, then decide what to do",
    purposes: ["make-sense"],
    ceremonies: ["retro", "review"],
    minPeople: 2,
    maxPeople: null,
    timing: "45 min",
    timingMinutes: 45,
    description:
      "Three questions, taken in order: what did we notice, what does it mean, and what do we do now. Keeping facts, meaning and action apart stops a group jumping to fixes before it agrees on what happened.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "Looking back at [the event], what did you notice?",
    materials: ["Three flip charts, one for each question", "Sticky notes"],
    capture: true,
    steps: [
      step(1, "What did we notice", 10, "Only facts: what people saw, heard or measured."),
      step(2, "What it means", 15, "Patterns, surprises and why they matter."),
      step(3, "What we do now", 15, "The actions that follow, and who takes each."),
      step(4, "Read out the steps", 5, "Read the actions back so everyone hears them once more."),
    ],
  },
  {
    id: "ls-wicked-questions",
    name: "Wicked Questions",
    family: "ls",
    purpose: "Name the tensions a group has to live with rather than solve",
    purposes: ["make-sense"],
    ceremonies: ["retro", "planning"],
    minPeople: 3,
    maxPeople: null,
    timing: "45 min",
    timingMinutes: 45,
    description:
      "People write questions that hold two true things pulling different ways, such as how we take on more customers while giving each one more care. Saying the tension out loud helps a group stop pretending one side will simply win.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "What two things do we want from [the work] that seem to pull against each other?",
    materials: ["Sticky notes", "A wall to group the questions"],
    capture: true,
    steps: [
      step(
        1,
        "Show an example",
        5,
        "Give one example of a question with two sides that are both true."
      ),
      step(
        2,
        "Alone: write one or two",
        5,
        "Each person writes one or two questions of their own."
      ),
      step(3, "Sharpen in pairs", 10, "Pairs make each question sharper and more honest."),
      step(4, "Share and pick", 15, "Hear them all, then pick the ones that matter most."),
      step(5, "How we hold both", 10, "For the chosen ones, agree how we keep both sides in view."),
    ],
  },
  {
    id: "ls-critical-uncertainties",
    name: "Critical Uncertainties",
    family: "ls",
    purpose: "Prepare for futures you can't predict, with moves that work in each",
    purposes: ["plan"],
    ceremonies: [],
    minPeople: 4,
    maxPeople: null,
    timing: "90 min",
    timingMinutes: 90,
    description:
      "The group lists what it can't know about the future, picks the two unknowns that matter most and are hardest to call, and crosses them into four possible futures. Small groups picture each one, then everyone looks for moves that help whichever future comes.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "What could change around [the plan] that we can't predict yet?",
    materials: ["A large 2×2 grid on the wall", "Sticky notes", "A flip chart for each group"],
    setup: "Four tables, one for each future, plus wall space for the grid.",
    capture: true,
    links: ["team-mixer"],
    steps: [
      step(1, "List the unknowns", 15, "List what could change and can't be known yet."),
      step(
        2,
        "Rate and pick two",
        15,
        "Rate each for impact and for how unsure we are, then pick the top two."
      ),
      step(3, "Make the 2×2", 10, "Turn the two into the axes of a grid with four corners."),
      step(
        4,
        "Four futures in groups",
        25,
        "Each group describes one corner's future in a few lines."
      ),
      step(
        5,
        "Moves for every future",
        20,
        "Find the moves that help in most or all of the four futures."
      ),
      step(6, "What we'll watch", 5, "Agree the signs that would tell us which future is coming."),
    ],
  },
  {
    id: "ls-appreciative-interviews",
    name: "Appreciative Interviews",
    family: "ls",
    purpose: "Learn from what already works by sharing stories of success",
    purposes: ["make-sense", "connect"],
    ceremonies: ["retro"],
    minPeople: 4,
    maxPeople: null,
    timing: "60 min",
    timingMinutes: 60,
    description:
      "Pairs take turns telling a story of a time things went really well, while the listener asks what made it possible. Fours then look across their stories for the conditions they share, and the whole group picks the ones it wants to create again.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "When did [the work] go really well for you, and what made that possible?",
    materials: ["Paper for notes", "A flip chart for the shared list"],
    setup: "Pairs that can talk without being overheard, then tables of four.",
    capture: true,
    links: ["team-mixer"],
    steps: [
      step(
        1,
        "Pairs: success stories",
        20,
        "Each tells a story of a time it went well; the other asks what made it work."
      ),
      step(
        2,
        "Fours: what made it work",
        15,
        "Two pairs join and list the conditions their stories share."
      ),
      step(
        3,
        "Whole group",
        20,
        "Each four shares its list; group the conditions that come up again."
      ),
      step(4, "Pick one to recreate", 5, "Pick one condition to create on purpose, and how."),
    ],
  },
  {
    id: "ls-heard-seen-respected",
    name: "Heard, Seen, Respected",
    family: "ls",
    purpose: "Practise listening to understand, and build trust in the group",
    purposes: ["connect"],
    ceremonies: ["retro"],
    minPeople: 3,
    maxPeople: null,
    timing: "35 min",
    timingMinutes: 35,
    description:
      "In small groups, each person tells a short story of a time they felt overlooked or brushed aside. The others only listen: no fixing, no comparing, no stories of their own. Afterwards the group talks about what listening like that felt like.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "Recall a moment at [work] when you felt unheard or overlooked. What was it like?",
    materials: ["A timer everyone can see"],
    setup: "Small circles of three or four, far enough apart to talk privately.",
    links: ["team-mixer"],
    steps: [
      step(
        1,
        "Set up",
        5,
        "Explain the one rule: listen fully, without advice or stories of your own."
      ),
      step(
        2,
        "Tell and listen",
        20,
        "In threes or fours, each tells a story while the others just listen."
      ),
      step(
        3,
        "What did you notice",
        10,
        "Talk about what it was like to tell, and to only listen."
      ),
    ],
  },
  {
    id: "ls-purpose-to-practice",
    name: "Purpose-to-Practice",
    family: "ls",
    purpose: "Design a new initiative or team, from its purpose down to how it will work",
    purposes: ["plan", "self-organize"],
    ceremonies: [],
    minPeople: 4,
    maxPeople: null,
    timing: "120 min",
    timingMinutes: 120,
    description:
      "The group works through five parts in order: why the work exists, the rules that guide it, who needs to be part of it, how it will be organised, and what it will actually do. Small groups draft each part and everyone agrees it before moving on.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "Why does [the initiative] need to exist, and for whom?",
    materials: ["Five flip charts, one for each part", "Sticky notes"],
    setup: "Tables for small groups, and wall space to keep all five parts in view.",
    capture: true,
    steps: [
      step(1, "Purpose", 25, "Why this matters, for us and for the people it serves."),
      step(2, "Principles", 25, "The few rules that must hold, whatever we do."),
      step(3, "Who's in", 20, "Everyone who has to be involved for it to work."),
      step(4, "How we organise", 25, "How we'll decide, meet and share the work."),
      step(5, "What we'll do", 25, "The first activities, each with an owner."),
    ],
  },
  {
    id: "ls-star",
    name: "Generative Relationships STAR",
    family: "ls",
    purpose: "Check how well the group works together, and pick one thing to strengthen",
    purposes: ["connect", "make-sense"],
    ceremonies: ["retro"],
    minPeople: 4,
    maxPeople: null,
    timing: "30 min",
    timingMinutes: 30,
    description:
      "Each person rates the group on four qualities: enough difference between us, listening to each other, chances to act together, and a reason to work together. Comparing the ratings shows where the group is strong and which quality to work on next.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "How well do we work together on [the work], and what would make it better?",
    materials: ["A rating sheet for each person", "A flip chart with the four qualities"],
    capture: true,
    steps: [
      step(1, "Show the four qualities", 5, "Explain each quality in a sentence."),
      step(2, "Rate alone", 5, "Each person rates each quality from 1 to 5, without talking."),
      step(3, "Compare", 10, "Put the ratings side by side and talk about the gaps."),
      step(4, "Pick one to work on", 10, "Pick the weakest quality and one step to strengthen it."),
    ],
  },
  {
    id: "ls-social-network-webbing",
    name: "Social Network Webbing",
    family: "ls",
    purpose: "Map who the group knows, and find the people it should bring in",
    purposes: ["connect", "plan"],
    ceremonies: [],
    minPeople: 6,
    maxPeople: null,
    timing: "60 min",
    timingMinutes: 60,
    description:
      "Starting from a core group, people draw who they know who could help, then who those people know. The map shows the gaps, and the group decides whom to invite and who will reach out to each.",
    source: SOURCE,
    credit: LS_CREDIT,
    invite: "Who do we know who could help with [the challenge], and who do they know?",
    materials: ["A very large sheet of paper", "Sticky notes in three colours", "Markers"],
    setup: "A big wall or table everyone can gather round.",
    links: ["canvas"],
    steps: [
      step(1, "Core group", 10, "Put the core group at the centre of a big sheet."),
      step(2, "Who we know", 15, "Add the people each of you knows who could help."),
      step(3, "Who they know", 15, "Add the people they know, one ring further out."),
      step(4, "Gaps", 10, "Look for missing skills, groups or points of view."),
      step(5, "Who we'll invite", 10, "Choose whom to invite, and who reaches out to each."),
    ],
  },
  // ── Phase 3 (P3.8): four other workshop formats ────────────────
  {
    id: "ws-lightning-decision-jam",
    name: "Lightning Decision Jam",
    family: "other",
    purpose:
      "Go from a pile of problems to agreed first steps in under an hour, with little debate",
    purposes: ["prioritize", "plan"],
    ceremonies: ["retro"],
    minPeople: 3,
    maxPeople: 12,
    timing: "45-60 min",
    timingMinutes: 55,
    description:
      "Everyone writes in silence and votes with dots, so the loudest voice doesn't decide. The group notes what's going well and what isn't, votes on the problems, turns the top ones into 'How might we' questions, writes ideas, votes again, sorts the winners by effort and impact, and leaves with first steps and owners.",
    source: "AJ&Smart",
    credit: LDJ_CREDIT,
    invite: "What's getting in the way of [the goal] right now?",
    materials: ["Sticky notes in two colours", "Dot stickers", "Markers"],
    setup: "A wall or whiteboard for the notes, with room for an effort and impact grid.",
    capture: true,
    links: ["value-effort-matrix"],
    steps: [
      step(1, "What's going well", 4, "Each person writes what is working, one point to a note."),
      step(
        2,
        "Problems, in silence",
        6,
        "Each person writes problems alone, one to a note, without discussing."
      ),
      step(3, "Dot-vote problems", 4, "Everyone puts a few dots on the problems that matter most."),
      step(4, "How might we", 6, "Turn the top problems into questions that start 'How might we'."),
      step(5, "Ideas, in silence", 7, "Write ideas for each question, still without talking."),
      step(6, "Dot-vote ideas", 4, "Vote again on the ideas worth trying."),
      step(7, "Effort and impact", 10, "Place the top ideas on a grid of effort against impact."),
      step(
        8,
        "First steps with owners",
        8,
        "Pick the quick wins and give each a first step and an owner."
      ),
      step(
        9,
        "Read out and agree a check",
        6,
        "Read the steps back and agree when to check on them."
      ),
    ],
  },
  {
    id: "ws-how-now-wow",
    name: "How-Now-Wow",
    family: "other",
    purpose: "Sort a set of ideas by how new they are and how doable they are",
    purposes: ["prioritize", "ideas"],
    ceremonies: ["retro", "refinement"],
    minPeople: 3,
    maxPeople: null,
    timing: "20 min",
    timingMinutes: 20,
    description:
      "Each idea gets one of three colours. Now is for familiar ideas that are easy to do, How for bold ideas that are out of reach for now, and Wow for ideas that are both new and doable. The Wow ideas are the ones to try first.",
    source: "Gamestorming",
    credit: HOW_NOW_WOW_CREDIT,
    invite: "Which of our ideas for [the problem] are both bold and doable now?",
    materials: ["Dot stickers in three colours", "The ideas on notes or a list"],
    capture: true,
    links: ["value-effort-matrix"],
    steps: [
      step(
        1,
        "Explain the three colours",
        3,
        "Now: easy and familiar. How: bold but not possible yet. Wow: bold and doable."
      ),
      step(2, "Mark every idea", 10, "Everyone marks each idea with a coloured dot."),
      step(3, "Read each colour", 7, "Read out the Wow ideas first, then Now, then How."),
    ],
  },
  {
    id: "ws-sparring",
    name: "Sparring",
    family: "other",
    purpose: "Get honest feedback on unfinished work while it's still easy to change",
    purposes: ["get-help"],
    ceremonies: ["review", "refinement"],
    minPeople: 3,
    maxPeople: 6,
    timing: "30 min",
    timingMinutes: 30,
    description:
      "The author shows work in progress and says what feedback would help. Reviewers look in silence, write their feedback against the author's questions, then talk it through while the author listens and asks. The author leaves with clear next steps.",
    source: "Atlassian Team Playbook",
    credit: SPARRING_CREDIT,
    invite: "What feedback would help you most on [the work] at this stage?",
    materials: ["The work on a shared screen or on paper", "Sticky notes"],
    capture: true,
    links: ["picker"],
    steps: [
      step(
        1,
        "The author sets the scene",
        5,
        "The author explains the work, how far along it is and the feedback they want."
      ),
      step(2, "Look in silence", 5, "Everyone studies the work quietly."),
      step(
        3,
        "Write feedback",
        10,
        "Each person writes what works, what to change and what to question."
      ),
      step(4, "The author asks", 8, "The author asks about the feedback; reviewers explain."),
      step(5, "Next steps", 2, "The author says what they'll do next."),
    ],
  },
  {
    id: "ws-force-field",
    name: "Force Field",
    family: "other",
    purpose: "See what helps a change and what holds it back, and plan how to tip the balance",
    purposes: ["make-sense", "plan"],
    ceremonies: ["retro", "planning"],
    minPeople: 2,
    maxPeople: null,
    timing: "30 min",
    timingMinutes: 30,
    description:
      "Write the change at the top, the forces pushing for it down one side and the forces holding it back down the other, and rate how strong each one is. Weakening the strongest force against a change often works better than pushing harder for it.",
    source: "Kurt Lewin",
    credit: FORCE_FIELD_CREDIT,
    invite: "What helps and what holds back [the change] we want to make?",
    materials: ["A flip chart split down the middle", "Sticky notes"],
    capture: true,
    links: ["adkar"],
    steps: [
      step(1, "The change in one line", 3, "Write the change you want at the top, in one line."),
      step(2, "What pushes it", 7, "List the forces that help it happen."),
      step(3, "What holds it back", 7, "List the forces working against it."),
      step(4, "Rate each force", 5, "Rate each force from 1 (weak) to 5 (strong)."),
      step(5, "Weaken the strongest", 8, "Plan steps to weaken the strongest forces against it."),
    ],
  },
];

const BY_ID = new Map(LS_CATALOG.map((s) => [s.id, s]));

/** The catalog's ids, in order: for the agent actions' and the AI task's enums. */
export const LS_STRUCTURE_IDS = LS_CATALOG.map((s) => s.id) as [string, ...string[]];

/** The structure with this id, if the catalog has it. */
export function lsStructure(id: string | null | undefined): LsStructure | undefined {
  return id ? BY_ID.get(id) : undefined;
}

export function isLsStructureId(id: unknown): id is string {
  return typeof id === "string" && BY_ID.has(id);
}

/** Whether `people` can run it; null (not given) fits every structure. */
export function fitsGroup(s: LsStructure, people: number | null): boolean {
  if (people === null) return true;
  return people >= s.minPeople && (s.maxPeople === null || people <= s.maxPeople);
}

/** "4+ people", "5–30 people". */
export function lsPeopleLabel(s: LsStructure): string {
  return s.maxPeople === null ? `${s.minPeople}+ people` : `${s.minPeople}–${s.maxPeople} people`;
}

/** The steps' total in minutes, or null for a structure without steps. */
export function stepsMinutes(s: LsStructure): number | null {
  if (!s.steps) return null;
  return s.steps.reduce((sum, step) => sum + Math.max(0, step.minutes), 0);
}

/* ── The question to ask ─────────────────────────────────────────── */

/** A structure's one [bracket]: what the goal fills. */
export const INVITE_BRACKET = /\[[^\]]*\]/;

/**
 * Common words a goal opens with that read lower-case mid-sentence ("Fewer
 * late releases" → "…for fewer late releases?"). Only these lose their
 * capital: any other capitalised first word may be a name, a product, a
 * place or a day ("Jira clean-up", "Monday's release", "London office
 * move"), so it keeps the capital it was typed with. Words that are also
 * names, product or method names ("May", "Go", "Open", "New", "Sprint")
 * are left out on purpose.
 */
const GOAL_OPENERS: ReadonlySet<string> = new Set(
  [
    // Articles, quantifiers and pronouns
    "a all an any both each every fewer less many more most much my no not our",
    "some that the their these this those too we your",
    // Question words
    "how what when where whether which who why",
    // Describing words
    "better calmer cheaper clear clearer easier faster first happier higher last late",
    "longer lower quicker safer shorter simpler slower smaller smoother steadier stronger",
    // Doing words a goal often opens with
    "add adding agree agreeing align aligning avoid avoiding build building change",
    "changing choose choosing clarify cut cutting decide deciding define deliver",
    "delivering design designing drop dropping end ending find finding finish finishing",
    "fix fixing get getting grow growing handle handling help helping improve improving",
    "increase increasing keep keeping learn learning make making manage managing plan",
    "planning prepare preparing prevent preventing prioritise prioritising prioritize",
    "prioritizing reduce reducing remove removing review reviewing share sharing ship",
    "shipping simplify speed speeding start starting stop stopping support supporting",
    "tackle tackling understand understanding unblock unblocking",
  ]
    .join(" ")
    .split(" ")
);

/**
 * The goal as it reads inside a question: one line, no closing
 * punctuation, and the case it was typed in, except a common opening word
 * (GOAL_OPENERS), which starts lower-case.
 */
function goalPhrase(goal: string): string {
  const one = goal
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.?!;:,]+$/, "")
    .trim();
  // A whole first word: "Fewer late" and "Fewer, calmer" yes; "A/B tests" and "API speed" no.
  const first = /^[A-Z][a-z]*(?=[ ,;:]|$)/.exec(one)?.[0];
  if (first && GOAL_OPENERS.has(first.toLowerCase())) {
    return one.charAt(0).toLowerCase() + one.slice(1);
  }
  return one;
}

/**
 * The structure's question with its [bracket] filled by the goal, the goal
 * cut (with "…") so the whole line stays within LS_INVITE_MAX; with a blank
 * goal, the question as the card writes it. The invite task's answer
 * without AI.
 */
export function inviteFrom(s: LsStructure, goal: string): string {
  const phrase = goalPhrase(goal);
  const match = INVITE_BRACKET.exec(s.invite);
  if (!phrase || !match) return s.invite;
  const room = LS_INVITE_MAX - (s.invite.length - match[0].length);
  // Cut without splitting a character (a lone surrogate can't be saved).
  const fill = phrase.length > room ? `${cutText(phrase, room - 1).trimEnd()}…` : phrase;
  return s.invite.slice(0, match.index) + fill + s.invite.slice(match.index + match[0].length);
}
