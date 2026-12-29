# Design DNA: the Agile at Work comic

> The look of the Agile Toolkit. It comes from the comic's bible: "mature soft hand-inked" art with "confident fine dark outlines", "restrained warm watercolour washes", a "lightly textured off-white" setting and sentence-case hand lettering. The page paper carries that texture as a still grain in Comic and Night (section 1). The source of truth for values is `src/app/globals.css` and `tailwind.config.ts`; this document explains the rules.

---

## 1. Philosophy

**Style:** a warm, grown-up workplace comic.

**Not:** loud superhero. No halftone burst backgrounds, no ALL-CAPS display type, no starbursts. Also not the old look: no glass, no glow, no gradient blobs, no neon, no noise overlay, no particle field. The one texture is a still paper grain from `lib/ink/grain.ts`: the page's own background in Comic and Night, and the faces of a drawn book (the comic intros' books and the /book cover). It is never animated, never fixed, never a layer or pseudo-element laid over content or over the whole screen, never on a panel, card or anything that holds data, and absent in high contrast and print. Grain that moves, or that is laid over content, is the banned noise overlay.

The page is paper, the lines are ink, and colour is a wash used sparingly. A panel is drawn with a pen, so its corners are slightly uneven and its shadow is a hard offset, not light falling. Panels, cards and anything that holds data are flat paper on the grained page; tools are data-heavy, so everything that holds data stays plain and legible at small sizes. Comic light is allowed on a drawn book and, during an intro, on the poster's title window and on a page as it turns or lifts: a flat shade of the shadow ink (in Night, a flat lightening in the text ink) with one clear slanted stripe, changing in steps, and a flat, hard-edged ground shadow under the book or under a cast figure. Never a gradient, never a glow.

---

## 2. Modes

| Mode | Class | Name in the UI | Paper | Ink |
| --- | --- | --- | --- | --- |
| Default | `.light` | Comic | `#f7f1e6` warm off-white | `#1d1a18` |
| Dark | `.dark` (and `:root`) | Night | `#13161e` deep ink-blue | `#f5efe4` chalk |
| Accessibility | `.hc` | High contrast | `#000000` | `#ffffff` |

- With nothing stored, a visitor gets Comic. A stored `ae-theme` is kept. "System" picks Comic or Night from the OS.
- The header button cycles Comic, Night, High contrast. Settings → Appearance also offers System.
- High contrast stays maximally legible: no offset shadows, no paper grain, no comic light, no ground shadow or page-edge lines, plain Inter for headings, plain corners, underlined links, heavy focus rings.
- High contrast has a warning colour of its own, an orange: it was the accent's yellow, and a warning looked like something chosen. A tinted edge (`border-warning/30`) takes the whole colour there.
- `THEME_COLORS` in `lib/theme/boot-script.ts` must equal each mode's `--bg` (`test/theme/theme.test.ts` checks it).

---

## 3. Colour

Sampled with Pillow from twelve panels of Batch 1 Volume 2, then darkened (Comic) or lifted (Night) until each one clears the contrast rule in section 7.

| Token | Comic | Night | Sampled from |
| --- | --- | --- | --- |
| `--bg` | `#f7f1e6` | `#13161e` | Paper; the suits' navy |
| `--card`, `--bg2` | `#fffcf5` | `#1b1f2a` | Balloon white |
| `--surface` | `#fdf9f0` | `#1e2330` | |
| `--surface-deep` | `#f1eadd` | `#0e1117` | Sticky-note cream, form fills |
| `--text` | `#1d1a18` | `#f5efe4` | Ink |
| `--sub` | `#574e44` | `#bdb4a6` | Muted text |
| `--border` | `#2b2622` | `#a39b8e` | The outline |
| `--rule` | `#d8cfbf` | `#3a4050` | The quieter line: table rows, chart grids, `divide-border` |
| `--input` | `#574e44` | `#a39b8e` | Field edges |
| `--accent` | `#873a16` | `#eda86a` | Fox rust |
| `--accent2` | `#1c4f94` | `#94b8e6` | Lanyard blue |
| `--accent3` | `#6a3560` | `#d3a6cd` | Plum |
| `--success` | `#1c5f3d` | `#86cf74` | Office plants |
| `--warning` | `#6f510c` | `#e3c16e` | Ochre |
| `--danger`, `--destructive` | `#9c1c2e` | `#f2939b` | The tie's red, cooled so it stays apart from rust |
| `--info` | `#174f9c` | `#8fb9ee` | Lanyard blue |
| `--neon-green` | `#4c5b20` | `#b4c96a` | Moss. Name kept for `accent-green` |
| `--neon-amber` | `#784a10` | `#ecb45f` | Wood. Name kept for `accent-amber` |
| `--neon-magenta` | `#8a2a54` | `#ec94b8` | Dark plum. Name kept for `accent-magenta` |
| `--chart-1` … `--chart-5` | blue, plum-pink, green, amber, violet | same hues, lifted | Each keeps the hue `lib/roadmap/palette.ts` promises |

Rules:

