/** Shapes of a comic story as pages see it. No server imports, safe anywhere. */

export type ComicCollection = "book" | "weekly";

export interface DialogueLine {
  speaker: string;
  line: string;
}

export interface Panel {
  /**
   * Storage path of the 1536 px file, loaded only when a panel opens full screen.
   * A picture no wider than 768 px is stored once, at its own size, so this is
   * the same file as pathSmall: most weekly editions' panels are.
   */
  pathFull: string;
  /** Storage path of the 768 px file: what every page loads. */
  pathSmall: string;
  /** Real dimensions, so a panel holds its space while it loads. */
  width: number;
  height: number;
  /** What the panel shows, for people who can't see the art. */
  alt: string;
  /** Speech is baked into the art, so it's repeated here as text. */
  dialogue: DialogueLine[];
  /** Words on signs and screens in the art. */
  signs: string[];
}

export interface Story {
  ep: number;
  collection: ComicCollection;
  title: string;
  lesson: string;
  squadQuestion: string;
  castNames: string[];
  themes: string[];
  panels: Panel[];
  sharePath: string | null;
  bookPage: number | null;
  /** The id it was imported under, such as a weekly edition's "AAW-004"; null when it has none. */
  sourceId: string | null;
  /** The "Try this week" line (migration 0035); null when the story has none. */
  tryAction: string | null;
  releaseAt: string;
  updatedAt: string;
}

/**
 * All the gallery and the feed ever see of a story's art: its 768 × 403 cover,
 * else its first panel's 768 file.
 */
export type StoryCover = Pick<Panel, "pathSmall" | "width" | "height">;

/**
 * One story as a flashcard: its title, and the lesson and what to take to the
 * team: its "Try this week" line when it has one, else its question.
 */
export interface StudyCard {
  ep: number;
  title: string;
  lesson: string;
  /** Empty for a weekly edition, which has a Try line instead. */
  question: string;
  /** A weekly story's "Try this week" line; none for the book's, or a story without one. */
  tryAction?: string | null;
  /** Its first panel, on the card's front; none when the art can't load. */
  cover?: StoryCover | null;
}

/** One gallery card: enough to find a story, not enough to read it. */
export interface StorySummary {
  ep: number;
  title: string;
  lesson: string;
  castNames: string[];
  themes: string[];
  /** The id it was imported under, as on Story. */
  sourceId: string | null;
  /** Its 768 × 403 cover, else its first panel's 768 file; none when the art can't load. */
  cover: StoryCover | null;
  releaseAt: string;
  updatedAt: string;
}
