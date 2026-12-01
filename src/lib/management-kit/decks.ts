/**
 * The Management Kit's decks, every word our own (never Management 3.0's
 * cards or PDFs): the seven delegation levels and the starter decision
 * areas; the ten motivators, each with our meaning and a question for a
 * 1:1; the values deck of 24 (the five Scrum values first), each with two
 * "looks like" lines; and the cell board layouts the two sorts use.
 *
 * The levels show the method's own words (Tell … Delegate) beside our
 * meanings, the owner's default (Decision D17 g, MK-4). `term` is the only
 * field that holds the method's word: `label` and `short` are built from
 * it, the level picker names its steps by it and the Markdown key prints
 * it. So a "no" blanks `term` on each level (one field per entry), and
 * every place a level shows falls back to our plain words: the round's
 * answer reads "5 Team decides after advice", the chip and the picker's
 * step "5", and the Markdown key "5. The team decides after hearing the
 * leader's advice."
 *
 * The motivators work the same way: `term` holds the method's word
 * (Curiosity … Status) and `title` is built from it, so a "no" blanks
 * `term` and the card reads our plain title ("New things to learn"). The
 * acronym the method uses is never shown or searched.
 *
 * Pure and server-safe: the page, Amr's verbs, the live round and the AI
 * task's answer without AI all read it.
 */

import type { BoardLayout } from "@/lib/boards/model";
import type { DeckCard } from "@/lib/card-decks/decks";
import type { DelegationLevel, MotivatorId, ValuesDeckId } from "@/lib/stores/workspace-types";

export interface DelegationLevelDef {
  value: DelegationLevel;
  /** The method's word for the level ("" on a "no" under MK-4): the only field that holds it. */
  term: string;
  /** The level as a live round's answer: "5 Advise: team decides after advice" (at most 40). */
  label: string;
  /** The same without the method's word: "5 Team decides after advice". */
  plain: string;
  /** The chip on a board's row: "5 Advise" ("5" without the term). */
  short: string;
  /** What the level means, in a sentence. */
  meaning: string;
}

/**
 * One level from its parts: the method's word (or ""), our plain words
 * without the number ("Team decides after advice") and the meaning. The
 * label and the chip are built from them, so the term lives in one place.
 */
export function levelFrom(
  value: DelegationLevel,
  term: string,
  words: string,
  meaning: string
): DelegationLevelDef {
  const plain = `${value} ${words}`;
  const lower = `${words.charAt(0).toLowerCase()}${words.slice(1)}`;
  return {
    value,
    term,
    label: term ? `${value} ${term}: ${lower}` : plain,
    plain,
    short: term ? `${value} ${term}` : String(value),
    meaning,
  };
}

/** The seven levels, from the leader deciding alone to the team's own call. */
export const DELEGATION_LEVELS: readonly DelegationLevelDef[] = [
  levelFrom(1, "Tell", "The leader decides alone", "The leader decides and lets the team know."),
  levelFrom(
    2,
    "Sell",
    "Leader decides, then explains",
    "The leader decides, then explains why to bring the team along."
  ),
  levelFrom(
    3,
    "Consult",
    "Leader hears us, then decides",
    "The leader hears the team out first, then decides."
  ),
  levelFrom(
    4,
    "Agree",
    "One decision, made jointly",
    "Leader and team talk it through and reach one decision between them."
  ),
  levelFrom(
    5,
    "Advise",
    "Team decides after advice",
    "The team decides after hearing the leader's advice."
  ),
  levelFrom(
    6,
    "Inquire",
    "Team decides, then reports",
    "The team decides, then tells the leader what and why."
  ),
  levelFrom(
    7,
    "Delegate",
    "Entirely the team's call",
    "The team decides; the leader doesn't need to hear about it."
  ),
];

/** The level picker's step name: the method's word, or none (the number alone) without it. */
export function levelStepName(l: DelegationLevelDef): string | undefined {
  return l.term || undefined;
}

/** The level in the Markdown key: "5. **Advise**: …", or "5. …" without the term. */
export function levelKeyLine(l: DelegationLevelDef): string {
  return l.term ? `${l.value}. **${l.term}**: ${l.meaning}` : `${l.value}. ${l.meaning}`;
}

/** A level's definition (every level 1–7 has one). */
export function levelDef(level: DelegationLevel): DelegationLevelDef {
  return DELEGATION_LEVELS[level - 1];
}

/** A starter decision area, with words that point to it for the answer without AI. */
export interface DelegationStarter {
  text: string;
  tags: readonly string[];
}