- Use tokens in classes (`text-accent`, `bg-warning/10`), never hex. `check:ui` flags brand hexes in class names, old and new.
- Colours kept as hex in data (retro columns, tool status maps) go through `themed()` and `tint()` from `lib/utils/theme-color.ts`.
- Own-colour text sits on a tint of at most `/20`. `check:ui` flags anything stronger.

**Deliberate exceptions.** A saved Canvas board holds its own colours, and new text and pen default to near-white, which can't be read on paper. So `.board-stage` keeps Night's tokens in Comic too: a dark ground like a blackboard in the room, with its toolbars and selection colour following those tokens. Holiday art keeps its own colours. Kudos cards keep the printed Agile at Work cards' colours and fixed inks, on white paper, in every mode.

---

## 4. Line and shadow

- **Line width is a token** because a colour can't set it. Tailwind's plain `border` reads `--line-w` (1.5px, so one device pixel on a 1× screen and three on a 2× phone). Panels read `--panel-w` (2px). `border-2` and friends are as ever.
- **`--border` is solid.** Dividers inside dense data use `border-rule` or `divide-border` (both `--rule`) so a table doesn't turn into bars.
- **Shadows are hard offsets:** `--shadow-1` to `--shadow-6`, wired to Tailwind's `shadow-sm`, `shadow`, `shadow-md`, `shadow-lg`, `shadow-xl`, `shadow-2xl`, and to the old `shadow-glow*`, `shadow-card` and `shadow-modal` keys. `shadow-neon-*` are 2px offsets in the colour the name promises. Form fields, switches and slider thumbs carry no shadow.
- **Radii are small:** 2–12px. `rounded-full` stays for avatars, dots and bars. Nothing else is pill-shaped.
- **Balloon and caption corners are tokens.** `--balloon-radius-page` keeps a page balloon (`EmptyState`, the VIP intro) round. `--balloon-radius` is Amr's own balloon's (`.balloon[data-tail]`): uneven, with every component at 12px or less, so a one-line balloon is never a pill. `--caption-radius` leaves a caption box all but square. High contrast sets both balloon radii to 4px and the caption's to 2px.
- `backdrop-blur-*` emits nothing (`corePlugins.backdropBlur: false`).

---

## 5. Lettering

| Alias | Face | Used for |
| --- | --- | --- |
| `font-display` | Shantell Sans (`--font-hand`, through `--font-display-face`) | Page `h1`s (a base rule catches every one), card, dialog and section titles, page speech balloons |
| `font-sans` | Inter | Body text and controls |
| `font-data`, `font-mono` | JetBrains Mono | Tables, numbers, code. Never hand-lettered |
| `font-serif` | Source Serif 4 | A couple of decorative spots, not preloaded |

Shantell Sans is drawn from a marker hand in real upper and lower case, close to the comic's balloon lettering and steady enough to read at heading sizes. It's variable (300–800), so `font-semibold` and `font-bold` are real weights. Keep headings in sentence case. `Eyebrow`, `.label-mono` and `.tag-mono` are sentence case too. All fonts are self-hosted by `next/font` with `display: swap`.

---

## 6. Components

