/**
 * The board's stacking order, named in one place.
 *
 * The values grew one at a time, from 5 to 10000, so a new layer had to
 * guess where it fitted (and the selection handles still paint over the
 * board's own chrome). This is the first step to a real scheme: every layer
 * the canvas and the guest board set is named here with the value its call
 * site used before. Nothing moves yet. The next step makes the board
 * viewport its own stacking context and compresses the in-viewport values,
 * which needs only this file and the visual check of each layer.
 *
 * A string is a Tailwind class for `className`, written out in full so the
 * content scan sees it (the scan reads src/app). A number is for an inline
 * `style.zIndex`. test/canvas/board-layers.test.ts keeps literal z values
 * out of the canvas and guest folders, so a new layer is added here.
 *
 * Local stacking inside one object or one panel (a table's header row over
 * its cells, a list inside the comment drawer) stays where it is: it can't
 * reach the board's layers.
 */
export const BOARD_Z = {
  // ── The stage around the board (classes) ──
  /** The "Start your board" card on an empty board. */
  emptyCard: "z-[5]",
  /** The touch tips under the board toolbar. */
  touchTips: "z-[6]",
  /** The tool rail (ToolbarLeft). */
  toolRail: "z-10",
  /** The board toolbar (ToolbarTop). */
  boardToolbar: "z-10",
  /** The tag filter row under the board toolbar. */
  tagFilter: "z-10",
  /** Zoom, Undo / Redo and full-screen bars. */
  zoomControls: "z-10",
  /** The mini-map. */
  miniMap: "z-10",
  /** The voice button in the stage's top-right corner. */
  voiceCorner: "z-20",
  /** "Read-only view" / "Commenter view" badge. */
  roleBadge: "z-20",
  /** Presence avatars in the top-right corner. */
  presenceChips: "z-20",
  /** "Click the source object…" while the Connector tool is armed. */
  connectorBanner: "z-20",
  /** The Find bar. */
  findBar: "z-30",
  /** The AI insights panel. */
  aiPanel: "z-30",
  /** The activity stream panel. */
  activityPanel: "z-40",
  /** Presentation mode's "No frames to present" card. */
  presentationEmpty: "z-40",
  /** The comment thread drawer. */
  commentDrawer: "z-[60]",

  // ── Inside the board viewport (inline style.zIndex) ──
  /** Presentation mode's lightbox over the board. */
  presentation: 40,
  /** The Diagrams shape menu beside the tool rail. */
  diagramPicker: 60,
  /** Comment pins on the board. */
  commentPins: 9990,
  /** Spotlight: the dimmed board around the spotlit rect. */
  spotlight: 9993,
  /** A collaborator's selection outline. */
  remoteSelection: 9994,
  /** The cursor-chat input. */
  chatComposer: 9994,
  /** A collaborator's cursor and its chat bubble. */
  remoteCursor: 9995,
  /** Wet ink: the stroke being drawn, before it commits. */
  wetInk: 9995,
  /** Floating emoji reactions. */
  reactions: 9996,
  /** AI cluster outlines. */
  clusters: 9996,
  /** Snap guides while dragging. */
  alignGuides: 9997,
  /** The align and distribute bar. */
  alignToolbar: 9997,
  /** The property bar over a selection. */
  propertyPanel: 9997,
  /** "Selecting more · Done" while Select more is on. */
  selectMorePill: 9997,
  /** The selection's outline. */
  selectionOutline: 9998,
  /** The marquee and the lasso. */
  marquee: 9999,
  /** The ring under a finger held on the board (the long-press). */
  holdRing: 9999,
  /** The stem from a selection to its rotation handle. */
  rotationStem: 9999,
  /** Resize and rotation handles. */
  handles: 10000,
  /** "Lasso full" note at the lasso's end. */
  lassoFullNote: 10000,
  /** The object menu (long-press / right-click). */
  objectMenu: 10000,
  /** The board's long-press menu (Paste, Add sticky here, Fit …). */
  boardMenu: 10000,

  // ── Over the page (classes) ──
  /** The property bar's Tags popover. */
  tagsPopover: "z-[9998]",
  /** The card detail dialog. */
  cardDetail: "z-[9999]",
  /** The "Listening" pill while the mic is open. */
  voiceListening: "z-[9999]",
  /** Hand-built canvas dialogs (Share, Import, Templates) and voice errors. */
  modal: "z-modal",
  /** The guest board's tool rail and zoom controls. */
  guestChrome: "z-overlay",
  /** The scrim under a half or full board sheet (a tap on it closes the sheet). */
  boardScrim: "z-[39]",
  /** A board sheet or panel (CanvasSheet), in the board's portal host. */
  boardSheet: "z-40",
} as const;
