/**
 * Running an import: one panel at a time, saving after each, so it can stop
 * anywhere and carry on from there. Resumes by source_id rather than by number:
 * the owner may have reordered the queue since the last run. Pure apart from
 * what's passed in. Every story arrives as a draft: its date comes from
 * "Schedule the queue".
 *
 * A story is made in steps, each saved before the next starts: the story
 * itself, an older folder's draft, each panel's art, and for a story with a
 * share crop (a weekly edition) its share image and cover, composed from the
 * strip once every panel the crop touches has its art. A run works out what's
 * left from what the server holds, so stopping between any two steps costs
 * nothing: finished uploads aren't redone and unfinished ones aren't skipped.
 * An older folder's story crops its share image from panel 1 instead, made
 * with that panel's art.
 */

import type { GuessDraft } from "./guess";
import { rectsOverlap, type Rect } from "./image-pipeline";
import type { ImportStory } from "./import-weekly";
import {
  DEFAULT_CREDIT_CORNER,
  panelHasArt,
  type CreditCorner,
  type OwnerStory,
  type StoredPanel,
} from "./story-input";

export interface PanelArt {
  pathFull: string;
  pathSmall: string;
  sharePath: string | null;
  width: number;
  height: number;
  /** The corner the credit was drawn in, when it's known: saved as the panel's. */
  creditCorner?: CreditCorner;
}

/** A composed share image and its cover, uploaded. */
export interface ShareArt {
  sharePath: string;
  coverPath: string;
}

export interface ImportDeps<F> {
  createStory(story: ImportStory<F>): Promise<OwnerStory>;
  savePanels(ep: number, panels: StoredPanel[], sharePath: string | null): Promise<OwnerStory>;
  /**
   * Leaves Claude's draft for the owner. Called before any of a story's art, so
   * a story whose draft didn't save has no art either and the next run tries
   * again. The route never writes over a guess the owner has approved.
   */
  saveDraft?(ep: number, draft: GuessDraft): Promise<void>;
  /**
   * shareCorner is the share image's credit corner; it only matters when
   * withShare. With autoCorner the credit goes in the calmest corner, which
   * comes back as creditCorner.
   */
  convertAndUpload(
    file: F,
    panel: StoredPanel,
    withShare: boolean,
    shareCorner: CreditCorner,
    autoCorner: boolean
  ): Promise<PanelArt>;
  /** The share image and cover composed from these panels of a strip, uploaded. */
  composeAndUpload(
    panels: { file: F; box: Rect }[],
    crop: Rect,
    corner: CreditCorner,
    autoCorner: boolean
  ): Promise<ShareArt>;
  /** Saves a composed share image and cover together. */
  saveShare(ep: number, art: ShareArt): Promise<OwnerStory>;
}

export interface ImportProgress {
  storiesDone: number;
  storiesTotal: number;
  /** Stories that were already finished and left alone. */
  skipped: number;
  panelsDone: number;
  current: string | null;
  failures: { ep: number; title: string; message: string }[];
}

/**
 * Whether a planned story's share image and cover are composed from its strip
 * (a weekly edition's) rather than cropped from its first panel.
 */
export function isComposed<F>(planned: Pick<ImportStory<F>, "shareCrop" | "panels">): boolean {
  return Boolean(planned.shareCrop) && planned.panels.every((panel) => panel.box);
}

/**
 * Finished means nothing left to upload. Text the owner has edited is left
 * alone. A composed story (`composed`, see isComposed) needs its cover too.
 */
export function isStoryFinished(story: OwnerStory, composed = false): boolean {
  return (
    story.panels.length > 0 &&
    story.panels.every(panelHasArt) &&
    Boolean(story.sharePath) &&
    (!composed || Boolean(story.coverPath))
  );
}

/** The planned panels a composed story's share crop touches, by their place in the plan. */
function cropPanels<F>(planned: ImportStory<F>): number[] {
  const crop = planned.shareCrop;
  if (!crop) return [];
  return planned.panels.flatMap((panel, i) =>
    panel.box && rectsOverlap(panel.box, crop) ? [i] : []
  );
}

const message = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong.");