- **`.panel`** (globals.css): paper fill, ink outline, uneven pen corners, hard shadow. `Card`, `ToolCard`, job cards, dialogs and page headers use it. It's in the components layer, so a call site's `border-*`, `bg-*`, `rounded-*` or `shadow-*` wins.
- **Page headers** (`PageHeader`, `ToolPageWrapper`, the History, Insights and Team pages) are panels with a hand-lettered title.
- **Buttons:** variants live in `ui/button.tsx`. Inked variants have an outline and a small shadow that grows on hover. On press every variant shrinks 3% (the `scale` property, never `transform`) and springs back on release; inked variants also move 1px into their shadow. High contrast and reduced motion keep only the inked 1px press. Ghost and link variants have no outline or shadow. `.active-press` owns the press and the transition list; rows and cards that open something press and spring back the same way (`.active-press`, `.card-press`). Hovers tint (`hover:bg-accent/10`), they never fill with accent.
- **Links** are underlined at rest in every mode: accent and muted text are almost the same lightness, so colour can't mark them. Links in `p`, `dd` and `figcaption`, and anything with `hover:underline`, get it from the base layer. A pill or a nav item opts out with `no-underline`.
- **Field focus** is a 2px `--ring` outline outside the edge, from the base layer, on every input, textarea, select and combobox. A Canvas board keeps its own editors.
- **Text boxes** (`ui/textarea.tsx`) grow with what is typed, up to 24rem, and `rows` is the least they show. A box is never a slot whose last line is cut.
- **Rows that slide sideways** (`SlideX`, `components/shared/slide-x.tsx`, and `TabsList`) fade at the end that hides more, and open at the piece that matters now (`current`, `SLIDE_CURRENT`). A row that can wrap wraps instead.
- **Severity labels and series** use `SEVERITY_SCALE` (`lib/utils/severity-color.ts`): four tokens that stay apart in all three modes. Don't map severities through `themed()`, which folds high and medium into one colour.
- **Identity colours** (`lib/squads/colors.ts`) are bright in every mode. Words on them use `IDENTITY_INK`. A person's name stays in page text, with a coloured dot beside it.
- **Speech balloons** (`.balloon`, `EmptyState`): a still picture of Amr (`AmrStill`, lazy loaded, alt text, no animation), standing on a small watercolour wash, beside a balloon holding the tool's own message. `picture` names the one that shows what the message is about; without it he stands in his `waiting` frame, a crop of the live sheet, which phones leave out because the corner Amr already says that much. Don't write new lines for Amr.
- **Amr's screen pictures** (`lib/mascot/pictures`, one file each, built by `scripts/build-mascot-ux.py`): what a state of the page looks like, said by him: nothing found, waiting for the host, over the limit, all done. In a balloon through `EmptyState`; beside any other message through `AmrBeside`, where he is decorative and the words stay as they were. In the page's flow, never fixed, never moving, never in a row that repeats, a chart, a toast or his own panel. One to a message, and one to a screen where it can be helped: he stands in for the icon or drawing that was there, not next to it. Save-Data leaves him out.
- **Amr's panel** (the tool finder, his scenes, and his bubble outside it; parts in `components/agent/comic`): the live Amr stands beside it, so there is no `AmrStill` or second Amr in it. A balloon (`.balloon[data-tail]`) holds only Amr's own lines, in Inter, and its tail points at the real Amr: his bubble names the edge. A note or an error is a narration caption (`.comic-caption`) in Inter, told in the third person ("Amr's panel ran into a problem…"), never a new first-person line for Amr; an error takes the danger line and says what went wrong in words. The panel's header carries a lettered name plate, always "Amr" (`.comic-name-plate`). Where his figure hasn't loaded or has failed, an "Ask Amr" launcher plate in the same lettered style (`.comic-name-plate[data-launcher]`, not a balloon) stands in his corner, still draggable. The panel has its own tail on the edge that faces him, hidden whenever it can't point at him (while he is carried or docked in the phone sheet, while the keyboard is up, or while the launcher plate stands in for him). High contrast keeps plain corners, no plate tilt or shadow, and the tails as plain ink. Forced colours hide the tails.
- **Amr in the corner** stays visible on every page and stays draggable. On phones space is kept for Amr at the bottom, or just under the header if Amr is dragged up: `mascot-assistant.tsx` publishes its height on `<html>` as `--amr-band-bottom` and `--amr-band-top` (and `--amr-band-top-edge` for things placed against the viewport). Nothing is drawn there and the page shows behind Amr; main's padding and the scroll padding keep content clear of it, and anything pinned to the bottom of the screen adds `--amr-band-bottom`. He is never taken off the page, not even while a page field has the phone's keyboard (what he has to say waits instead). On a phone held upright his panel opens as a full-height sheet between the header and the keyboard, and he docks in its bottom corner on his side at his phone size, never scaled and still draggable; the page behind it holds still until it closes. Anything else that opens over it (the navigation, search, Activity, the account menu, the Kudos beacon) closes it first, so two never stack, and while it is open toasts sit over the site header, one at a time (just under the sheet's own header row once a keyboard makes it compact and it starts over the site header). Beside his panel in the other layouts (the floating card, the side panel of a short screen), toasts take the corner across from him; beside the side panel they keep to the strip it leaves, and what can wait waits when that strip is too narrow for one. While a comic intro plays, Amr is behind it for those seconds, and the intro itself shows Amr. While home's opening plays (§8) he is on its stage, and his corner shows the "Ask Amr" name plate, which opens his panel as ever; he comes back to his corner by himself, at once when he is asked for or the panel is scrolled away. There is never a second live Amr on the page. During a page change Amr, Amr's speech bubble and panel, and the docked timer are lifted out of the moving picture: they stay where they are, fully opaque, live and on top.
- **App notices** stand in the page's flow: above the header the storage banner (the browser stopped saving, or this page stopped syncing until it reloads) and a newer copy kept aside, just under it the slim one about sync (signed out, or paused). Each place is a `ShellNotices` (`components/layout/shell-notices.tsx`), and their height together is on `<html>` as `--shell-notice-h`. It is unset without one, so read it as `var(--shell-notice-h, 0px)`. A page that scrolls has room for them. The canvas doesn't scroll, so its board, its sheets and dialogs and Amr's panel take that height off as well as `--header-h`. On a page that scrolls the header is back at the top once the notices have scrolled away, so anything else that hangs from it should measure where it ends (`readHeaderBottom()`, `lib/layout/use-visible-area.ts`); the Activity panel, the top toasts and the moment chip don't yet. On a board page the notices above the header have half the screen at most and the one under it a quarter, and scroll in it; on a phone they take turns (the one under the header once those above are closed) and leave the board 14rem, enough for its dock to show Amr, down to a line of their own. While presenting only the storage banner stays, with the Exit button under it; a wall view or a room's big screen covers it, and keeps Exit in its corner.
- **Sound** stays off by default.

---

## 7. Contrast

`test/design/theme-contrast.test.ts` parses all three modes from `globals.css` and checks:

- Text, accent and status colours on their own 0–20% tints over `--card`, `--bg`, `--surface` and `--surface-deep`: 4.5:1.
- `--sub` on every surface: 4.5:1. Words on solid primary and destructive fills: 4.5:1.
- `--border` and `--input` on every surface, and each chart series on the paper: 3:1, with all five series distinct.

Lighthouse accessibility must stay at 0.95 or above.

---

## 8. Motion and performance

- Motion is small and physical: a panel lifts 1px, a button presses flat and springs back, and a thing you let go of settles with one small overshoot. Movement uses the shared easing and duration tokens (globals.css, MOTION FOUNDATIONS; `lib/motion/tokens.ts`): calm, glide, settle (about 8% past) and pop (about 16% past); the further a thing travels the less it overshoots, and presenting mode turns every overshoot into calm. A dragged board card's tilt and a released reader panel take the hand's speed through one live spring (lib/motion/spring.ts) built from the same constants as settle. Objects spring; data never does: chart marks, bars, progress and numbers ease out and stop on their value, and axes and figures never move. Page content that enters on its own moves by position only (a translate of 12px at most, never opacity or scale), holds nothing once it ends and is readable from the first paint without JavaScript. Every newer CSS feature has a fallback that is the finished state. These follow their own rules: a dialog, sheet, popover or menu opened on request may fade and scale from 96% (a centred dialog grows from its own centre, a popover or menu from the control that opened it, a sheet slides from its edge) and closes faster than it opens; Amr keeps his own pop-in entrance; ink art draws itself in (section 9); page changes and the comics reader follow the lines below; and the comic intros may turn, scale and wipe, with landings that use the settle and pop springs only.
- Further down a page, a card may settle and a heading's ink underline may draw as it scrolls into view, with `animation-timeline: view()` where the browser supports it and otherwise one small IntersectionObserver (`lib/motion/when-seen.ts`) that only touches elements still below the screen; without either, everything is simply in place.
- A page change, which only happens with JavaScript running, may cross-fade the two pages (0.24 s) and, when a tool or job card opened the page, grow that card's frame into the page's header panel (0.36 s). Where the browser has no view transitions, the page is not ready in time, or the link does not load ahead, the header grows from the card's spot instead.
- In the comics reader a full-screen panel being dragged sideways follows the finger exactly and, when let go, finishes the step or settles back with a spring; Previous, Next and the arrow keys slide panels the same way, in 0.3 s at most. Next story and Previous story may turn the page: the old page lifts and turns over the visible page edge, or the earlier page turns back down over it, in 0.36 s, using transforms only, with an ink edge and a hard `var(--shadow-6)` shade, never a gradient, glow or fade. After a reader answers a guess, the 'What readers picked' bars fill once from empty to their share, in 0.4 s at most; this fill is the one keyframe that animates a clip instead of a transform, so its rounded ink front keeps its shape. Each ends in exactly the state an instant change would show.
- The cast live inside the page. The comic's colleagues (`components/cast`, each drawn once in the weekly stories' style and moved in code from `lib/cast`) stand in a card, a story's strip or the home hero's own box, in the page flow: never fixed, never full-screen, never over a panel, a control or Amr, and nothing floats over the page, travels across it or follows the pointer around; Amr keeps the corner. Code turns a part only a little (a head 10° at most, an arm 15°); a wave, a point or arms up is a drawn pose swapped in, never a limb bent into place. A figure on screen and awake may breathe and blink, turn its head and eyes toward the mouse or the last touch (8° at most), and answer a tap on it or the reader's own guess with one short move (0.9 s at most, rising 12px at most, landing on settle or pop); a guess has no right or wrong, so no figure ever looks sad or mocks the reader. Only figures in view are awake, three at most on a phone and six on a wider screen; the rest stand still. Nothing self-starts in a quiet context, under an open dialog or the full-screen reader or in a hidden tab, while a tap is still answered. In a comic intro the cast perform that intro's scene, on the intro's rules. Reduced motion, Save-Data and 2G show every figure in its rest pose, with no idle, look or reaction. High contrast keeps the figures and drops their drawn extras (the ground shadow); print leaves them out. The cast say nothing: no balloons and no new lines, Amr's existing intro balloon aside.
- Home opens with one comic panel (`components/home/opening`): beside the title on a wide screen and on a phone on its side, across the page under it on a phone held upright, and never taller than the window has room for. In it is a place drawn in ink (the team room, the ahwa, the roof, the theatre or the workshop), and on that stage one of the book's scenes, or one of the short films drawn for the panel, with Amr and a friend, or a few of them: somebody else, somewhere else, on every visit, each of the openings once before any comes round again. It is the only thing on the site that starts by itself with figures in it, so it keeps to these rules. The panel has its size from the first paint and nothing waits for it: its code and pictures load after the page, and search and the tools work before and during it. Figures come in from behind the frame's sides, foot or top and stay in front of the drawing; only a prop or a raised head may reach over the frame's top edge, by a sixth of its height at most. What they use is there before them, comes in moving, or appears and goes behind a drawn puff of cloud that is gone in under a second: nothing blinks in or out. It begins once a third of the panel is in view and he hasn't been asked for, runs once, for 26 seconds at most and usually about 12, with a Pause button that becomes "Another one", and stands still while it can't be seen. A narration caption on the frame's foot, below the figures' feet, names the scene, who is on and the tool it is about, and links there; the figures themselves say nothing and are hidden from screen readers. When it's over Amr steps out of the panel and floats down to his corner under his orange umbrella, carried by his own button, in 0.9 to 2.3 s; the friend stays, comes to rest within a few seconds (nothing that can't be paused moves by itself for longer), and answers a tap, a cursor and a lift, never the page's scrolling. The visitor always comes first: scrolled on or asked for, he leaves the scene wherever it has got to, and on his way up he turns round. In a quiet context and with reduced motion it is one still picture of the scene; where bytes are counted it is the drawing of the room alone; opened again in the same visit it is over, with the friend still there.
- Reduced motion turns animation off globally. Amr shows a still frame and every cast figure stands in its rest pose. No comic intro plays, and drawings, washes and books show finished. Page changes are instant: no view transition starts, the header does not grow, and a CSS rule switches the transition layer off as a second lock. In the comics reader that means no finger-follow, no slide, no page turn and no bar fill: panels and stories change at once and the bars show their share.
- Nothing starts moving by itself in a quiet context (ceremony routes, presenting, Focus, quiet hours, a comic intro): charts appear already drawn, numbers change without a nudge, header art does not replay and the cast stand still. What answers the hand (a press, a held card, a tapped figure, a guess) still moves, without overshoot while presenting. A loading placeholder may loop while it loads.
- Charts take their motion from `useChartMotion()` (`components/charts/use-chart-motion.ts`): drawn in once over 0.45 s with no overshoot, decided when the chart mounts (from the route it mounts on) and never switched back on, so a quiet context shows it already drawn. Every series spreads it or says `isAnimationActive={false}` (`test/charts/chart-motion-contract.test.ts`). One CSS skin in globals.css frames them all: the value box on card paper, the names in a legend in the text's ink beside a mark in the series' own colour, an ink outline on the bar, slice or point a mouse is on, an edged band behind it that the arrow keys move too, a line's or radar's point that grows in, and a value box that rises a few pixels as it shows. Bar heights, positions, axes, figures, series colours and dashes stay the chart's own: a dash may mean planned, forecast, a threshold or last time. What they are drawn on is ruled by hand (`components/charts/ruled-grid.tsx`, spread into `CartesianGrid`), and only across the way the value is read: rows behind columns and lines, columns behind bars that lie down, both behind a scatter. The marks share one size and shape (`components/charts/marks.tsx`): bars of 28 px at most, rounded at the value and square on the axis, and points of 8 px in a ring of paper; a chart with one row of bars prints each value at its end. Reduced motion drops the draw-in, the growing point and the rise; the outline, the band and the value box stay.
- Dialogs, sheets, popovers and menus use `.surface-scrim`, `.surface-pop` and `.surface-sheet`, which animate `opacity`, `scale` and `translate`, never `transform`.
- No full-screen layers: the mesh blobs, noise overlay and particle canvas (and its worker) are gone, along with their main-thread and GPU cost. The paper grain is the page's own still background image, not a layer. The browser's own picture of the page during a page change is not a standing layer: it lasts under half a second, follows a tap and leaves nothing behind; between two comic stories it may be a page turn instead of a cross-fade (at most 0.36 s), with the header, the sidebar and Amr still above it and no shadow in high contrast (line 27). The one exception is a comic intro's overlay: it plays once per device, ends by itself within 3, 5 or 9 seconds, and never plays under reduced motion or Save-Data.
- Room reactions (visitor rooms) rise for 2.4 s in a band inside the room's own panel, by translate only (no fade or scale). They answer a person's press. Under reduced motion, and on the big screen while presenting, they show still, then go.
- Page changes run one at a time, and only to a page that is already loaded ahead. While it arrives, the screen, Amr included, holds still for at most 0.15 s (`HOLD_CAP_MS`, `lib/motion/page-transition.ts`); past that the change is skipped. During a change Amr, his bubble and panel, the docked timer and the top bar stay put on top. Changes are instant under reduced motion, Save-Data or 2G, presenting, an intro, in a dialog or the open phone drawer, in a hidden tab, on the sign-in, guest and join pages, for links that do not load ahead (`prefetch={false}`, most comics links; the Next and Previous story buttons load their story on touch, and the next story when the buttons come into view, so the page turn can run) and for the force-dynamic pages, and on back and forward (where only the card's slide back may play). They are allowed on ceremony routes and in Focus and quiet hours. Only `lib/motion/view-transition.ts` calls `document.startViewTransition`, and `view-transition-name` appears only in the VIEW TRANSITIONS block of globals.css and the reader's `reader-motion.css`.
- The offline page in `public/sw.js` carries the same paper (flat, without the grain), ink and panel, inline.

---

## 9. Ink graphics

The pictures are drawn the way the comic is: with a pen. Spot art is hand-inked line drawing written in code (`lib/ink/drawings`), rendered by `components/ink` as inline SVG, so it takes the theme's tokens and reads in all three modes.

| Technique | How | Where |
| --- | --- | --- |
| Ink that draws itself | Strokes with `pathLength="1"` and a dash-offset keyframe, one after another | Tool and page headers, home hero, job cards, tool cards, 404, errors, no-data |
| Hand-drawn highlight | A perfect-freehand outline revealed by a mask along its pen path; seeded, so server and browser agree | The home hero's tool count, the sprint goal, the 404 |
| Watercolour wash | A seeded blob with a darker rim, and in rich art a second glaze pooled inside it; the three big scenes bleed theirs through `ink-bleed` | Behind spot art, tool-card icons, under Amr in empty states |
| Pen pressure | The `rich` prop: each stroke is clipped to the outline a nib leaves (`lib/ink/press.ts`), fine where it starts, full under the hand, thin where it lifts. Colour fills take a second, slightly shifted coat and paper casts a flat shadow | Tool and page headers, home hero, job scenes, tool cards, errors, link previews; not the 404, whose drawing travels in every page's HTML |
| Moving parts | Strokes that name a `part` move as one group, by a few units, and come back | Job scenes and the home hero, while a mouse is over them; the hero's last note also crosses the board by itself, once each time the board inks in |
| Layered scene | `InkScene`: drawings on one frame, back to front, each shifting a little further with the mouse | The places home's opening is set in, its figures between the far layers and the near one |
| Line boil | Three displacement filters stepped about eight times a second | Header and scene art, while a mouse hovers the `.ink-host` |
| Scribble | A pen writing, resting and lifting off, on a loop | Loading placeholders, the line over an empty chart's axes (`ChartSketch`) |
| Ink moments | A small mark drawn once, in place, when something gets finished (`InkMoment`, `InkTick`, a circle `InkHighlight`): a Done stamp, a heart, a flourish, a star, a tick | Sprint closed, retro at its actions, poker consensus, ceremony timer finished, kudos sent, an OKR at 100%, sprint start steps, achievement chips |

Rules:

- Drawings are data: centrelines that name a tone (`InkTone`), never a hex. Strokes are `ink-tone-*` classes, fills `ink-fill-*` and moving parts `ink-part-*` in globals.css; Tailwind's safelist keeps those, since the content scan can't see a class built from data.
- Lines use the text-safe tones; paint uses `--pigment-*`, one clear colour per tone. The text tokens are darkened to be read, so as paint they turn to mud. A pigment only ever fills a drawing, or one of the painted things inside a tool (below): never text, a border, a control or a chart's data. `PIGMENT_PALETTE` carries the same values to the link previews (`test/ink/palette.test.ts`).
- Lines are slightly wavy and corners overshoot. One wash per drawing. A `paper` fill is opaque and covers what's behind it; in rich art it casts a flat shadow, unless it is marked `cut`: a figure cut off at the shoulders or a sleeve at the wrist has no line along that edge, so its shadow would show as a loose bar.
- Spot art sits on a 96-unit square, at most 24 strokes and 2 KB of path data; a job scene is 160 × 96 and under 2 KB; the 404 and error scenes are 320 × 200 and under 8 KB, and so are the layers of each place of home's opening together (480 × 328) (`test/ink/drawings.test.ts`). One file per drawing, so a page imports only what it shows: drawings compute their paths when they load, which keeps a bundler from dropping unused ones from a shared map.
- Every tool has its own drawing (`lib/ink/drawings/tools/<id>.ts`), in its section's wash. Its route layout, written by `scripts/generate-tool-art.mjs`, hands the page that one drawing as data through `ToolArt`, so it is in the server HTML and the map of all tool drawings never reaches the page's own JavaScript; the "More in" cards fetch their section's set when they come near the screen. The map imports `server-only`; a client file never imports it (`test/ink/tool-art.test.tsx`). The same layout hands the page its "How this works" guide through `ToolGuide`, so the method text is in the server HTML too, inside the collapsed panel (`test/seo/tool-guides-html.test.tsx`). After adding a tool or a drawing, run `node scripts/generate-tool-art.mjs`.
- A tool card and a "More in" card show the tool's own drawing through `ToolDrawing`, which loads one section's drawings (`lib/ink/drawings/by-section`, written by the same script) as the card comes near the screen; home's job cards load their eight scenes (`JOB_ART`) the same way, through `LazyDrawing`, so a page's HTML carries only the art of its first screen and its section rows. Until then, and under Save-Data, the tool's icon sits on its section's wash (`ToneIcon`) in a box of the same size. A client component that shows several section or page drawings gets them as props from its server page (home's section rows), never by importing `SECTION_ART` or `PAGE_ART`.
- The art is decorative: `aria-hidden`, never focusable, inside a panel or the page flow, never fixed or full-screen, and never over Amr. A tool header's drawing leans and the home hero's layers shift while a mouse is anywhere over their header; a click or tap re-inks a tool header's drawing only on the box that holds it, which never lies over text or a control; the art itself stays click-through, and neither box gains a role, tab stop or key handler.
- Its box has a fixed size in the server HTML, so inking in moves nothing.
- Ink moments sit beside the text that states the fact, so they're `aria-hidden`; they ink in when they appear and stay still. Never fixed or full-screen, no sound, no extra XP or toast. A still mark in place interrupts nothing, so they're allowed on quiet routes (ceremonies, presenting, Focus). Amr stays the only celebration that moves; a cast figure's one short answer to a tap or a guess (section 8) is a reaction, not a celebration.
- Motion: the ink-in plays once, as the page loads, or the first time a card further down comes near the screen (job cards, tool cards, "More in"); a card that appears after its set of drawings has loaded shows its drawing finished. Home's section rows are drawn still. In a quiet context the cards' drawings appear finished. A tool header's drawing inks in again when clicked or tapped, never in a quiet context; the places of home's opening don't, since a click there is for the figures. Boil, lean, shifting layers and moving parts only answer a mouse, but for the hero's crossing note; the scribble and the chart sketch's line run only while loading. Reduced motion shows the finished drawing, still. High contrast drops washes, glazes, colour fills, drawn shadows, boil, lean, moving parts and shifting layers, and inks every line in `--text`; paper fills stay, so a shape in front still hides what's behind it. Print leaves the art out, with the boxes made for it, but for a title’s own drawing ("On paper", below).
- New pictures follow the same pen: draw them as strokes in `lib/ink/drawings`, never as raster images or icon fonts. The one raster drawing besides the comic's own pictures (panels, the cover, Amr's sprite and his screen pictures) is the cast: each colleague drawn once from its model sheet in the weekly stories' style, cut into parts and moved in code (`lib/cast`, `public/cast`).

### Inside a tool

A tool's page holds a team's work, so its panels, forms and controls stay plain. What the work is made of is drawn: the cards a team plays, the clock on the wall, the map things are placed on, the people. `lib/ink/draft.ts` is the pen for these, and `components/ink` the objects.

| Object | Part | Where |
| --- | --- | --- |
| A dab of paint under a heading's icon | `HeadingIcon`, `.tone-mark` | `SectionCard`, `ChartCard`, `CalloutAlert`, the sidebar's jobs, tool search |
| Tape on a figure's tile | `.taped` | `StatCard` |
| A meter: a tube with the measure in it | `.meter`, `.meter-sm`, `.meter-fill`; `Meter` adds a goal's flag, ruled places and the spill of more than fits | Every progress bar and stacked share |
| A gauge with a needle | `Gauge` | One figure against its bands |
| A ruler | `Ruler`, `PoleFlag` | One figure among its marks: before and now, a goal, a gate, a likely range |
| A handful, counted out | `Tally` | People, votes, cards, drops: about twenty at most, the missing ones dashed |
| A small count as somebody keeping score marks it | `TallyStrokes` | A score, a number of hands, how often it came up: up to 25, the number beside it |
| A box on a list | `TickBox` | What became of a line: open, done, carried on, late |
| A paper clip | `PaperClip` | A card held to another: grouped notes, an answer on its question |
| A leaf from the calendar | `CalendarLeaf` | The one date a card is about |
| A circled number, a step, a trail | `InkCircle`, `RankMark`, `StepMark`, `StepLink`, `TrailStop` | Ranked lists, stages, phases |
| Things that happened, on a thread | `.ink-thread` | Timelines, logs, histories |
| A list read in order, a list read in any order | `.ink-steps`, `.ink-points` | Guides, how-tos, the small print of a card: drawn numbers and bullets, in CSS alone |
| A person | `PersonBadge` | Wherever initials stood |
| A mood | `MoodFace` | Moods, 1 to 5 |
| First, second, third | `Medal`, `PlaceMark` | Results |
| Hands | `FistOfFive`, `ThumbSign` | Votes given with the hand |
| A traffic light | `TrafficLight` | A red, amber or green state that stands alone |
| A rubber stamp | `.ink-stamp` | A decision made: approved, shipped, blocked |
| Something said | `Balloon` | Quotes, feedback, a line to say aloud; never Amr's words |
| A stopwatch, a small dial | `Stopwatch`, `MiniDial` | A timer that fills a card; one that stands beside its digits, or shows a length of time |
| A clock, a day | `ClockFace`, `DayClock`, `DayStrip` | The time where the reader is; someone's own clock, with the sun or the moon beside it; the hours of a day and what falls in them |
| Something in the way | `Barrier` | A blocker, an open impediment, a frozen or closed state |
| Which way it is going | `TrendArrow` | Beside a figure and the words that say better or worse |
| Two sides weighed | `Balance` | One choice against another; more of this, less of that |
| A pin on a map | `MapDot` | People and items on a two-by-two, in their own colour |
| A reaction | `Sticker` | Reactions in rooms and on cards; the emoji stays what is stored and sent |
| The signs every tool shares | `lib/ink/drawings/options/signs.ts` | A gate open or shut, a flag, a goal, a flame, a tally slip |
| A playing card | `CardArt`, `CardBack`, `MiniCard`, `.play-index` | Estimates, votes, decks; one card in a line of text |
| A map with two axes | `DragMatrix`, `MapAxes`, `.ink-dot` | Two-by-twos and plots |
| A tree | `.ink-tree` | Nested lists of parts |
| A diagram | `InkBox`, `InkLine`, `InkArrow`, `Nib`; `draftWeb`, `draftCurve`, `draftHatch` | A method's own picture: fishbone, loop, hill, radar |
| Boxes and notes in HTML | `.ink-box`, `.ink-note` | Diagrams laid out by the page; sticky notes; the lines a team writes in a section (`SectionItemsCard`) |
| A picture of a choice | `ChoicePicture`, or the `art` slot of `ToggleGroup`, `ScalePicker`, `StatCard` and `SectionCard`, with a drawing from `lib/ink/drawings/options/<tool>.ts` | Tiles that ask "which kind?", quadrants, phases |
| A tool, where another page links to it | `ToolPicture` | Next steps, related tools, recent tools: its own drawing, its icon until that arrives |
| Waiting | `InkSpinner` | Loading buttons and panels |

- **One colour a tool.** `ToolPageWrapper` sets `--tool-pigment` to the wash of the tool's own drawing, and everything above takes it from there (`paintedIn` sets it for a part of a page). A state names its own: `data-tone="warning"`. A person's paint is never green, amber or red, so it can't be taken for a state.
- **Paint lies under ink.** `.ink-paint` fills a shape without words, `.ink-tint` one that has them; words, lines and controls keep the text tokens, and own-colour text still sits on a tint of at most `/20`.
- **A timer runs out in three colours.** `clockColor` gives every dial the accent while there is time, amber in the last fifth and the warning colour once it runs over, which the words beside it say too. Nothing turns red on the way.
- **Data keeps the colours it was checked in.** Bars, lines, meters and lamps use the chart and status tokens, plain, at 3:1. No outline, texture or paint on a mark that is read as a value. What the marks are plotted on may be ruled by hand, but a mark lands exactly where its value is.
- **A line's ends are exact.** `draftLine` and its kin stray only between them, by a unit or two, and are seeded: pass an index or `seedFrom(id)`, so a line keeps its shape from one render to the next. A diagram with more than about sixty lines rules them plain.
- **Pictures of choices** are spot art on a 48-unit square with a 2.2 pen (`OPTION_VIEWBOX`, `OPTION_PEN`), at most 16 strokes and 1.2 KB of path data, one file a tool, imported by that tool only. They show what the choice is, not a symbol for it.
- **A theme is shown in its own ink.** The theme picker's samples are one small drawn page (`lib/ink/drawings/small-page.ts`, 72 × 48) set in each theme's tokens by `data-theme` on its wrapper, so a sample can't drift from the theme it stands for.
- **Decoration never speaks.** The drawn part is `aria-hidden` and the words or the control's own name carry the meaning; a picture that was the only sign of something gets words. Nothing drawn takes a click, moves the layout or stands on Amr.
- **High contrast** drops the paint, tape, tints and shadows and keeps every line. **Reduced motion** stands still.

### In a chart

Recharts draws the charts; `components/charts/marks.tsx` and `ruled-grid.tsx` say what every one of them looks like.

- A bar is at most 28 px wide (24 when it lies down), rounded at the end where its value is and square on the axis (`columnMark`, `barMark`). A histogram's bars fill their bins.
- Bars side by side for one name stand together in a `BarGroup`: 2 px apart and centred on the name, with a good quarter of every place left empty between the groups.
- A row of bars that has the chart to itself prints its values at the ends (`BarValues`), or none of them where they would touch. A figure under a bar gets room of its own, never the name's.
- Every chart has the same two axes: `baseAxis`, the quiet line the marks stand on, and `valueAxis`, figures alone, for the ruled grid draws its lines. Their type is 12 px and there are no tick marks. One scale a chart: two measures get two charts, unless they share a unit.
- Names a team typed get the axis of `useNameAxis`: as wide as the longest needs, up to half a phone's chart, and at most two lines a name. The data keeps the names whole for the tooltip (`nameTooltipStyle`).
- A point is 8 px in a ring of paper (`dotMark`, `PointMark` in a scatter), so two that touch read as two. A line of a point a day has none.
- The grid is ruled by hand and only across the way the value is read (`ruledRows`, `ruledColumns`).
- A legend lies under the plot, as wide as the chart (`chartTheme.legendStyle`). Its words are ink and each key looks like what it names: a pale series or band has a pale key (`legendWithPale`). A line is as strong as its key.

### On paper

A page is printed to be handed round or pinned up, so the sheet holds the work and not the site (globals.css, "ON PAPER"; `test/design/paper.test.ts`).

- It comes out in the light colours whatever theme the screen is in: `printInLight()` (`lib/theme/theme.ts`) changes the theme as the browser starts to print and puts it back afterwards.
- The site's own parts stay behind: every `data-chrome` part but the ones a page's words live in, action buttons, tabs that aren't open and toasts. A new `data-chrome` part is listed in the print rules, or as work in the test.
- Amr stands once, after the last line at the right: never held to the sheet's corner, where he covered words on every page.
- Drawings stay behind too, with the boxes made for them, but for the one in the page's title: it prints as pen lines, without its paint, and so does one that data lies on (`InkArt prints`: the picture people put pins on). A diagram, a map or a chart that holds data always prints, and a meter or a numbered dot keeps its fill.
- Panels print as outlines, without shadows. A row, a figure, a note and a panel with a chart in it are never cut by the end of a sheet, and a heading stays with what it heads. A table's head comes back on every sheet, with the headings that sort.
- Nothing scrolls on paper: a row of chips wraps, and a wide table or board opens out and the browser scales the sheet to take it. A fill that means something (a chosen letter, a status, a switch, on or off) keeps its colour; a background that is only paper doesn't cost any ink.