/**
 * Twenty decision areas a team and its leader commonly settle, our own,
 * each with tag words: Suggest without AI ranks them by how many of the
 * board's note's words meet these (or the area's own words), then in this
 * order.
 */
export const DELEGATION_STARTERS: readonly DelegationStarter[] = [
  {
    text: "Choosing the tools we use",
    tags: ["tool", "software", "stack", "laptop", "licence", "editor"],
  },
  { text: "Who joins the team", tags: ["hire", "hiring", "recruit", "candidate", "join", "new"] },
  { text: "When we take time off", tags: ["holiday", "leave", "vacation", "absence", "off"] },
  {
    text: "Working hours and home days",
    tags: ["hours", "remote", "home", "office", "hybrid", "flexible", "schedule"],
  },
  { text: "How long our sprints are", tags: ["length", "cadence", "iteration", "scrum", "weeks"] },
  {
    text: "What goes into the next sprint",
    tags: ["backlog", "planning", "scope", "priority", "plan"],
  },
  { text: "The release date", tags: ["release", "deadline", "launch", "ship", "deploy", "date"] },
  {
    text: "How we spend the training budget",
    tags: ["training", "budget", "learning", "course", "conference", "growth"],
  },
  {
    text: "Changing our Definition of Done",
    tags: ["done", "definition", "quality", "standard", "testing"],
  },
  {
    text: "Fixing a production problem out of hours",
    tags: ["incident", "production", "outage", "call", "support", "bug"],
  },
  {
    text: "Talking to customers directly",
    tags: ["customer", "user", "client", "feedback", "research"],
  },
  {
    text: "Reshaping or splitting the team",
    tags: ["split", "reorg", "structure", "reshape", "squad", "change"],
  },
  {
    text: "Our technical design",
    tags: ["design", "architecture", "technical", "code", "platform"],
  },
  {
    text: "Buying a paid tool or service",
    tags: ["buy", "purchase", "spend", "cost", "vendor", "money", "budget"],
  },
  {
    text: "Who presents at the Sprint Review",
    tags: ["review", "demo", "present", "stakeholder"],
  },
  { text: "How we run our retros", tags: ["retro", "retrospective", "improvement", "format"] },
  {
    text: "Picking the next big feature",
    tags: ["feature", "product", "roadmap", "priority", "idea", "owner"],
  },
  {
    text: "Answering a customer complaint",
    tags: ["complaint", "customer", "escalation", "support"],
  },
  { text: "Pay rises and bonuses", tags: ["pay", "salary", "bonus", "money", "reward"] },
  { text: "Our desks and office setup", tags: ["desk", "office", "seat", "space", "setup"] },
];

/* ── The ten motivators ───────────────────────────────────────────── */

/** A motivator card: the card shape Card Decks uses, with our plain title beside the method's word. */
export interface MotivatorCard extends DeckCard {
  id: MotivatorId;
  /** The method's word for it ("" on a "no" under MK-4): the only field that holds it. */
  term: string;
  /** Our own title without the method's word ("New things to learn"). */
  plain: string;
  /** The card's title as shown: the term, or the plain title without it. */
  title: string;
  /** What it means, in the second person (our words). */
  text: string;
  /** Our own question for a 1:1. */
  hint: string;
}

/** One motivator from its parts; the title is built from the term, so the term lives in one place. */
export function motivatorFrom(
  id: MotivatorId,
  term: string,
  plain: string,
  text: string,
  hint: string
): MotivatorCard {
  return { id, term, plain, title: term || plain, text, hint };
}

