"use client";

import { create } from "zustand";
import type { CommentFilter } from "../lib/comment-list";

/**
 * The board's sheets and panels, one open at a time: the AI insights, a
 * comment thread, a card's details, Activity, the board as a list, its Frames and Comments, its earlier versions, and the Share, Import and
 * Templates dialogs; many stickies at once (many-stickies-dialog); and a compact board's own sheets, opened from its
 * top bar: its Boards, the People on it and its Board menu, from its
 * thumb dock: Tools, the Pen's colour and width and the Sticky's colour, and from its selection
 * bar: the selection's Style and More; the selection's Send to… (its
 * menus, More, the AI's extracted actions); the Keyboard shortcuts
 * ("?", the Board menu with a mouse); a wider board's Help panels
 * (help-menu: how Canvas works, the next step); and the session timer's, the dot
 * vote's and private writing's, for its facilitators (session-timer-sheet,
 * dot-vote-sheet, private-writing-sheet). Not
 * Find: a small bar, not a sheet,
 * which stays open beside whichever one is.
 */
export type BoardSheetId =
  | "ai"
  | "comments"
  | "cardDetail"
  | "activity"
  | "frames"
  | "list"
  | "commentList"
  | "versions"
  | "share"
  | "import"
  | "templates"
  | "boards"
  | "people"
  | "board"
  | "tools"
  | "pen"
  | "sticky"
  | "manyStickies"
  | "style"
  | "more"
  | "sendTo"
  | "shortcuts"
  | "howItWorks"
  | "nextStep"
  | "sessionTimer"
  | "dotVote"
  | "privateWriting";

/**
 * Modes the board's touch chrome switches, apart from the canvas store:
 * that one is persisted and synced across devices, and none of these
 * should outlive the session or follow the user to another screen.
 *
 *  - `selectMore` — each pressed object joins the selection (a selected
 *    one leaves it on a tap) instead of replacing it: Shift for a finger.
 *    Turned on from the board's long-press menu; the status slot's Done
 *    (board-status-slot) turns it off. The board resets it on a board switch and whenever the
 *    tool leaves Select.
 *  - `keepToolLocked` — the Tools sheet's "Keep tool selected": a used
 *    tool stays armed, whatever the pointer, while the board is compact
 *    (where the switch is; lib/tool-catalog's toolStaysArmed).
 *  - `keepProportions` — the More sheet's "Keep proportions": a resize
 *    handle keeps the object's shape, as Shift does with a mouse, while
 *    the board is compact (where the switch is). Null until the switch is
 *    used: then a finger's photo or embed keeps its shape and the
 *    rest don't; true or false is the user's choice, for every object
 *    (lib/resize-proportions).
 *  - `boardPointer` — the pointer type of the board's last press
 *    ("touch", "pen" or "mouse"; null before one): the pointer working
 *    it, whose resize the More sheet's switch shows until it's used. A
 *    screen's primary pointer can be another (a touch laptop's mouse).
 *  - `sheet` — the one sheet or panel open over the board. They used to
 *    be separate flags, so the drawers opened over each other and one
 *    Escape closed all of them; now opening one closes the one before,
 *    and an Escape closes just that one. A comment thread and a card's
 *    details carry their id here (`commentThreadId`, `cardDetailId`):
 *    setting one opens its sheet, and closing the sheet clears it.
 *    `sheetFocus` is false when the sheet opened without the user asking
 *    (the AI panel coming back on load), so it leaves focus where it is.
 *  - `commentFilter` — which of the Comments panel's lists is showing: the
 *    board shows resolved threads' pins only while it's the resolved one.
 *  - `findOpen` — the Find bar, open or not. Beside the one sheet rather
 *    than in its slot: opening Find closes nothing, and a sheet opening
 *    (a comment pin found with it) leaves the search as it was.
 *  - `frameAloneId` — the More sheet's "Move frame alone": the frame
 *    whose next drag leaves what it holds where it is (a finger's Alt-
 *    drag), once. The status slot says so with a Cancel; the drag that
 *    moves it uses it up, and so does the frame leaving the selection.
 *  - `voteSetupId` — the vote just placed here, which asks what kind it
 *    is (objects/voting-object) until one is picked or it's left.
 *  - `dockColumn` — the compact board's dock stands as a column down its
 *    side (use-board-bottom-row: the board is wider than it is tall).
 *    Sheets then open as side sheets beside it, whatever the screen's
 *    own orientation says (canvas-sheet), so the two never disagree.
 */
