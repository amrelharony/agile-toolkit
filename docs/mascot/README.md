# Amr, the interactive pet

Amr stands in the corner of every page. The live sheet (`public/mascot/amr.*.webp`) is his boot frame and his identity reference. The interactive pet adds ten art sheets drawn from [the art brief](AMR-ART-BRIEF.md), cut into small packs that load only when he needs them. Fifty-four more, [the context sheets](AMR-CONTEXT-BRIEF.md) S11–S64, give him the weather where the visitor is, their time of day, Cairo's holidays, the seasons, the toolkit's own moments and play. Fifty [tool sheets](AMR-TOOLS-BRIEF.md), S65–S114, give 50 of the site's tools a sheet of their own: he greets you with the tool's props when you open it and acts out its key moments. Ten companion scenes (N01–N10) and 124 [expansion scenes](#expansion-scenes) (X001–X124) are short stories of eight beats or so, each played only on the real moment its rule names, or when the visitor asks for it. Twenty [reaction sheets](#reaction-sheets) (R01–R20) give his everyday reactions drawings of their own; each plays as its sheet comes back and is built.

## What's where

| Path                                                                                    | What it is                                                                                      |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `docs/mascot/AMR-ART-BRIEF.md`, `docs/mascot/reference/`                                | The brief the sheets were generated from, and its reference images                              |
| `docs/mascot/AMR-HAIR-EDITS.md`                                                         | Hair-only edits for sheets that came back with curly hair, and how to check them                |
| `docs/mascot/AMR-HAIR-ROUND-2.md`, `reference/ref-hair-fix.png`                         | The second hair round: the sides, the colour and the last curls                                 |
| `docs/mascot/AMR-HAIR-ROUND-3.md`, `reference/ref-hair-fix-3.png`                       | The third hair round: S01's haircut for the other 53 sheets, in five zips                       |
| `docs/mascot/AMR-FACE-ROUND-1.md`, `reference/ref-face*.png`                            | The face audit of 10 November and the round it planned, superseded by the refined art           |
| `scripts/audit-mascot-faces.py`                                                         | Crops every shipped face beside the original's, for the face review                             |
| `scripts/intake-refined-sprites.py`, `refined-*-release.json`                           | Takes in a refined release (checks every sheet against its manifest) and records it             |
| `scripts/build-mascot-packs.py`                                                         | Slices, cleans and registers the sheets, writes the packs and their manifest                    |
| `scripts/mascot_heads.py`                                                               | Measures his head, hair, skin, clothes and detail; the builder and audit share it               |
| `scripts/audit-mascot-heads.py`                                                         | Checks the packs against the live sprite: head, skin, clothes, hair, detail                     |
| `public/mascot/amr-<pack>[@2x].<hash>.webp`                                             | The packs: 192 × 224 cells, eight to a row, and 384 × 448 twins for sharp screens               |
| `src/components/agent/mascot/mascot-packs.ts`                                           | The generated manifest: each pack's files and each frame's cell                                 |
| `src/components/agent/mascot/engine/clips.ts`                                           | Every reaction and held pose, frame by frame                                                    |
| `src/components/agent/mascot/engine/senses.ts`                                          | What he notices: the page, the phone's motion, nobody being around                              |
| `src/components/agent/mascot/engine/interactions/`                                      | Taps, touch, page moments and the phone's motion                                                |
| `scripts/build-mascot-review.mjs`                                                       | The review page: every clip at real size on the site's light and dark grounds                   |
| `docs/mascot/context-sheets.json`                                                       | The context and tool sheets S11–S114: each sheet's props, poses and frame ids                   |
| `docs/mascot/AMR-CONTEXT-BRIEF.md`                                                      | Their ChatGPT brief, generated from the JSON                                                    |
| `docs/mascot/AMR-CONTEXT-CHATGPT.md`                                                    | The same, as one file to attach to ChatGPT with the reference images                            |
| `scripts/build-mascot-context-brief.mjs`                                                | Writes that brief, and a prompt page with a copy button per sheet                               |
| `docs/mascot/AMR-TOOLS-BRIEF.md`, `AMR-TOOLS-CHATGPT.md`                                | The tool sheets' brief and ChatGPT file (`--tools`), with a kickoff per batch                   |
| `docs/mascot/reference/ref-current.png`                                                 | Amr as the packs show him today, rendered by `scripts/build-mascot-reference.py`                |
| `docs/mascot/AMR-TOOLS-FIX-1.md`                                                        | The first fix round for the returned tool sheets: hair edits and one redraw                     |
| `src/lib/agent/mascot/context/tool-scenes.ts`                                           | Each tool's greeting and the scenes its actions and moments play                                |
| `src/lib/agent/mascot/use-tool-reactions.ts`                                            | Plays a tool's scene, or a pose, when it logs an action or announces a moment                   |
| `src/lib/agent/mascot/tool-moments.ts`, `timer-watch.ts`                                | Moments nothing logs: a vote revealed, an OKR achieved, the docked timer at zero                |
| `src/components/agent/mascot/engine/scenes.ts`                                          | Every context scene, frame by frame                                                             |
| `src/lib/agent/mascot/context/`                                                         | Cairo's occasions, sunset, the visitor's weather, and what's on now (moments)                   |
| `src/components/agent/mascot/engine/interactions/context.ts`                            | When he greets, passes the time, reaches for a torch or frets about the battery                 |
| `src/components/agent/mascot/mascot-fx.tsx`, `engine/scene-fx.ts`                       | The air the site draws behind him in a weather or fireworks scene                               |
| `src/app/api/mascot/weather/route.ts`                                                   | The visitor's weather, from their rough place                                                   |
| `src/components/agent/mascot/engine/interactions/sensors.ts`                            | The phone's motion: its pose all the time, and tosses, flips, twists and knocks                 |
| `src/components/agent/mascot/mascot-bubble.tsx`                                         | What he says beside himself; `motion-invite.ts` is his offer to feel the phone                  |
| `src/lib/agent/mascot/bubble.ts`, `lines.ts`                                            | The line showing beside him, and every line he can say                                          |
| `src/lib/agent/mascot/brain/`                                                           | His inner state and temperament (`state.ts`), how he varies answers (`choose.ts`)               |
| `src/lib/agent/mascot/memory.ts`, `mind.ts`                                             | What he remembers between visits (this browser only), and his mind for the tab                  |
| `src/components/agent/mascot/engine/attention.ts`                                       | What has his eye when no cursor does: a finger, a field, the scroll                             |
| `src/components/agent/mascot/engine/interactions/intent.ts`                             | Reading the visit: stuck, reading, or at it for a long while                                    |
| `src/components/agent/mascot/engine/scene-taps.ts`                                      | The scene a tap carries on with while one of his own plays                                      |
| `src/lib/agent/mascot/say.ts`                                                           | Whether he may speak now: the celebration level, Focus and the quiet hours                      |
| `docs/mascot/AMR-LIVE-SHEET-BRIEF.md`, `live-sheets.json`                               | The live sheet redrawn in the refined style: ten sheets L01–L10, and which cell each slot fills |
| `scripts/build-mascot-live.py`                                                          | Builds the live sheet from L01–L10 as drawn, and points MASCOT_SPRITE_URL at it                 |
| `docs/mascot/expansion-sheets.json`                                                     | The expansion scenes X001–X124: each sheet's trigger and loop rules, props and beats            |
| `docs/mascot/expansion-triggers.md`                                                     | Where each expansion scene plays: the real events bound so far, and the rest on request         |
| `docs/mascot/AMR-EXPANSION-FIX-1.md`                                                    | The redraws the returned expansion sheets need, beat by beat                                    |
| `scripts/build-expansion-spec.py`                                                       | Writes the spec and its two small tables from the release's `catalog.json`                      |
| `scripts/build-mascot-expansion.py`                                                     | Builds the expansion packs as drawn, and the thumbnail atlas for the Scenes tab                 |
| `src/components/agent/mascot/engine/expansion-table.ts`, `expansion-titles.ts`          | Each expansion scene's pack and family (and its title, for the Scenes tab)                      |
| `src/components/agent/mascot/engine/scene-thumbs.ts`, `public/mascot/amr-thumbs.*.webp` | One small picture of each story's held pose, 72 × 84, all in one atlas                          |
| `src/components/agent/mascot/scenes-tab.tsx`                                            | The Scenes tab in his panel: every story he can act out, played when it's tapped                |
| `src/lib/agent/mascot/event-scenes.ts`, `use-mute-scene.ts`                             | An expansion scene played on a real event (EVENT_SCENES): the guards, once a visit              |
| `docs/mascot/reaction-sheets.json`, `AMR-REACTIONS-CHATGPT.md`                          | The reaction sheets R01–R20: each beat, and the ChatGPT brief written from it                   |
| `docs/mascot/ux-sheets.json`, `AMR-UX-CHATGPT.md`                                       | The screen pictures U01–U13: what each shows, where it goes, and the brief                      |
| `docs/mascot/reference/amr-{1-look,2-sheet,3-heads}.png`                                | That brief's reference images, drawn from the packs as they ship                                |
| `scripts/build-mascot-reaction-brief.py`                                                | Writes the brief and its images, and the private zip to work from                               |
| `scripts/build-mascot-reactions.py`                                                     | Takes returned reaction sheets in and builds their packs                                        |
| `scripts/build-mascot-ux-brief.py`                                                      | Writes the screen pictures' brief and props image, and the private zip                          |
| `scripts/build-mascot-ux.py`                                                            | Takes the returned screen pictures in: one small file and one module each                       |
| `src/components/agent/mascot/engine/reaction-clips.ts`                                  | The drawn version of each reaction, held pose and idle quirk, beat by beat                      |
| `src/lib/agent/mascot/drawn-moments.ts`                                                 | A goodbye when his panel is shut by hand: a moment only the new sheets can show                 |
| `docs/mascot/album-sheets.json`, `scripts/build-mascot-album.py`                        | [The album](#the-album) A001–A250: what each sheet is and how it is put right, and its builder  |
| `scripts/mascot_profile_hair.py`                                                        | His cut seen from the side, for sheets that drew his hair as a round ball                       |
| `src/components/agent/mascot/engine/album-clips.ts`, `album-script.ts`                  | The album's sheets of him alone, beat by beat, and how a line of beats is read                  |
| `src/components/agent/mascot/engine/fidgets.ts`, `near.ts`, `carry.ts`                  | What he does standing about, facing a near cursor, and in the visitor's hand                    |
| `src/lib/agent/mascot/games.ts`, `mascot-ball.tsx`                                      | Rock, paper, scissors, which hand, the goalkeeper, hide and seek; the football at his goal      |
| `docs/mascot/page-sheets.json`, `scripts/build-mascot-page.py`                          | [On the page](#on-the-page) B001–B250: what each sheet is and how it is put right, its builder  |
| `src/components/agent/mascot/engine/outing/`, `mascot-outing.tsx`                       | Those outings: what brings one on, where it fits on the page, how he gets there and home        |
| `src/components/agent/mascot/engine/company/`, `mascot-company.tsx`                     | His friends from the book: who comes, when, and what they do together                           |

The source sheets (`S01-faces.png` … `S10-stroll.png`, about 19 MB, and `S11-sun.png` … `S64-lights.png`, about 100 MB) are not committed. Keep the zips they came in. Twelve of them (S01, S05, S12, S14, S23, S25, S30, S33, S36, S44, S47 and S55) are now the versions from [hair round 2](AMR-HAIR-ROUND-2.md), which replace the earlier ones. 52 more are the versions from [hair round 3](AMR-HAIR-ROUND-3.md) (`AMR_Hair_Round_3_{A..E}_Reviewed.zip`). S06, S41 and S62 keep their round-1 versions, and S01, S05, S23 and S25 their round-2 ones. The five sheets where a hat or an umbrella hides his hair (S16–S18, S45 and S50) no longer have source PNGs on hand: the zip of the context sheets is gone, so rebuilds keep their shipped packs (below).

## The refined art (15 November 2026)

Every sheet now comes from the refined release `Amr_Refined_Original_124.zip` (13 November 2026): S01–S114 and the companion scenes N01–N10, with every Amr redrawn whole from the approved standing master (`AMR_Approved_Standing_Master_RAW.png`, with the original pet's `canonical-base.png` as second reference), in every slot, slot 1 included. It replaces all the earlier rounds' art (the first sheets, the hair rounds, the tool sheets' fix round, and the face round that was being prepared), and brings back sources for S16–S18, S45 and S50, so nothing is kept from a shipped pack any more.

Take a release in first: it checks every sheet against the release's own `manifest.json` (sha256, 1536 × 1024 RGBA), copies the sheets out of the repo, and records what it took in.

```bash
python -I scripts/intake-refined-sprites.py <Amr_Refined_Original_124.zip> <sources folder> --record docs/mascot/refined-original-release.json
```

The refined art matches the live sprite already, as drawn: next to the live idle his skin measures about ΔE 1.2, his shirt and trousers about 2, his shoes about 3.3, his head 98% (91–105% across frames), and it carries about 120% of the live idle's fine detail. So it is built **as drawn** (`--as-drawn`): registered and packed, with the S01 faces lined up on face.default's body and the talk pack's heads swapped on, but none of the corrections below. Its contract allows only whole-figure scaling, so a head drawn a little off is kept: heat and breakfast draw it about 11–13% bigger, evening and four tool sheets (effort, Eisenhower, compass, interview) about 10–15% smaller; the audit lists them to watch.

## The live sheet

The live sheet (`amr.*.webp`) is what Amr shows most of the time: his idle, the 16 look directions, his everyday reactions, the stand-ins while a pack loads and the reduced-motion stills, also shown by AmrStill, the VIP intro and the VIP portrait. The poster's and the book's intros wave from a small file of their own, `amr-wave.*.webp`, so a phone on a slow line has it in time: two cells of R06, and `mascot-asset.ts` says how to cut it again. The refined releases redrew every pack but not it, so it was redrawn on its own (16 November 2026): [the live-sheet brief](AMR-LIVE-SHEET-BRIEF.md) gave ten sheets, L01–L10, in the refined release's format, and `scripts/build-mascot-live.py` builds them in as drawn, at the release's scale on his own feet line (the two run cycles hang from their hips, `feet_x` in `live-sheets.json`; the standing sheets put each frame on his own feet line, `register: slots`, so his feet hold within 1 px across every standing row). A review of every cell found a few frames only new art can fix (a hiccup in the right-hand run, a jump whose head swells, a puzzled hand that reads as a wave, and looks whose body drops a few px); they are in [fix round 1](live-fix-1.json), and the steadier slots stand in meanwhile: idle's exhale, listening and thinking use frames that keep his arms still. The new idle measures the same as the old (head 1.01×, skin ΔE 1.3), and the refined packs stay within about 5% of it, so nothing jumps where a scene hands back to him.

```bash
python -I scripts/build-mascot-live.py <folder with L01-L10> --preview <scratch folder>
python -I scripts/build-mascot-live.py --check <folder with L01-L10>
```

## Rebuilding

The refined release: take it in (above), put in its single-slot corrections, then build:

```bash
python -I scripts/patch-refined-slots.py <sources folder> <patches folder>
python -I scripts/build-mascot-packs.py <sources folder> --as-drawn --preview <scratch folder>
python -I scripts/build-mascot-scenes.py <sources folder> --preview <scratch folder>
```

The corrections are listed in `docs/mascot/refined-patches.json`: each one is a redrawn 384 × 512 cell for one slot, kept beside the sources (`AMR_Build_Sources_Refined/patches/`, outside git) and checked by its sha256. The builder stops if a corrected sheet in the folder is still the release's, so a rebuild can't bring the old frame back. A correction drawn with a smaller head than the rest of its sheet names a `head_scale`, which the as-drawn build applies to that frame alone. Today there is one: S64 slot 4, `lights.sweep`, redrawn on 17 November 2026 because the release drew his lowered left hand as a claw and the torch without light; its head is scaled ×1.10.

The expansion release comes after them (its packs are kept as they are by both): see [Expansion scenes](#expansion-scenes).

The rest of this section describes the corrected build, for sheets that aren't the refined release's. New or corrected sheets: put all 64 in one folder, then

```bash
python -I scripts/build-mascot-packs.py <sheets folder> --preview <scratch folder>
```

With `--keep-missing`, a context sheet that isn't in the folder keeps the pack it ships with now (its files and frames, unchanged) instead of being left out. That is how the five covered sheets are built today: a folder of the other 59, plus `--keep-missing`. A kept pack whose clothes aren't the live sprite's colours yet is regraded once, from its shipped 2x cells (a note says so); after that it is kept byte for byte.

What the builder corrects, sheet by sheet, so that he looks the same in a clip as in the idle pose it takes over from:

| What            | How                                                                                                                                                         |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Head size       | Each head is scaled to the live idle's, measured frame by frame                                                                                             |
| Skin            | One Lab shift per sheet to the live idle's colour, so shading and a blush stay                                                                              |
| Clothes         | The same for his shirt, trousers and shoes, then the rest of the way for a frame still off; a prop of the same colour stays as drawn                        |
| Hair colour     | A frame's hair more than 3 from the live idle's moves to within 3, keeping its highlights                                                                   |
| Side hair       | Sides clearly thinner than the live idle's are stretched in to its thickness                                                                                |
| Sharpness at 1x | Each sheet's 1x cells are made from its finished 2x cells and sharpened until its stance carries the live idle's fine detail (an unsharp mask of at most 1) |

Before the clothes were matched his shirt came out darker and yellower than the live sprite's in every frame, his trousers darker and pinker and his shoes grey, so he changed colour each time a clip took over from the idle pose; and on an ordinary screen the clips carried about three quarters of the idle's detail.

It replaces every `amr-*.webp` pack it builds, rewrites `mascot-packs.ts`, and writes contact sheets and the talking composites to the preview folder for a visual check. `hair@2x.png` there puts every frame's head under the live sprite's head from eight angles (the same angles as `reference/ref-hair.png`), so a haircut that drifts shows at a glance. `test/agent/mascot-asset.test.ts` checks that each pack's name matches its bytes.

Then check the packs against the live sprite:

```bash
python -I scripts/audit-mascot-heads.py --check
```

It prints, pack by pack and against the live idle frame, how far his skin, shirt, trousers and shoes are from the live sprite's (CIEDE2000, where about 1 is just visible side by side), how far his hair's colour is, how big his head is and how much fine detail the 1x cells carry, with the live sheet's own spread as the yardstick. With `--check` it fails when a pack's median is off: skin by more than 3, a garment by more than 2.5, hair by more than 4, the head by more than 5% (over at least three heads it can measure); when a standing frame's feet are more than a pixel off the floor row; or when the detail over all frames is outside 90–110% of the live idle's. A pack's own detail is printed but not checked, since a scene full of flat-coloured props reads soft however sharp he is. It also prints two hair numbers for reading rather than for the check: how thick the hair down his sides is, and how much of his head the hair covers.

Then the review page:

```bash
node --no-warnings scripts/build-mascot-review.mjs <out folder>
```

## Context sheets

The context sheets are drawn like the first ten, with props, from [their brief](AMR-CONTEXT-BRIEF.md). `docs/mascot/context-sheets.json` is the one source: the brief, the pack builder and the scene tests all read it. After changing it, run

```bash
node --no-warnings scripts/build-mascot-context-brief.mjs <page folder>
```

to rewrite the brief and the prompt page. Put the returned sheets (`S11-sun.png` … `S64-lights.png`) in the same folder as S01–S10 and run the pack builder as usual. Each context sheet present becomes a pack; the rest are left out. A scene plays only once every frame it uses is in the manifest (`shippedScene` in `engine/sprite-poses.ts`), so a sheet left out of a build just goes quiet. All 54 came back on 4 November 2026 and are built.

What he marks, and when:

- **Arriving**, he greets with one scene, the most important moment not yet marked today: Cairo's occasion of the day, then striking weather, the comics pages, the visitor's hour, a nice day, the season. Each moment greets once per Cairo day (`mascot_greeted` in localStorage).
- **Idle** for 15 to 30 seconds, he passes the time with one of the day's scenes or a game (football, the oud, his phone). It stands in for that stretch's stroll.
- **The theme** going dark brings out a torch; going light, sunglasses. **The battery** running low on a phone makes him fret, and charging cheers him up. **A long stretch of typing** gets him typing too.
- **Toolkit actions** have their own scenes where one fits: cards added, votes cast and revealed, timers, stand-up entries, kudos, sprints started and releases shipped (`use-tool-reactions.ts`). The tool sheets add each tool's own (below).
- **The air around him**: a rain, downpour, storm, snow, wind, fog, dust, starry-night or fireworks scene plays with the air the site draws behind him (rain round his umbrella, flakes, gusts, fog banks, a sandy haze, twinkling stars, bursts of sparks). It's a layer of CSS animations, wider than his box and reaching above it, shown only while the scene plays and never with reduced motion. A scene borrowed from another sheet keeps that sheet's air: shivering in the snow has none.

Holidays follow amrelharony.com's engine, on Cairo's clock and the Umm al-Qura calendar, reusing the toolkit's own calendars, with the days that engine adds (Arafah, Ashura, Isra and Mi'raj, mid-Sha'ban, 26 July, 6 October, Nayrouz and the international days). Nayrouz falls on 12 September in the year before a Gregorian leap year, not in the leap year itself as amrelharony.com has it. During Ramadan his daytime food scenes stay away; iftar plays from 20 minutes before sunset where the visitor is (Cairo's when that isn't known), sweets after it, and the mesaharaty's drum before dawn.

The weather comes from `/api/mascot/weather`. It reads the rough place some hosts attach to every request (the live server's nginx adds it, as Vercel did; without it Amr has no weather), rounds it to a tenth of a degree (about 11 km), asks Open-Meteo, and answers with the weather alone, never the place. Nothing asks the visitor for their location, and nothing is stored beyond the tab (30 minutes in sessionStorage). While the tab is in view he asks again every 30 minutes, and a reading older than 90 minutes counts for nothing, so a tab left open overnight never plays yesterday's weather or sunset. In local dev there is no place, so it answers 204; off production, `?at=lat,lon` tries one out. The route is an exact-match bypass in the middleware.

## Tool sheets

The tool sheets S65–S114 are context sheets for one tool each, in eight `tools-*` groups by site section and five ChatGPT batches of ten (the `Tools, batch A…E` rounds in the JSON). Their brief carries tool rules on top of the context rules: S01's haircut, smooth shading like S01, simple props with no text. After changing the JSON, run

```bash
node --no-warnings scripts/build-mascot-context-brief.mjs --tools <page folder>
```

to rewrite `AMR-TOOLS-BRIEF.md`, `AMR-TOOLS-CHATGPT.md` and the prompt page, which has a kickoff message per batch. Each batch goes to ChatGPT as one zip (`AMR_Tool_Sheets_A.zip` … `E.zip`): the ChatGPT file, the kickoff, and the five references the image tool takes at most: `ref-1-stance.png`, `ref-current.png`, `ref-hair-fix-3.png`, `ref-3-range.png` and the corrected `S01-faces.png` from hair round 3. `ref-current.png` replaces `ref-2-detail.png`, whose curly hair isn't his; re-render it after a rebuild with `python -I scripts/build-mascot-reference.py`.

A returned batch is reviewed head by head against S01 before it goes in: the haircut and its colour, smooth shading, and only the props the sheet names. Numbers don't catch ChatGPT's curls in near-black hair; only looking at each head enlarged beside S01's does. Then put the batch's sheets with the 59 current sources and build with `--keep-missing`, as above. Each new pack's scenes go into `scenes.ts` with its sheet, since the tests ask that every built frame is in a scene and every scene has shipped; frames of sheets not built yet are left out of that check.

**Status:** all 50 are built (8 November 2026). 33 came back right the first time (`AMR_Tool_Sheets_{A..E}_Completed.zip`). The other 17 went through [fix round 1](AMR-TOOLS-FIX-1.md) (`AMR_Tool_Fix_{A,B}.zip`, back the same day): hair-only edits for 16, and S79 drawn again. To rebuild, put the 59 current sources, then the 50 sheets from the first zips, then the 17 from the fix zips over them, in one folder. Before building, clear the faint specks some sheets carry away from the figure (alpha 9–24, more than 10 px from anything solid): S68 had about 900, S83 about 350. The builder drops anything fainter itself.

The fix round's edits came back with hair a shade lighter or browner than the slots ChatGPT left alone, so his hair would change shade between two frames of one scene. On the tool sheets only, the build moves any frame's hair that is more than ΔE 3 from the live idle's toward it, keeping its highlights, and prints the frames it moved (`match_hair`). The other sheets were matched in the hair rounds and stay as they ship.

`tool-scenes.ts` says what each tool plays. Opening a tool's page (`/<tool id>`) loads its packs, greets once a day with its first `open` scene (ahead of the weather and the hour, after the day's occasion), and adds its `open` scenes to his pastimes there. Its logged actions (`event-actions.ts`) play their scenes through `use-tool-reactions.ts`, looked up by tool first, then the toolkit's shared scenes, then a pose. Three moments aren't logged: a vote round revealed (the vote rooms announce it), the named sounds listed in `EMITTED` (an OKR achieved, a hypothesis validated or not, a premortem completed), and the docked timer running out wherever the visitor is (its tool's scene, or the Ceremony Timer's). When an action and a moment land in the same tick, as a check-in that achieves its OKR does, only the moment plays. Seven more tools reuse a sheet: RICE and ICE the prioritizer's, the $100 test buy-a-feature's, DACI and RAPID the decision log's, maturity the health check's, burnup the burndown's.

Squad guests' pages (`/guest/*`) don't show Amr, so their actions get no reaction.

## Companion scenes

Ten short stories, N01–N10 (`companion-scenes.json`), most with a small colleague from the comic beside him: the AI reviewer's robot, the Dinosaur, the Deadline Rabbit, the Overengineering Octopus, the Ahwa cup and Agile Sticky. They came as finished art (`AMR_Sprites.zip`, 10 November 2026, with its own QA and handoff), keep their N ids and take no S number. A colleague's colours would fool the corrections above (the Dinosaur's green reads as his shirt, the tea as skin), so these are **baked scenes**, built apart:

```bash
python -I scripts/build-mascot-scenes.py <folder with the N*.png sheets> --preview <folder>
python -I scripts/build-mascot-scenes.py --check
```

The first checks each sheet's sha256 against the JSON, so only the approved files go in. One scale per sheet comes from slot 1, where he stands alone, and nothing is scaled on its own. Each slot goes on the floor and the feet line by his own body (the largest figure in the slot), never by the slot as a whole, so a colleague can't move him; most of these sheets drew him further left to make room, and that drift (up to 35 px at 1×) is taken out frame by frame. A slot within 0.75 px of slot 1's place keeps slot 1's. No head, skin, clothes or hair correction runs, and the 1× cells get the same sharpening as every other pack. The packs land beside the others and are written after them in `mascot-packs.ts`; the full rebuild keeps them exactly as they are.

Not matched, and no longer needed: since the refined release his skin in these scenes measures about ΔE 1.8 off the live idle's, his shirt 2–3 and his trousers about 2 (the build prints it), where the first sheets were ΔE 7–14 off. Recolouring stays ruled out for scenes a colleague shares.

When each one plays, truthfully (`COMPANION_SCENES` in `scenes.ts`, the hooks in `lib/agent/mascot/companion.ts`):

- **Your Decision** plays on nothing now. It was held while a two-choice card waited in his AI chat, which was removed (25 December 2026). Its rule stays for any real two-choice card to come: the offer plays once, then he waits, with no timer and no default.
- **Quiet Companion** is held after the visitor turns him down to Quiet themselves, while it stays Quiet on that page; a tap ends it. Not on the setting stored at load.
- **Comic to Action** plays when a story is read to its end for the first time, in place of the old jump, except a read that reaches the tenth story or a fourth week running, which plays X015 (One story at a time) instead.
- **Deadline Rabbit Rush** plays at the stuck offer; "Need a hand?" now shows at once and the story beside it.
- **Dinosaur Priorities**, **Octopus Overload**, **Ahwa Debrief** and **Sticky Escape** are occasional pastimes on the prioritisation, flow, retro and board pages (`PAGE_PASTIMES`); the Ahwa look keeps away for five minutes after anything goes wrong.
- **AI Reviewer** and **Graceful Retry** only play when asked, from the Scenes tab. Nothing real exists to bind them to: no review service, no Try again.
- **The Scenes tab** in his panel lists nine of the stories (all but Your Decision) ahead of [the expansion scenes](#expansion-scenes), and a tap plays one.

A held scene keeps its own clock, so a tap over it picks the wait up where it was instead of offering the options again. While one is held nothing unprompted (a pastime, a yawn) takes the moment over. A scene whose pack arrives late now plays from that moment to its end, and a pack that fails to load is asked for again after 30 s, three tries in all.

## Expansion scenes

124 more stories, X001–X124 (`expansion-sheets.json`), from the refined expansion release `Amr_Refined_Expansion_124.zip` (13 November 2026). Each sheet is eight beats in two rows of four; unlike the S and N sheets, slot 1 is a real beat, so all eight ship. They come in six families:

| Family                   | Sheets    | What they are                                                                   |
| ------------------------ | --------- | ------------------------------------------------------------------------------- |
| Reading                  | X001–X024 | Small acts around the comic and the book: a bookmark, a guess, a guestbook note |
| Tool lab                 | X025–X056 | One for each tool on the More tools shelf, its idea acted out with a prop       |
| Team, data and decisions | X057–X080 | A team habit or a decision, shown with a physical model                         |
| Cast encounters          | X081–X104 | Amr and a colleague from the comic sort out one small problem together          |
| Guides                   | X105–X112 | How to use the site: still motion, the keyboard, his corner, sound, presenting  |
| Play                     | X113–X124 | Little tactile games, only when asked                                           |

The release's `catalog.json` gives each sheet a trigger rule and a loop rule; the spec keeps them word for word. Take the release in, write the spec and build:

```bash
python -I scripts/intake-refined-sprites.py <Amr_Refined_Expansion_124.zip> <sources folder> --record docs/mascot/refined-expansion-release.json
python -I scripts/build-expansion-spec.py <sources folder>
python -I scripts/build-mascot-expansion.py <sources folder> --preview <scratch folder>
python -I scripts/build-expansion-spec.py <sources folder> --check
python -I scripts/build-mascot-expansion.py --check
```

The spec script writes `expansion-sheets.json` (the whole catalog, with each sheet's approved hash), `engine/expansion-table.ts` (pack and family, the one table every page's engine carries) and `engine/expansion-titles.ts` (the titles, only for the Scenes tab). The build checks each sheet against that hash, then builds it **as drawn**: one scale for the whole release (it draws his standing figure 435 px tall in every slot), each sheet placed once by slot 1 and every slot given the same transform, so props and colleagues stay where the artist put them. He goes on the live feet line by his own trouser hems, the khaki just below his waist: the largest figure in a slot is him only while nothing touches him, and in 45 sheets a prop on the floor or a colleague he hands something to pulled that off his feet by up to 138 source px. Three sheets where a leg is hidden or a prop of the same khaki touches him (X071, X100, X123) take the place read off his shoes (`FEET_X`). Where the scene is wider than the cell, it slides just far enough to fit. No colour, head or hair correction runs, and nothing is sharpened. The packs weigh about 7.4 MB at 1× and 21.5 MB at 2×; the largest is 85 KB at 1×.

Each scene plays its beats once, 600 ms each, and holds the last for 1.6 s; with reduced motion only that held pose shows. That is every sheet's loop rule (play once, hold the final pose). Two variants end earlier where a trigger needs it: `x112.filter` stops on X112's fifth beat, the filter moment, and `x111.present` holds X111's last pose for as long as a presentation lasts. Seven more stop short for the tool lab, and three for real events elsewhere (below). While a pack loads, the stand-in is a pose with no gesture.

The art is drawn with some drift the build can't take out without making him a different shape, so it is kept as drawn and listed in [the expansion fix round](AMR-EXPANSION-FIX-1.md): in many sheets his head is 4–18% bigger than the live idle's, the second row of some sheets draws him a little smaller or lower, and in places a prop vanishes or changes hands for one beat. A sheet whose final beats are drawn wrong (a gesture its own rule forbids, or the scene gone) ends and holds on an earlier beat until it is redrawn: `last` in the spec, with why, and the thumbnail follows it.

A thumbnail atlas (`amr-thumbs.*.webp`, the pose each story holds when the Scenes tab plays it, at 72 × 84, the companion stories first) is for the Scenes tab. Where the tab plays a variant, the thumbnail is that variant's held beat: X112's is its fifth, the filter moment (`GALLERY_HOLDS` in the build, which a test keeps equal to `galleryScene`). It is one image for them all, where a pack each would be megabytes. The expansion build writes it, `build-mascot-scenes.py` rewrites it after rebuilding the companion packs, `--thumbs` rewrites it alone, and `--check` fails when it no longer matches the packs.

Where each one plays is in [expansion-triggers.md](expansion-triggers.md). A scene may play only on the real event its trigger names, never on a guess, or when the visitor asks for it; a test fails when code names a scene that file doesn't record as playing on something.

**The tool lab** (X025–X056) plays in its tools, from its own section of `context/tool-scenes.ts`. Opening each tool on the More tools shelf greets with its sheet once a Cairo day and makes it a pastime on that page: the catalog's illustrative preview. In 24 of them the sheet also plays on the tool's own logged event, the one its trigger names (a pulse saved, a burn logged, a timeline entry, a cycle completed). Amr hears an action's name, never its payload, so where the name can't tell the trigger's event apart, nothing plays: an RFC entering review is logged like any reviewer edit, a runbook's tested switch like any field, a reviewer's disagreement only in the payload, and Model Comparison's `model_added` also when Run all starts. Where a sheet's full beats show an outcome its trigger keeps for an event no tool records (a recheck, a keyboard retest, a rerun of the attack, a source attached, a measured regression), the greeting is a `.preview` that stops before it (`x036.preview`, `x038.preview`, `x040.preview`, `x043.preview`, `x049.preview`), and a vulnerability, issue or finding resolved plays that preview, never the closing beats; those five play whole only when asked for. A blip added or moved on Tech Radar plays `x025.lift`, the peg drawn free and held before it's seated inward, since the ring and a move's direction are only in the payload and a move out to Hold must not read as a step in. A pair in the RLHF Log plays `x051.compare`, the blinded comparison before a preference is kept, since a tie is logged the same way. `test/agent/mascot-tool-scenes.test.ts` checks that every tool-lab sheet greets on its own tool and nowhere else, and that each variant is its sheet's beats cut short.

**The reader, the guides and the cast** play on real events too, each on its event's success branch only, once he's on screen and its pack ships (`playEventScene` in `lib/agent/mascot/event-scenes.ts`, the scenes named once in `EVENT_SCENES`). On the comics: a flashcard turned to its lesson (X004, the first time on a visit), a story's link shared or copied (X006, once a visit), each guestbook note the server takes in, at most three an hour (`x016.sent`, which stops before he presents the page, since the note waits for approval; the form opts out of the fist pump a submitted form gets, `data-mascot-outcome`), the first love given or Seen this at work answer on a story (`x017.card`, the card brought to the slot and never dropped in, ending on beat 5 since beat 6 is drawn wrong, once a visit between the two), and a read reaching a milestone itself, the tenth story or the first of a fourth week running (X015, in place of Comic to Action). Which Colleague's result plays X005 for each person, a Squad Session started X021. Dragged from the bottom right to the bottom left, the one move its sheet draws, he plays X108 once he has landed (any other drop just lands), and the visitor switching the sounds off plays X109 (`use-mute-scene.ts`; never the stored choice loading), each once a page. Nine cast encounters play in their tools' rows. Six sit beside the scene the action already plays, one picked at random: a DoD criterion added (X085), a flaky test fixed (X090), an async update posted (X094), a riskiest assumption's test created (`x095.setup`, which stops before the untested cart crosses), a debt item resolved (X099) and a retro action done (X100). Three are the only scene their action plays: a flaky test quarantined (X103), a measured result recorded (X097; a result cleared is logged apart, `result_cleared`, and plays nothing) and a closed sprint's leftovers sent back to the backlog (X104). X111 (its board reads as a flag) and X112 (no unsolicited lesson) stay bound to nothing.

The visitor asks for one in **the Scenes tab** (`scenes-tab.tsx`), behind the clapperboard in his panel's header, for the owner and every visitor alike. It lists his friends' visits, the games and what the album taught him ([the album](#the-album)), then the companion stories and the six families under their headings, each scene a button with its thumbnail from an atlas and its title, and on top a filter by title or by a friend's name. Only scenes whose packs ship are listed. A scene that needs the bottom of the screen, or its edge beside him, says so instead of playing where he hasn't got it. A tap plays the scene at once and closes the panel so he's in view: with reduced motion he shows its still, and Quiet silences his speech, not a scene asked for. It goes through `galleryScene` in `engine/scenes.ts`, which plays X112 as `x112.filter` (the filter moment, without its reset) and every other pack as itself. The tab is its own chunk, loaded with `next/dynamic` when it first opens, so its code, the titles and the atlas cost nothing until then. The tool finder stays mounted under it, hidden, so what was typed there is still there after. When his figure can't load, the clapperboard isn't offered, since no one could act a scene out.

## Reaction sheets

Twenty sheets, R01–R20 (`reaction-sheets.json`), give his everyday reactions drawings of their own: 160 new sprites, eight beats to a sheet, acted out from wind-up to settle. Many of today's reactions hold one picture, or borrow another gesture's cells. They come in four batches of five, the most seen first:

| Batch | Sheets  | What they are                                                                                    |
| ----- | ------- | ------------------------------------------------------------------------------------------------ |
| A     | R01–R05 | A nod and a kind no, the fist pump and thumbs-up, thinking it over, the wink, poked and startled |
| B     | R06–R10 | Hello and welcome back, tapping his feet, lending an ear, head pats, watching and waiting        |
| C     | R11–R15 | The cheer and applause, his dance, a setback and the relief, a shrug, happy, shy and peekaboo    |
| D     | R16–R20 | The yawn and stretch, sitting and getting up, pointing, thank you, small gestures at work        |

`AMR-REACTIONS-CHATGPT.md` is the whole brief in one file: what to attach and send, a kickoff message per batch, and every sheet's beats. It is generated, so change the spec, never the brief:

```bash
python -I scripts/build-mascot-reaction-brief.py
python -I scripts/build-mascot-reaction-brief.py --check
python -I scripts/build-mascot-reaction-brief.py --package <folder outside the repo> --stickers <the sticker folders>
```

The first also redraws the three reference images from the packs as they ship. `--package` writes the zip to work from. That zip has a fourth image, `his-face.png`, a numbered sheet of his own photo stickers, which the brief points to for each expression. The repo is public and those are photos of him, so the script refuses to write it inside the repo. **Keep it out of commits and pull requests.**

The sheets can come back a few at a time, in any order. Put them in a folder and take them in:

```bash
python -I scripts/build-mascot-reactions.py <sheets folder> --record --preview <scratch folder>
npx prettier --write docs/mascot/reaction-sheets.json
python -I scripts/build-mascot-reactions.py --check
```

Each file needs its sheet's code in its name (`R07.png`). Two files with one code stop the run, so keep the draft you want, and images with no code are listed at the end. The builder refuses a painted checkerboard, a strong haze or wide shadow, an empty slot and a figure that runs over its slot's edge, and says which. It puts right a plain magenta ground, a faint even film, another 3:2 size and a row drawn too small or too large, and notes each. Poses fool the measure of his head by a few per cent, so look at every frame in the previews; where it is wrong, give the sheet a `head` in the spec, its real size in each row (1 leaves it as drawn), and where his height is wrong a `scale`, a number for each row. Nothing is sharpened.

**What the first twenty sheets needed.** They came back on 24 December 2026, all 160 frames usable. He stood at the height the brief asks for, but with a head 4–29% bigger than the live one, which would have swelled every time a reaction started. So the builder brings a big head down about his chin, together with a hand raised beside it, eases back to no change over his shoulders, and enlarges the whole figure a little so he stands as tall as before. Most rows land within 8% of the live head, and the biggest five at 9–16%, as no head is shrunk by more than 18%. Thirty frames had his silver watch wrong, most with a black strap, a few with a white face, and R18 with both straps on one wrist: each has a `retouch` in the spec, an outline in slot pixels whose dark pixels are painted `silver` or, for the second strap, `skin`, or whose light ones are painted `dark`. They also came back a little redder and darker than he is on the site, about ΔE 5 on his skin, so each sheet's skin, shirt, trousers and shoes take one shift each to the live idle's, the way the early packs did. A redrawn sheet makes the builder ask for its `scale` and `retouch` to be checked again.

**How they play.** `engine/reaction-clips.ts` holds a second version of each reaction, and `clips.ts` is untouched. The drawn one plays once every frame it names has shipped and its pack has loaded, so there is no switch to flip after a sheet is taken in. The version is picked when a reaction or a held pose starts and kept to its end. If only today's is loaded, today's plays at once and the drawn one is fetched for next time. On a 2g or 3g connection, or with data saving on, a drawn version is never downloaded when today's can play. With reduced motion today's still stays. If the drawn one's file can't be fetched, today's plays. Nine sheets are fetched ahead of need (`AHEAD`), R13 among them because he can't fetch it once he's offline, and R06 as well for someone back after days away, whom he greets only once. The other ten wait for their first moment.

Nine reactions are new. Five replace a borrowed gesture and play that gesture, drawn if its sheet is in, until their own is (`STAND_INS`): going offline, coming back online, someone back after days away, a second thanks, and a rare unlock. One plays nothing until then (`lib/agent/mascot/drawn-moments.ts`): a goodbye when his panel is shut by hand, at most once a minute, which never queues up behind another reaction. The other three were for waiting on an answer in his AI chat, removed in December 2026: the gathered-fingertips "one moment", passing the time, and the idea landing. Nothing starts them now, though the idea landing still plays inside some scenes.

His pen marks (`mascot-ink.tsx`) are placed by hand for each cell, so the drawn versions have their own, under the clip's name (`drawn:wink`). The idea landing has one too. The lid painted over today's wink isn't needed: the drawn wink closes his own eye.

## The album

250 sheets, A001–A250 (`album-sheets.json`), 2,000 frames, taken in on 28 December 2026. They are what he does between things, and who he does it with: the 29 colleagues from the book now walk in on him.

| Kind            | Sheets | What they are                                                                                    | Where they go                      |
| --------------- | ------ | ------------------------------------------------------------------------------------------------ | ---------------------------------- |
| `solo`          | 84     | Amr alone: breathing, fidgets, walks, being carried and dropped, the screen's edges, small games | Packs of his, in `mascot-packs.ts` |
| `walk`          | 29     | One colleague coming in                                                                          | Stage sheets                       |
| `alive`         | 29     | The same one standing there: breathes, blinks, does something of its own                         | Stage sheets                       |
| `you`           | 29     | The same one and the visitor: looks up, is tapped, lifted, dropped                               | Stage sheets                       |
| `duo`           | 59     | Amr and a colleague have a moment                                                                | Stage sheets                       |
| `pair`, `group` | 20     | Two colleagues he watches, and six crowds                                                        | Stage sheets                       |

The brief they were drawn from holds the book's private character art, so it is kept outside this repo; the spec has each sheet's title, kind, who is on it and how it is put right, never its prompt.

```bash
python -I scripts/build-mascot-album.py <sheets folder> --record --align --preview <scratch folder>
python -I scripts/build-mascot-album.py --thumbs
python -I scripts/build-mascot-album.py --check
npx prettier --write docs/mascot/album-sheets.json
```

The script's own header says what it puts right and which key of the spec does it. Two things are worth knowing before touching a sheet:

- **What stands still must stand still.** Every slot is drawn a few pixels off the last. `--align` measures how far each one has to move so his shoes (or the collar he hangs from, or his head when he walks) stay put, and writes it as `shift`; look at the preview, and say `hold` or `nudge` where the measure is fooled.
- **A stage sheet is one picture of everybody on it.** While it plays, Amr's own figure and the friend's step out of it, so the scene's first and last pictures have to land on where the two were standing. `x` in the spec and `in`, `out` and `size` in `engine/company/scripts.ts` are that fit, made by laying the friend's own standing picture over the scene.

**How he moves now** (`engine/album-clips.ts`). Sheets of him alone are ordinary clips and scenes. A line such as `"1-2:120 [3:90 4:90]x2 8:600"` is the beats of a sheet: picture, milliseconds, repeats (`engine/album-script.ts`). Standing about he breathes and shifts his weight (`engine/fidgets.ts`), he faces the cursor when it comes near (`engine/near.ts`), and a carry has a drawing for how it goes: up, hanging, swung, held to an edge (`engine/carry.ts`). Sent to another corner with the arrow keys, he runs, climbs or slides down its edge; his sheets for both ways are sent for when the keys land on him. Two things may take him off his spot: a scene in `ROAMING`, and a visit. Whatever else he does he does standing on it, and he always walks or eases back, never jumps.

**Who comes, and when** (`engine/company/`):

| File              | What it does                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `gate.ts`         | The door. Whether anybody may drop in now, and the call that asks them. The only file of these the page loads at first                      |
| `choose.ts`       | Which scene: strangers first, one that suits the page or the hour, nothing seen lately; pairs and crowds only of people the visitor has met |
| `scripts.ts`      | The 29 of them (how each walks, stands and answers) and every scene, beat by beat                                                           |
| `visit.ts`        | One visit from the first step in to the last step out, as a clockwork with no page in it: enter, meet, act, stay, leave, home               |
| `actor.ts`        | One friend on its feet: walking (its steps match the ground), standing, tapped, carried, falling                                            |
| `puppet.ts`       | The string between a visit and Amr's sprite, so the two stay in step to the picture                                                         |
| `stage-sheets.ts` | Generated: each sheet's file, cell and where everybody's feet are                                                                           |

`mascot-company.tsx` draws them on a layer of its own just behind him, over the page and never in its way: it takes no clicks except on a friend standing where nothing of the page's is underneath.

- They drop in when nothing has happened for a while, two and a half minutes apart at least, and only from his own edge of the screen. He makes room if there isn't any.
- Nobody comes uninvited in Quiet, in Focus, in the quiet hours, with reduced motion, on a slow or metered connection, while he hangs from the header, or where they'd stand on something of the page's.
- A tap on him, a carry, his panel, a key, a long scroll or another page ends a visit: they hurry off. Somebody the visitor asked for who hasn't come in yet still comes, to wherever he is by then, and steps up with him when he makes way for a control of the page's.
- With a friend beside him his small answers wait: to a box ticked or a paste, to a quick mouse, to the phone tipped or turned. News of the visitor's (the connection gone, a form that won't go) doesn't, and neither does a shake.
- Six crowds have moments of their own: the nap when he has been asleep a while, looking busy when the visitor comes back to the tab, one photo every fifth day of theirs, the rope and the biscuit among the ordinary visits, and a bow after a legendary moment.
- The Scenes tab lists them first, under **Friends who drop in**, **Two friends and Amr watching** and **Everybody together**, and plays one at any hour, met before or not. With reduced motion that is one picture, held for five seconds.
- Whom the visitor has met is in his memory (`mascot_memory`, this browser only).

## On the page

250 more sheets, B001–B250 (`page-sheets.json`), 2,000 frames, taken in on 28 December 2026. On these he and his friends use the site itself: he flies to a button by balloon and sits down on it, the cat pushes a card's corner off by accident, the hippo looks over the edge of a form.

| Kind            | Sheets | Who                                                       |
| --------------- | ------ | --------------------------------------------------------- |
| `solo`          | 83     | Amr alone: how he gets there, what he does, how he's home |
| `friend`        | 86     | One colleague by itself                                   |
| `duo`           | 57     | Amr and a colleague                                       |
| `pair`, `group` | 24     | Colleagues without him, and crowds                        |

**The page is never drawn.** On a sheet a flat bar of pure cyan stands where the button's edge, the card or the slider's handle would be, at the same place in all four slots of a row. The builder cuts it out by its colour and writes down where it was, and the site puts the real thing there. Their brief, like the album's, is kept outside this repo.

```bash
python -I scripts/build-mascot-page.py <sheets folder> --record --preview <scratch folder>
python -I scripts/build-mascot-page.py --thumbs
python -I scripts/build-mascot-page.py --check
npx prettier --write docs/mascot/page-sheets.json
```

The script's own header says what each key of the spec does.

**How an outing goes** (`engine/outing/`):

| File                     | What it does                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `gate.ts`                | The door: whether anybody may go, and the call that sends them. With `occasions.ts`, all of this the page loads at first             |
| `occasions.ts`           | What the visitor does that brings somebody out: three presses of one button, a box ticked, a slider let go, a message, a fast scroll |
| `acts.ts`                | The 250 scenes: the beats, the part each needs, how it's used (`use`), how they come and go, when it suits                           |
| `choose.ts`              | Which one: what suits the moment and the hour, nothing seen lately, friends the visitor has met before strangers                     |
| `spots.ts`               | What's on the screen now: the site's buttons, cards, fields and sliders, and everything nobody may stand in front of                 |
| `place.ts`               | Where a scene fits: an edge long enough, with blank paper where the figures would be. Boxes in, a place out                          |
| `plan.ts`                | The whole outing: how he flies there, the scene, how he's home; or behind which edge a friend comes up                               |
| `outing.ts`, `reel.ts`   | The outing as a clockwork with no page in it, and a film's pictures with what they need of the page                                  |
| `sheets.ts`, `thumbs.ts` | Generated: each sheet's file, cell, bar and where everybody's feet are                                                               |

`mascot-outing.tsx` reads the page, draws the pictures on a layer of its own, lets the part they're on give a little under them, and has them back as soon as they'd be in the way.

- What they sit on or hold has a line or a colour round it. A button that is only words is something to keep clear of, not something to use.
- They stand in front of blank paper only, never of a word, a field, a chart or a control (a plot that isn't an `svg` or a `canvas` says so with `data-plot`), and the layer takes no clicks: what's under a figure is still the page's. If a press puts something new where they are, or a scroll brings it up behind somebody who hangs from the header, they go.
- About two in three of the quiet moments a friend would have dropped in on go to the page. So does something the visitor does, two and a half minutes at least after anybody was there (one with Lively), and not in the first twenty seconds; of plain scrolls only one in three counts, or it would always be a scroll. The rules for coming uninvited are the company's: never in Quiet, in Focus, in the quiet hours, with reduced motion, on a slow or metered connection, or while the page is presented to a room. Turned on while somebody is out who came by themselves, Focus has them back.
- A key, a long scroll, another page, a tap on him, or the part they're on going, and it's over.
- On a part that scrolls they scroll with it. Over the header, a message or a dialog the layer is pinned, just above what they're on.
- The Scenes tab has them under **Amr out on the page**, **Amr and friends on the page** and **His friends on the page**, and plays one at any hour. Where the page has nothing it could play on, a card, a button or a slider is put there for as long as it lasts, where it covers least; on a full page that can be some words. Three scenes always bring a narrow card along (`use: "through"`), since no part of a page is as narrow as the wolf hiding behind it: unasked, they come only where there is nothing at all. With reduced motion that is one picture, held for five seconds.

## Home's opening

The panel at the top of home plays one of 109 short scenes, a different one on every visit (`src/components/home/opening/`): 79 of the album's with friends in them, on the company's own sheets, and 30 films drawn for the panel (I001–I060, `opening-films.json`), in which a frame is the whole stage. Figures and timing are the company's either way; what it adds is the stage.

| File                | What it does                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `openings.ts`       | The list: which scene, the place it's set in, and the tool its caption leads to                                                       |
| `scenes.ts`         | What an opening plays, whichever kind it is: who is in it, where on the stage they stand, which picture shows when                    |
| `films.ts`          | The thirty films: their timing, their cast, and how each gets from the stage as it was to its first picture and back                  |
| `pick.ts`           | Which one a visit gets: a shuffled pack kept in the browser, each once before any again, never the same place or friend twice running |
| `play.ts`           | One opening from the first step in to the friend who stays, as a clockwork with no page in it: enter, meet, act, after, leaving, stay |
| `art.ts`            | The pictures, at the size the screen can use, and how one is put on the canvas                                                        |
| `this-visit.ts`     | Which one this visit has had: home opened again shows how it ended                                                                    |
| `places.ts`         | The other places' drawings (`lib/ink/drawings/scenes/places`); the team room comes with the page                                      |
| `opening-panel.tsx` | The panel in the page's HTML: the frame, the place's far layers, its near layer                                                       |
| `opening-show.tsx`  | The show between them: loads after the page, runs the clock, takes the visitor's hand on a friend, and hands Amr over                 |

- **There is one Amr.** `lib/agent/mascot/on-stage.ts` is the string between the stage and his corner. While the stage has him, `mascot-assistant.tsx` doesn't mount his figure and his plate stands there. Let go, his button picks him up at the place and size he has on the stage and brings him down (`stage-flight.ts`), with the umbrella `umbrella.ts` draws into his fists, since the sheet he floats on (A153) has none. "Another one" takes him up the same way, once the new pictures are in; if he's in his corner already when home opens, that's how he comes too. The stage takes him only while its scene can still use him, and lets go of him in the same call that ends his part, not in the next frame: a clock that stands still draws none.
- **It waits for eyes.** The scene begins once its place and pictures are in, a third of the panel shows and his panel is closed. In a tab behind another one no time runs; a picture that can't be fetched is asked for once more, and then the panel stays a drawing with the button on it. `test/home/opening-show.test.tsx` plays all this through on a page whose clock, pictures and scrolling it moves by hand.
- **Nobody is on the page twice.** While the stage has him, no friend drops in and nobody goes out onto the page, since there's no figure in the corner to start from. The friends who stay in the panel afterwards (`friendsOnStage`) are left out when somebody is chosen for either, and a crowd with one of them in it doesn't come unasked.
- **To add an opening**, add a line to the end of the list: a scene from `engine/company/scripts.ts`, a place, a tool's id. `test/home/opening.test.ts` plays every one through and says what doesn't fit. A pack kept in a browser from before says how many there were then, and what was added since goes on top of it, so a returning visitor sees the new ones first.
- **In a film nothing blinks in or out.** Its props are often larger than he is, and before and after it the stage holds only him and a friend on their own feet. So a prop is there before he is (`set`), comes in moving (`moves`), comes down before them (`hides`), or appears and goes behind a puff of cloud (`puff`, drawn by `art.ts`); and whoever ends up on top of something drops to the floor (`hop`, `falls`). Friends are drawn larger in the films than on their own sheets, by the third number of their stand, so they don't change size as one hands over to the other.
- **The stage is larger than the page's own layer**: a friend in the panel is drawn up to 1.4 times as big as beside Amr's corner, so each stage sheet has a second copy at 1.5 times its size (`amr-a…-xl.*.webp`, `sharp-sheets.ts`), fetched only by a screen that shows the difference. They are made from the same source sheets, which are kept outside this repo:

```bash
python3 -I scripts/build-home-opening.py <sheets folder>
python3 -I scripts/build-home-opening.py --check
```

The films come two sheets of four frames each to a film. `scripts/build-home-films.py` puts them on one floor line, sets right what the drawing left wrong (`retouch`, `shift`, `hair` and `erase` in the spec: watch straps back to silver, stray marks out, hair to the live Amr's) and writes the thirty sheets and `film-sheets.ts`. The source sheets and the brief they were drawn from are private and kept outside this repo.

```bash
python3 -I scripts/build-home-films.py <folder with I001-I060> --record --preview <scratch folder>
python3 -I scripts/build-home-films.py <folder> --only i03,i17
python3 -I scripts/build-home-films.py --check
```

## Screen pictures

Thirteen sheets, U01–U13 (`ux-sheets.json`), hold 104 single stills of Amr that stand beside a screen's message: an empty tool, a search with no match, a live room waiting for its host. They are not animations and no pack is built from them. Each slot says what the picture means, what to draw and which screens it is for (`where`). The sheets came back on 25 December 2026, and every slot is in use.

A tool that none of the 104 covers takes a pose he already ships with: the spec's `frames` name the pack frame and its words.

Each picture is a file of its own, `public/mascot/pics/<name>.<hash>.webp`, 288 px tall on one floor line, with a module beside the code, `src/lib/mascot/pictures/<name>.ts`, so a page loads only what it shows. `AmrStill` draws one, `EmptyState` takes one as `picture`, and `AmrBeside` puts one beside any other message. The rules for where he may stand are in `design-system/DNA-SPEC.md`, section 6.

`build-mascot-ux.py` takes the sheets in. It moves his skin and clothes to the live Amr's colours, sheet by sheet, and paints the watch straps silver where the drawing left them black (`retouch`, an outline in slot pixels). His size in the slot stays as drawn. Every module, file and hash in the spec is checked by `--check` and by `test/design/amr-pictures.test.ts`.

```bash
python -I scripts/build-mascot-ux.py <folder with U01-U13> --record --preview <scratch folder>
python -I scripts/build-mascot-ux.py --frames
python -I scripts/build-mascot-ux.py --check
```

The brief they were drawn from, for a redraw or more slots:

```bash
python -I scripts/build-mascot-ux-brief.py
python -I scripts/build-mascot-ux-brief.py --check
python -I scripts/build-mascot-ux-brief.py --package <folder outside the repo> --faces <his-face.png>
```

The zip holds `his-face.png`, made from Amr's photos, so it stays out of the repo.

## How the frames line up

Each sheet's slot 1 (his standard stance) sets the scale: he stands 177 px tall on alpha above 32, rows 25 to 201 of the live sheet's 192 × 208 cell. A pack's cell is that cell with 16 more rows on top (192 × 224, his floor on row 218), because party hats, balloons, a trophy and a few other props reach up to 7 px above it. The clip layer stands on his floor and takes the height of the cell it paints, so a live-sheet cell and a pack cell put his feet in the same place. Every slot is then moved so it lines up on its own anchor:

- **feet**: most poses, so planted feet stay planted even where the generator shifted the body to fit an arm;
- **head**: the four carried poses, which hang from the collar;
- **shins**: the walk;
- **hip**: the one pose with a foot off the floor.

Every slot's lowest point goes on the floor row, except the carried ones.

Side hair comes next. Hair round 2 asked for the sides cut very short, and they came back thinner than the live idle's: about 7 px down each side of the S01 faces at 2×, against live's 9. Thin sides also fooled the head measure: the hair read narrow, so his ears looked like hands at his head. So wherever a head faces us, the build follows the hair down each side, from the top of his hair to his ear, and compares it with the live idle's, scaled to the head's width. A side below 95% of live's is stretched inward to live's thickness, row by row. Its soft edge and a little skin move with it, and the moved pixels are blended with the rows above and below, so the new edge stays smooth. Sides about as thick as live's, or thicker, stay as drawn. The build prints the frames it thickened.

Heads are then matched to the live head. The generator draws his head 2–9% bigger than the live sheet does, at the same height, with his shoulders lower to make room, so every new pose looked bigger than the live ones. The build measures each frame's head the way `mascot_heads.py` does: the head's width at the ears times the hair's width, which a tilt or a hand under the chin doesn't change. It scales that head to the live idle's, between 85% and 106%. It finds the head by its hair, scales it about the head's centre, and eases back to no change across the neck and shoulders. That leaves no seams, and a hand on his head shrinks with it while staying on its arm. A frame whose head is covered (a hat, headphones, an umbrella) or can't be measured takes its sheet's number, from the sheet's stance. The S01 faces all take one number, the median of their own, and their heads also move onto the live head's position, because talking flips between them and the S02 gestures.

The first build used the stance's number for every frame of a sheet. An audit on 5 November 2026 found heads up to 13% too big where a sheet drew some poses bigger than its stance, and six sheets 5–10% big overall; measuring frame by frame fixed that.

Skin is matched last. Each sheet came back from the generator with its own colour grade: next to the live sprite his face was about 5 points darker, 3 redder and 4 less yellow (CIELAB), with the same shading, so his face darkened every time a reaction cut in. The build measures the median colour of each sheet's faces and moves that sheet's skin (face, ears, neck and hands, not his props) by one shift onto the live idle's. Lit and shaded skin keep their difference, and a blush drawn on purpose, like the koshary's, stays a blush. The build prints each sheet's shift.

The S01 faces share one body: each face goes onto `face.default`'s body, with its own head lined up on the default head. An edit can move a head (the hair edits moved six of them by up to 11 px at 2×), and lip-sync flips between these faces many times a second, so a moved head would make him twitch. The build prints a note for any head it had to move more than 2 px.

Talking composites put the S01 heads (the smile and three mouths) on the S02 gestures. The cut is feathered at the neck, so one head stays on every talking frame. The gestures' own heads are cut away under the new one, and first go to 96% of the live size, so the S01 head always covers them: a body head any bigger peeks out as a ring round the new head or a notch at the jaw.

## The phone's motion

On a touch screen that reports its tilt (`engine/interactions/sensors.ts`), he feels the phone in two ways.

All the time, read by the sprite every tick from one small object, so a reading never touches the store:

- he leans against the tilt from his feet, about half of it, up to 10°;
- past 8° he skids toward the low side, up to a third of his width and never off the screen (his button moves, so a tap still finds him);
- he looks where the phone tips, through the 16 look poses;
- rain falls the way gravity points.

At moments, each from frames already drawn:

| The phone is                             | He                                       |
| ---------------------------------------- | ---------------------------------------- |
| tilted past 15°, past 35°, then level    | tips, windmills, steadies (as before)    |
| shaken                                   | is dizzy (as before)                     |
| tossed and caught                        | flails, then lands                       |
| turned upside down                       | hangs on, and steadies when it's righted |
| laid face down, then turned back over    | is glad to see you                       |
| twisted like a wheel                     | spins                                    |
| knocked once                             | jumps                                    |
| laid flat and left alone, then picked up | tires sooner, then looks about           |

Where the browser asks before it sends motion (iPhones, and browsers that follow them), he asks first: a bubble beside him the first time his panel closes, "Tilt your phone, I'll feel it", with Allow and No thanks. He asks once, ever; the phone icon in his panel stays for a change of mind. That he asked is noted on the phone itself (`agile-toolkit:mascot:motion-asked`) and kept out of backups, so a phone restored from another phone's backup is still asked. An answer is a choice, so it travels with his appearance. Nothing here runs under reduced motion.

To try it without a phone, send the page `deviceorientation` and `devicemotion` events from the console.

One sheet of his own is specified for it and not drawn yet: S115 in `context-sheets.json` (a hard lean each way, a slide each way, braced at the edge, hanging on, relief), with its prompt in `AMR-CONTEXT-BRIEF.md`. Until it comes back and is built, the balance and carried poses stand in; then the tips, the skid and hanging on take its frames, and its scenes go into `scenes.ts` like any other sheet's.

## His mind

He has a little inner state (`src/lib/agent/mascot/brain/state.ts`): five drives between 0 and 1 (energy, affection, playfulness, a jolt of arousal, annoyance) that what happens to him pushes about and time lets settle. They add up to a temperament: sleepy, calm, playful, affectionate, shy or grumpy. It colours what he already does, nothing more:

- how often he does something unprompted: the director's 20 s gap is 12 s when he's playful, 30 s when he's sleepy, and 60 s while the visitor types;
- how soon he tires when nobody's around;
- which answer he picks (`brain/choose.ts`): ordinary work in a tool gets a nod, a thumbs-up or a fist pump, never the same twice running; three finishes within five minutes get a dance; pastimes he hasn't played lately come first;
- being poked wears thin: a giggle, then a shy look, a shrug, and then he hides his eyes until he's left alone for a minute. A pat never wears thin.

The mood the sprite plays at follows it too, but the hour alone never slows him down.

What he remembers between visits (`memory.ts`) is one small entry in this browser's localStorage, `mascot_memory`: the first and latest day, how many days and how many running, a few counters, the last thirty things he did, the friends the visitor has met (`friends`) and the last day they caught him at something while the tab was away (`caughtOn`). It is never sent anywhere. A backup file carries it, so he knows the visitor again in the browser where they restore it; a file from before backups carried it leaves that browser's own memory as it is. "Clear data on this browser" forgets it. Someone back after a day or more gets a wave; a third or seventh day running, a cheer.

On a touch screen he had nothing to look at, since his eyes followed the cursor. Now (`engine/attention.ts`) a finger on the screen has his eye, then the phone's tilt, then a field the visitor steps into, then the way the page is scrolled.

## Reading the visit, and what he says

`engine/interactions/intent.ts` reads three signs. The same dead spot tapped three times, or a form refusing its input twice: he looks concerned and offers a hand, once per page per visit. Steady scrolling: the visitor is reading, and he keeps to himself. Twenty-five minutes of work without a pause: he stretches, once an hour at most.

He can say a short line in a bubble beside him (`mascot-bubble.tsx`; every line is in `src/lib/agent/mascot/lines.ts`). How much he says follows Settings › Notifications (`say.ts`):

| Level    | He says                                                                                    |
| -------- | ------------------------------------------------------------------------------------------ |
| Quiet    | nothing                                                                                    |
| Balanced | his offer to feel the phone, "Need a hand?", "Welcome back", how to play a game he started |
| Lively   | those, and "3 days running", "Time to stretch?"                                            |

A game the visitor asks for (`games.ts`) says its lines at any level: they are how it's played. While he asks for a tap, Enter and Space play too, and hear how it went; at any other time they open his panel.

Never in Focus or the quiet hours. A bubble waits while a moment chip or his panel is up.

Tapping him in the middle of one of his own scenes carries on with another of its family instead of the giggle (`engine/scene-taps.ts`): the ball bounced, then kicked. A tool's scenes are left alone, since each of those means something happened.

## Decisions

- The live sheet has no 2x twin, so on a sharp screen the idle and look poses are drawn enlarged while the packs have 2x cells. Its rows exist about four times larger in the pet pack (`decoded/*.png`), and a 2x sheet was tried from them. It isn't shipped: at that size the live art is a crisp inked cartoon with a dark outline, while the generated frames are a softer render with no outline and a rounder face, so a sharp idle made every clip look out of place. At today's size the two are close. Closing the gap for good is an art job (the 73 live cells redrawn in the packs' style, or the packs from the large reference), not a build step.
- Generated heads go against the companion kit's pinned-head rule. The review page puts them beside the live idle for an identity check. If they drift, the strict-mode fallback in Appendix B of the brief still applies.
- His hair comes from the live sprite: short, smooth and close-cropped. The first round of sheets copied the curly hair of `ref-2-detail.png`, which the brief had pointed to; [the hair edits](AMR-HAIR-EDITS.md) fix those sheets without redrawing anything else.
- The bow was meant for hiding him, but Amr is never hidden, so he bowed when he was thanked in his chat. The chat was removed, so nothing makes him bow now.
- Where the browser asks for permission (iOS, and current Chrome), phone motion waits for the visitor's yes: Amr offers once, in a bubble beside him, and the "Let Amr feel your phone" switch in his panel stays. Elsewhere it's on until it's switched off.
