/**
 * The board's stacking order, named in one place.
 *
 * The values grew one at a time, from 5 to 10000, so a new layer had to
 * guess where it fitted, and the selection handles painted over the
 * board's own chrome. Now there are three groups:
 *
 *  - The stage around the board: its toolbars and bars, over the board.
 *  - Inside the board viewport. The viewport (role="application" in
 *    whiteboard-canvas) is `isolate`, its own stacking context, so nothing
 *    in it can reach the stage's chrome whatever its value, and the values
 *    run 1-20, in the order they had before. A handle can't paint over a
 *    toolbar any more; anything that must stand over the chrome renders
 *    out of the viewport, into the board's portal host.
 *  - The board's surfaces, in the portal host at the end of <body>
 *    (components/board-portal-host): its sheets, drawers, the card's
 *    details and Send to… over the page, an open mic's pill over them, all under Amr
 *    (z-50) and the site header (the pill goes over his phone sheet, at
 *    the top); its menus over everything, as before.
 *
 * Presentation mode is a lightbox inside the viewport, so the stage's
 * chrome isn't rendered while presenting (it would paint over it).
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
  /** The tool rail (ToolbarLeft). */
  toolRail: "z-10",
  /** The bars over a wider board's top edge (board-bar, session-bar). */
  boardToolbar: "z-10",
  /** The tag filter row under the top bars. */
  tagFilter: "z-10",
  /** The bottom-right bar: View, zoom, Help and Amr. */
  zoomControls: "z-10",
  /** A compact board's bottom row: the thumb dock or the selection bar. */
  bottomRow: "z-10",
  /** A compact board's top bar (board-top-bar), over the rail and its tips. */
  topBar: "z-20",
  /** The Find bar. */
  findBar: "z-30",
  /** The Diagrams shape menu beside the tool rail (inside the rail's own layer). */
  diagramPicker: 60,
  /** Hand-built canvas dialogs (Share, Import, Templates). */
  modal: "z-modal",
  /** The guest board's tool rail and zoom controls. */
  guestChrome: "z-overlay",

  // ── Inside the board viewport (its own stacking context; 1-20) ──
  /** The touch tips under the top bars. */
  touchTips: "z-[1]",
  /** The mini-map. */
  miniMap: "z-[2]",
  /** Presence avatars in the top-right corner. */
  presenceChips: "z-[3]",
  /** "Click the source object…" while the Connector tool is armed. */
  connectorBanner: "z-[3]",
  /** A guest's "Syncing board…" / "Waiting for the host…" while its board comes. */
  syncState: "z-[3]",
  /** Presentation mode's lightbox over the board. */
  presentation: 4,
  /** Presentation mode's "No frames to present" card. */
  presentationEmpty: "z-[4]",
  /**
   * A collaborator's selection outline: under the comment pins, which are
   * rendered after it. A pin sits on its object's corner, and the outline
   * ran through the number in it.
   */
  remoteSelection: 5,
  /** Comment pins on the board. */
  commentPins: 5,
  /** Spotlight: the dimmed board around the spotlit rect. */
  spotlight: 6,
  /** The cursor-chat input. */
  chatComposer: 7,
  /** A collaborator's cursor and its chat bubble. */
  remoteCursor: 8,
  /** Wet ink: the stroke being drawn, before it commits. */
  wetInk: 8,
  /** The laser pointer's fading trails, everyone's (laser-layer): over the presentation's lightbox. */
  laser: 8,
  /** Floating emoji reactions. */
  reactions: 9,
  /** AI cluster outlines. */
  clusters: 9,
  /** Who wrote the sticky a mouse rests on (author-tag). */
  authorTag: 9,
  /**
   * The board's session timer, top centre (session-timer-pill): over the
   * presentation's lightbox and the cursors, so it shows for everyone
   * while presenting too; under the selection's bars and handles.
   */
  sessionTimer: 9,
  /** Snap guides while dragging. */
  alignGuides: 10,
  /** The property bar over a selection. */
  propertyPanel: 10,
  /** The selection's outline. */
  selectionOutline: 11,
  /** The marquee and the lasso. */
  marquee: 12,
  /** The ring under a finger held on the board (the long-press). */
  holdRing: 12,
  /** The stem from a selection to its rotation handle. */
  rotationStem: 12,
  /** Resize and rotation handles. */
  handles: 13,
  /** A picture being cropped (image-cropper): over the board and what's on it. */
  imageCrop: 13,
  /** "Lasso full" note at the lasso's end. */
  lassoFullNote: 13,
  /**
   * The status slot ("Selecting more · Done", "Pen on · Done";
   * board-status-slot): over the handles, so a selection reaching the
   * board's bottom edge never hides the button that ends it.
   */
  statusSlot: 14,
  /** A guest's first-run role card with a mouse, above the status slot (guest-first-run). */
  roleCard: 14,
  /**
   * The edit bar while an object's text is edited on a compact board
   * (edit-accessory-bar): in the bottom row's place, above the keyboard,
   * over the handles of what's edited.
   */
  editAccessoryBar: "z-[15]",

  // ── The board's surfaces, in the portal host ──
  /** The scrim under a half or full board sheet (a tap on it closes the sheet). */
  boardScrim: "z-[39]",
  /** A board sheet or panel (CanvasSheet): AI, comments, Activity. */
  boardSheet: "z-40",
  /** The card detail dialog. */
  cardDetail: "z-40",
  /**
   * A board dialog in the portal host (Send to…): its backdrop over the
   * page and the board's sheets (an open AI panel), and under Amr (z-50)
   * and the site header, who stay in reach. `modal` is for the dialogs
   * rendered in place, held under both by the tool page's `isolate`.
   */
  boardDialog: "z-[41]",
  /**
   * An open mic's "Listening" pill and its errors (voice-input-button): over
   * the board's sheets and the card's details, so an open mic is never out
   * of sight, and under Amr (z-50), who is never painted over.
   */
  voiceListening: "z-[45]",
  /**
   * The same while Amr's phone sheet is open (z-50, the site header's z-100
   * while compact, or while a notice of the app's is up): over it, at the top
   * where the toasts go, as he docks at its foot.
   */
  voiceOverAmrSheet: "z-[9999]",
  /** The object menu (long-press / right-click). */
  objectMenu: 10000,
  /** The board's long-press menu (Paste, Add sticky here, Fit …). */
  boardMenu: 10000,
  /** A phone's zoom menu and a tablet rail's tool flyouts. */
  chromeMenu: 10000,
  /**
   * The property bar's popovers and its ⋯ menu (colour, text colour, size,
   * tags), out of the bar: its sideways scroll would cut them off.
   */
  barPopover: 10000,
} as const;

/** The layers inside the board viewport, which run 1-20 (board-layers.test pins this). */
export const IN_VIEWPORT_LAYERS = [
  "touchTips",
  "miniMap",
  "presenceChips",
  "connectorBanner",
  "syncState",
  "presentation",
  "presentationEmpty",
  "commentPins",
  "spotlight",
  "remoteSelection",
  "chatComposer",
  "remoteCursor",
  "wetInk",
  "laser",
  "reactions",
  "clusters",
  "authorTag",
  "sessionTimer",
  "alignGuides",
  "propertyPanel",
  "selectionOutline",
  "marquee",
  "holdRing",
  "rotationStem",
  "handles",
  "lassoFullNote",
  "statusSlot",
  "roleCard",
  "editAccessoryBar",
] as const satisfies readonly (keyof typeof BOARD_Z)[];