export async function runImport<F>(options: {
  plan: readonly ImportStory<F>[];
  existing: readonly OwnerStory[];
  deps: ImportDeps<F>;
  onProgress?: (progress: ImportProgress) => void;
  shouldStop?: () => boolean;
}): Promise<ImportProgress> {
  const { plan, existing, deps, onProgress, shouldStop } = options;
  const bySource = new Map(existing.flatMap((s) => (s.sourceId ? [[s.sourceId, s] as const] : [])));
  const progress: ImportProgress = {
    storiesDone: 0,
    storiesTotal: plan.length,
    skipped: 0,
    panelsDone: 0,
    current: null,
    failures: [],
  };
  const report = () => onProgress?.({ ...progress, failures: [...progress.failures] });

  for (const planned of plan) {
    if (shouldStop?.()) break;
    let story = bySource.get(planned.sourceId) ?? null;
    const composed = isComposed(planned);
    try {
      if (story && isStoryFinished(story, composed)) {
        progress.skipped += 1;
      } else {
        progress.current = planned.title;
        report();
        if (story && story.panels.length !== planned.panels.length) {
          // Every story is created with all its panels, so the owner has added or
          // removed one in the portal: they aren't this import's any more.
          throw new Error(
            "Its panels were changed in the portal, so the import leaves it to you there."
          );
        }
        if (!story) story = await deps.createStory(planned);
        if (planned.draft && deps.saveDraft && !story.panels.some(panelHasArt)) {
          await deps.saveDraft(story.ep, planned.draft);
        }

        let stopped = false;
        for (let i = 0; i < planned.panels.length; i += 1) {
          const panel = story.panels[i];
          // A composed story's share image isn't tied to panel 1: art is enough.
          if (panel && panelHasArt(panel) && (composed || i > 0 || story.sharePath)) continue;
          if (shouldStop?.()) {
            stopped = true;
            break;
          }
          const textOf = panel ?? planned.panels[i].text;
          const withShare = !composed && i === 0;
          const art = await deps.convertAndUpload(
            planned.panels[i].file,
            textOf,
            withShare,
            planned.shareCorner ?? textOf.creditCorner,
            Boolean(planned.autoCorner)
          );
          const panels = [...story.panels];
          panels[i] = {
            ...textOf,
            pathFull: art.pathFull,
            pathSmall: art.pathSmall,
            width: art.width,
            height: art.height,
            creditCorner: art.creditCorner ?? textOf.creditCorner,
          };
          story = await deps.savePanels(
            story.ep,
            panels,
            withShare ? art.sharePath : story.sharePath
          );
          progress.panelsDone += 1;
          report();
        }
        if (stopped) break;

        if (composed && !(story.sharePath && story.coverPath)) {
          const touched = cropPanels(planned);
          const held = story.panels;
          const waiting = touched.filter((i) => !held[i] || !panelHasArt(held[i]));
          // The loop above has just given every panel its art, so this is only a guard.
          if (waiting.length > 0) {
            throw new Error(
              `Panel ${waiting.map((i) => i + 1).join(", ")} has no art yet, so the share image can't be made.`
            );
          }
          if (shouldStop?.()) break;
          const art = await deps.composeAndUpload(
            touched.map((i) => ({ file: planned.panels[i].file, box: planned.panels[i].box! })),
            planned.shareCrop!,
            planned.shareCorner ?? DEFAULT_CREDIT_CORNER,
            Boolean(planned.autoCorner)
          );
          story = await deps.saveShare(story.ep, art);
        }
      }
      progress.storiesDone += 1;
    } catch (err) {
      progress.failures.push({ ep: planned.ep, title: planned.title, message: message(err) });
    }
    progress.current = null;
    report();
  }
  progress.current = null;
  report();
  return progress;
}

/**
 * Numbers in the plan already held by some other story, which would block it.
 * Only numbers and source ids, so the portal's summaries will do.
 */
export function planConflicts<F>(
  plan: readonly ImportStory<F>[],
  existing: readonly Pick<OwnerStory, "ep" | "sourceId">[]
): number[] {
  const bySource = new Set(existing.map((s) => s.sourceId));
  const byEp = new Map(existing.map((s) => [s.ep, s]));
  return plan.filter((p) => !bySource.has(p.sourceId) && byEp.has(p.ep)).map((p) => p.ep);
}