interface BoardChromeState {
  selectMore: boolean;
  keepToolLocked: boolean;
  keepProportions: boolean | null;
  boardPointer: string | null;
  sheet: BoardSheetId | null;
  sheetFocus: boolean;
  commentThreadId: string | null;
  cardDetailId: string | null;
  commentFilter: CommentFilter;
  findOpen: boolean;
  frameAloneId: string | null;
  voteSetupId: string | null;
  dockColumn: boolean;
  setSelectMore: (v: boolean) => void;
  setKeepToolLocked: (v: boolean) => void;
  setKeepProportions: (v: boolean | null) => void;
  setBoardPointer: (pointerType: string) => void;
  /** Open `id` as the board's one sheet, closing whatever was open. */
  openSheet: (id: BoardSheetId, opts?: { focus?: boolean }) => void;
  /** Close the open sheet; with an id, only if that one is open. */
  closeSheet: (id?: BoardSheetId) => void;
  /** Open a comment thread's sheet, or close it with null. */
  openCommentThread: (threadId: string | null) => void;
  /** Open a card's details, or close them with null. */
  openCardDetail: (cardId: string | null) => void;
  setCommentFilter: (filter: CommentFilter) => void;
  setFindOpen: (open: boolean) => void;
  setFrameAloneId: (id: string | null) => void;
  setVoteSetupId: (id: string | null) => void;
  setDockColumn: (column: boolean) => void;
}

const NO_SHEET = {
  sheet: null,
  sheetFocus: true,
  commentThreadId: null,
  cardDetailId: null,
} as const;

export const useBoardChromeStore = create<BoardChromeState>()((set, get) => ({
  selectMore: false,
  keepToolLocked: false,
  keepProportions: null,
  boardPointer: null,
  ...NO_SHEET,
  commentFilter: "open",
  findOpen: false,
  frameAloneId: null,
  voteSetupId: null,
  dockColumn: false,
  setSelectMore: (v) => set({ selectMore: v }),
  setKeepToolLocked: (v) => set({ keepToolLocked: v }),
  setKeepProportions: (v) => set({ keepProportions: v }),
  setBoardPointer: (pointerType) => {
    if (get().boardPointer !== pointerType) set({ boardPointer: pointerType });
  },
  openSheet: (id, opts) => {
    const focus = opts?.focus ?? true;
    const s = get();
    if (s.sheet === id && s.sheetFocus === focus) return;
    set({
      sheet: id,
      sheetFocus: focus,
      commentThreadId: id === "comments" ? s.commentThreadId : null,
      cardDetailId: id === "cardDetail" ? s.cardDetailId : null,
    });
  },
  closeSheet: (id) => {
    const s = get();
    if (s.sheet === null || (id !== undefined && s.sheet !== id)) return;
    set(NO_SHEET);
  },
  openCommentThread: (threadId) => {
    if (threadId === null) {
      get().closeSheet("comments");
      return;
    }
    set({ sheet: "comments", sheetFocus: true, commentThreadId: threadId, cardDetailId: null });
  },
  openCardDetail: (cardId) => {
    if (cardId === null) {
      get().closeSheet("cardDetail");
      return;
    }
    set({ sheet: "cardDetail", sheetFocus: true, cardDetailId: cardId, commentThreadId: null });
  },
  setCommentFilter: (commentFilter) => set({ commentFilter }),
  setFindOpen: (open) => {
    if (get().findOpen !== open) set({ findOpen: open });
  },
  setVoteSetupId: (id) => {
    if (get().voteSetupId !== id) set({ voteSetupId: id });
  },
  setFrameAloneId: (id) => {
    if (get().frameAloneId !== id) set({ frameAloneId: id });
  },
  setDockColumn: (column) => {
    if (get().dockColumn !== column) set({ dockColumn: column });
  },
}));