/** The ten motivators, in MOTIVATOR_IDS order (a new sort starts in it). */
export const MOTIVATORS: readonly MotivatorCard[] = [
  motivatorFrom(
    "curiosity",
    "Curiosity",
    "New things to learn",
    "You light up when there's something new to explore or work out.",
    "What would you love to dig into next?"
  ),
  motivatorFrom(
    "honour",
    "Honour",
    "Living my values",
    "You need work you can do without bending your own principles.",
    "When did work last clash with what you believe?"
  ),
  motivatorFrom(
    "acceptance",
    "Acceptance",
    "Belonging",
    "You want to belong here and feel the team is glad you're part of it.",
    "Where do you feel most at home in this team?"
  ),
  motivatorFrom(
    "mastery",
    "Mastery",
    "Getting better",
    "You want to keep stretching at something difficult until you're really good at it.",
    "What skill do you want to be known for in a year?"
  ),
  motivatorFrom(
    "power",
    "Power",
    "A say in things",
    "You want a real say in decisions and the chance to steer them.",
    "Which decision would you like more say in?"
  ),
  motivatorFrom(
    "freedom",
    "Freedom",
    "Choosing how I work",
    "You want to pick your own way and pace of working.",
    "What would you change if you set your own way of working?"
  ),
  motivatorFrom(
    "relatedness",
    "Relatedness",
    "Good company",
    "You enjoy being part of a close group and having friends at work.",
    "Who do you enjoy working with most, and why?"
  ),
  motivatorFrom(
    "order",
    "Order",
    "A steady base",
    "You like knowing what comes next and how things are done here.",
    "What feels unclear or unsettled right now?"
  ),
  motivatorFrom(
    "goal",
    "Goal",
    "A purpose",
    "You want to see the point of the work and believe in it.",
    "Which part of our work feels most worth doing?"
  ),
  motivatorFrom(
    "status",
    "Status",
    "Being recognised",
    "You like your role to carry weight and your work to be noticed.",
    "How would you like your work to be seen by others?"
  ),
];

/** A motivator's card (every id in MOTIVATOR_IDS has one). */
export function motivatorDef(id: MotivatorId): MotivatorCard {
  return MOTIVATORS.find((m) => m.id === id) ?? MOTIVATORS[0];
}

/* ── The values deck ──────────────────────────────────────────────── */

/** A value card: its name, our meaning and two things a team does when it lives it. */
export interface ValueCard extends DeckCard {
  id: ValuesDeckId;
  title: string;
  /** What it means (at most 120). */
  text: string;
  /** Two observable lines, each starting "We" (at most 200 each). */
  looksLike: readonly [string, string];
  /** One of the five Scrum values (a "Scrum value" chip). */
  scrum?: true;
}

const value = (
  id: ValuesDeckId,
  title: string,
  text: string,
  looksLike: readonly [string, string],
  scrum = false
): ValueCard => ({ id, title, text, looksLike, ...(scrum ? { scrum: true as const } : {}) });

/** The 24 values, in VALUES_DECK_IDS order: the five Scrum values first. Our own words. */
export const VALUES_DECK: readonly ValueCard[] = [
  value(
    "openness",
    "Openness",
    "We say what we think, and what we don't know.",
    ["We share bad news the day we learn it.", "We show unfinished work to get feedback early."],
    true
  ),
  value(
    "courage",
    "Courage",
    "We say what needs saying and try things that might not work.",
    [
      "We raise a risk in the meeting, not only afterwards in private.",
      "We try a new approach on small work before we're sure it will pay off.",
    ],
    true
  ),
  value(
    "focus",
    "Focus",
    "We finish what matters most before we start something new.",
    [
      "We keep only a few items in progress at once.",
      "We protect a block of time each day with no meetings.",
    ],
    true
  ),
  value(
    "commitment",
    "Commitment",
    "We keep our promises to each other, or say early when we can't.",
    [
      "We say early when the sprint goal is slipping, and agree what to drop.",
      "We follow up every action we agreed in the retro.",
    ],
    true
  ),
  value(
    "respect",
    "Respect",
    "We listen properly and assume others mean well.",
    [
      "We let people finish their point before we answer.",
      "We comment on the work, never on the person who did it.",
    ],
    true
  ),
  value("honesty", "Honesty", "We tell the truth about progress, even when it's awkward.", [
    "We show the real status on the board, even when it's red.",
    "We say we don't know rather than guess.",
  ]),
  value("trust", "Trust", "We count on each other without checking up.", [
    "We hand over work without asking for daily updates.",
    "We assume a missed message was an accident and ask about it kindly.",
  ]),
  value("kindness", "Kindness", "We are gentle with people and firm about problems.", [
    "We check in on someone who seems quiet or stuck.",
    "We thank people by name for the help they gave.",
  ]),
  value("fairness", "Fairness", "Everyone gets the same chance to speak, grow and be heard.", [
    "We rotate the dull jobs so nobody carries them every sprint.",
    "We make sure everyone speaks once before anyone speaks twice.",
  ]),
  value("learning", "Learning", "We get a little better every sprint and share what we find.", [
    "We share one thing we learned at every retro.",
    "We pair with someone new on a task each sprint.",
  ]),
  value("quality", "Quality", "We build things we'd be proud to show anyone.", [
    "We don't call a story done until it meets our Definition of Done.",
    "We fix a broken build before we start anything new.",
  ]),
  value("simplicity", "Simplicity", "We do the least that solves the problem well.", [
    "We pick the smallest change that solves the problem.",
    "We remove steps and code that nobody uses any more.",
  ]),
  value(
    "ownership",
    "Ownership",
    "We look after our work from the first idea to running in production.",
    [
      "We watch our work after release and fix what we find.",
      "We pick up a problem we spot, or hand it to someone who will.",
    ]
  ),
  value("craft", "Craft", "We care how things are made, not only that they work.", [
    "We leave the code a little tidier than we found it.",
    "We take the time to name things clearly.",
  ]),
  value("teamwork", "Teamwork", "We win and lose as one team, not as single heroes.", [
    "We help finish the item closest to done before starting a new one.",
    "We celebrate a release as the whole team's win.",
  ]),
  value(
    "customer-focus",
    "Customer focus",
    "We keep the people who use our work in mind every day.",
    [
      "We talk to someone who uses our work at least once a sprint.",
      "We check each feature against the problem it was meant to solve.",
    ]
  ),
  value(
    "sustainable-pace",
    "Sustainable pace",
    "We work at a pace we could keep up for months, not days.",
    [
      "We don't plan overtime into a sprint.",
      "We log off at a normal time and don't expect replies after hours.",
    ]
  ),
  value(
    "transparency",
    "Transparency",
    "Our work, plans and problems are easy for anyone to see.",
    [
      "We keep our plans and our board where anyone can see them.",
      "We write down each decision and why we made it.",
    ]
  ),
  value("humility", "Humility", "We can be wrong, and we say so when we are.", [
    "We ask for help before we've been stuck for a day.",
    "We thank whoever points out our mistakes.",
  ]),
  value("inclusion", "Inclusion", "Everyone can take part fully, whatever their background.", [
    "We pick meeting times that work for everyone's hours.",
    "We ask quieter people for their view and give them time to answer.",
  ]),
  value("reliability", "Reliability", "People can count on what we deliver and when.", [
    "We only promise dates we've checked with the team.",
    "We tell people as soon as a date we gave is at risk.",
  ]),
  value("speed", "Speed", "We get useful things into people's hands quickly.", [
    "We release small changes often rather than big ones rarely.",
    "We answer a blocked teammate's question within the hour.",
  ]),
  value("calm", "Calm", "We stay steady under pressure and don't pass panic on.", [
    "We stop and agree the next step before we react to an incident.",
    "We keep our voices steady when things go wrong.",
  ]),
  value("fun", "Fun", "We enjoy the work and each other's company.", [
    "We make time to celebrate small wins.",
    "We start some meetings with a quick game or story.",
  ]),
];

/** A deck value's card, or undefined for an id that isn't one (a value of someone's own). */
export function valueDef(id: string): ValueCard | undefined {
  return VALUES_DECK.find((v) => v.id === id);
}

/**
 * A value of the team's own, without AI: a line with a part to fill in, so
 * it can't be sent until someone says what the team does.
 */
export const ownValueLine = (name: string) =>
  `We show ${name.replace(/\s+/g, " ").trim()} when we [say what we do].`;

/* ── The sorts' boards ────────────────────────────────────────────── */

/** The motivator sort without a change: one ranked column, every card placed. */
export const MOTIVATOR_ORDER_LAYOUT: BoardLayout = {
  id: "motivators",
  name: "My motivators",
  columns: [{ id: "order", label: "Most important at the top" }],
  ranked: true,
  placeAll: true,
  cardMax: 10,
};

/** The motivator sort against a change: the same column, with how the change moves each card. */
export const MOTIVATOR_LAYOUT: BoardLayout = {
  ...MOTIVATOR_ORDER_LAYOUT,
  shift: {
    min: -1,
    max: 1,
    label: "How the change moves it",
    down: "Less of it",
    up: "More of it",
    none: "No change",
  },
};

/** A person's values in three piles; a card left in the tray isn't counted. */
export const VALUES_PILE_LAYOUT: BoardLayout = {
  id: "values",
  name: "My values",
  columns: [
    { id: "most", label: "Matters most" },
    { id: "some", label: "Matters some" },
    { id: "less", label: "Matters less" },
  ],
  tray: { label: "Not sorted yet" },
  cardMax: 34,
};

/** A person's top five, from their "Matters most" pile (the tray). */
export const VALUES_TOP_LAYOUT: BoardLayout = {
  id: "top-five",
  name: "My top five",
  columns: [{ id: "top", label: "My top five", max: 5 }],
  ranked: true,
  tray: { label: "Matters most" },
  cardMax: 34,
};
