"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { clearReviewDraft, loadReviewDraft, saveReviewDraft } from "@/lib/comics/draft-store";
import { panelImageUrl } from "@/lib/comics/images";
import { processPanelImage } from "@/lib/comics/image-pipeline";
import {
  CREDIT_CORNERS,
  STORY_LIMITS,
  panelHasArt,
  type CreditCorner,
  type OwnerStory,
  type OwnerStorySummary,
  type StoredPanel,
} from "@/lib/comics/story-input";
import { CORNER_LABELS, PickImages } from "./panel-editor";
import {
  createArtUploader,
  errorMessage,
  loadFullStories,
  panelForSave,
  portalApi,
} from "./portal-api";

const AUTOSAVE_MS = 400;
/** Stories read whole at a time: the one on screen and the next few after it. */
const READ_AHEAD = 10;

interface ReviewItem {
  ep: number;
  /** The panel, or null while its story is still on its way. */
  index: number | null;
}

type ReviewSummary = Pick<OwnerStorySummary, "ep" | "unreviewedCount" | "updatedAt">;

/** Panels waiting for review across these stories, from the list's counts. */
export function reviewCount(
  stories: readonly Pick<OwnerStorySummary, "unreviewedCount">[]
): number {
  return stories.reduce((sum, story) => sum + story.unreviewedCount, 0);
}

/** A whole copy that's at least as new as the list's summary of it. */
function current(copy: OwnerStory | undefined, summary: ReviewSummary): OwnerStory | null {
  return copy && Date.parse(copy.updatedAt) >= Date.parse(summary.updatedAt) ? copy : null;
}

/**
 * Every panel to check, in number order: a story read whole gives its own
 * panels; one not read yet holds its place with its count from the list.
 */
export function reviewQueue(
  waiting: readonly ReviewSummary[],
  whole: ReadonlyMap<number, OwnerStory>
): ReviewItem[] {
  return waiting.flatMap((summary): ReviewItem[] => {
    const story = current(whole.get(summary.ep), summary);
    if (!story) {
      return Array.from({ length: summary.unreviewedCount }, () => ({
        ep: summary.ep,
        index: null,
      }));
    }
    return story.panels.flatMap((panel, index) =>
      panel.needsReview ? [{ ep: story.ep, index }] : []
    );
  });
}

function ReviewPanel({
  story,
  index,
  remaining,
  position,
  onSaved,
  onMove,
  canSave,
}: {
  story: OwnerStory;
  index: number;
  remaining: number;
  position: number;
  onSaved: (story: OwnerStory) => void;
  onMove: (step: -1 | 1) => void;
  canSave: boolean;
}) {
  const panel = story.panels[index];
  // This is where 104 descriptions get written, so what's typed goes to this
  // device first: Skip, another view or a killed tab can't cost any of it.
  const [restored] = useState(() => loadReviewDraft(story.ep, index, panel.alt));
  const [alt, setAlt] = useState(restored?.alt ?? panel.alt);
  const [dialogue, setDialogue] = useState(restored?.dialogue ?? panel.dialogue);
  const [storageFailed, setStorageFailed] = useState(false);
  const touched = useRef(false);
  const typed = useRef({ alt, dialogue, baseAlt: panel.alt });
  typed.current = { alt, dialogue, baseAlt: panel.alt };
  const [corner, setCorner] = useState<CreditCorner>(panel.creditCorner);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [retryFile, setRetryFile] = useState<File | null>(null);
  const uploader = useRef(createArtUploader());

  const keepDraft = useCallback(() => {
    if (touched.current) setStorageFailed(!saveReviewDraft(story.ep, index, typed.current));
  }, [index, story.ep]);

  useEffect(() => {
    const timer = setTimeout(keepDraft, AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [alt, dialogue, keepDraft]);

  useEffect(() => {
    window.addEventListener("pagehide", keepDraft);
    document.addEventListener("visibilitychange", keepDraft);
    return () => {
      window.removeEventListener("pagehide", keepDraft);
      document.removeEventListener("visibilitychange", keepDraft);
      keepDraft();
    };
  }, [keepDraft]);

  const save = async (change: Partial<StoredPanel>, sharePath?: string | null) => {
    const panels = story.panels.map((p, i) =>
      panelForSave(i === index ? { ...p, alt, dialogue, ...change } : p)
    );
    const { story: saved } = await portalApi.patchStory(story.ep, {
      panels,
      ...(sharePath ? { sharePath } : {}),
    });
    touched.current = false;
    clearReviewDraft(story.ep, index);
    onSaved(saved);
  };

  const markReviewed = async () => {
    if (!alt.trim()) {
      setError("Describe what this panel shows first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await save({ needsReview: false });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  /** The credit is drawn into the pixels, so moving it needs the original again. */
  const redraw = async (file: File) => {
    setBusy(true);
    setError(null);
    setRetryFile(null);
    setStatus("Converting…");
    try {
      const art = await processPanelImage(file, {
        corner,
        // A story with a cover has its share image composed from the strip:
        // panel 1's crop would replace it with something worse.
        withShare: index === 0 && !story.coverPath,
        uploader: uploader.current,
        onStep: (step) => setStatus(step === "converting" ? "Converting…" : "Uploading…"),
      });
      await save(
        {
          pathFull: art.pathFull,
          pathSmall: art.pathSmall,
          width: art.width,
          height: art.height,
          creditCorner: corner,
        },
        art.sharePath
      );
      setStatus("Credit moved.");
    } catch (err) {
      setRetryFile(file);
      setStatus(null);
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-sub">
        {remaining} {remaining === 1 ? "panel" : "panels"} to check. This one:{" "}
        <span className="font-medium text-text">
          episode {story.ep}, {story.title || "Untitled"}, panel {index + 1}
        </span>
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          {panelHasArt(panel) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={panelImageUrl(panel.pathSmall)}
              width={panel.width}
              height={panel.height}
              alt=""
              className="h-auto w-full rounded-md border border-border"
            />
          ) : (
            <p className="rounded-md border border-dashed border-border p-6 text-center text-sm text-sub">
              No art yet.
            </p>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Credit corner" className="min-w-40 flex-1">
              {(props) => (
                <select
                  {...props}
                  value={corner}
                  onChange={(e) => setCorner(e.target.value as CreditCorner)}
                  className="h-11 w-full rounded-md border border-input bg-transparent px-3 text-base pointer-fine:md:h-9 pointer-fine:md:text-sm"
                >
                  {CREDIT_CORNERS.map((c) => (
                    <option key={c} value={c}>
                      {CORNER_LABELS[c]}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <PickImages
              label="Choose the picture to redraw"
              onPick={(files) => void redraw(files[0])}
            />
          </div>
          {status ? (
            <p role="status" className="text-sm text-sub">
              {status}
            </p>
          ) : null}
          {retryFile ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void redraw(retryFile)}
            >
              Try again
            </Button>
          ) : null}
        </div>
        <div className="space-y-3">
          <Field label="What this panel shows" required>
            {(props) => (
              <Textarea
                {...props}
                value={alt}
                rows={6}
                maxLength={STORY_LIMITS.alt}
                onChange={(e) => {
                  touched.current = true;
                  setAlt(e.target.value);
                }}
              />
            )}
          </Field>
          {dialogue.length > 0 ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-text">Who says what</legend>
              {dialogue.map((d, at) => (
                <div key={at} className="space-y-1">
                  <Input
                    aria-label={`Line ${at + 1}: speaker`}
                    placeholder="Who says it"
                    value={d.speaker}
                    maxLength={STORY_LIMITS.speaker}
                    onChange={(e) => {
                      touched.current = true;
                      setDialogue((lines) =>
                        lines.map((l, i) => (i === at ? { ...l, speaker: e.target.value } : l))
                      );
                    }}
                  />
                  <p className="text-sm text-sub">{d.line}</p>
                </div>
              ))}
            </fieldset>
          ) : null}
          {restored ? (
            <p role="status" className="text-sm text-sub">
              Restored what you typed on this device.
            </p>
          ) : null}
          {storageFailed ? (
            <p role="alert" className="text-sm text-danger">
              This browser isn&apos;t keeping drafts, so save before leaving this panel.
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="toolkit"
              disabled={busy || !canSave}
              onClick={markReviewed}
            >
              Save and mark reviewed
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={position === 0}
              onClick={() => onMove(-1)}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={position >= remaining - 1}
              onClick={() => onMove(1)}
            >
              Skip
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The panels still to check. The list holds summaries, so the stories with
 * panels waiting are read whole a few at a time, starting at the one on screen.
 */
export function ReviewView({
  stories,
  canSave,
  skipEp,
  onSaved,
}: {
  stories: OwnerStorySummary[] | null;
  canSave: boolean;
  /** The story open in the form: two editors on one story would overwrite each other. */
  skipEp: number | null;
  onSaved: (story: OwnerStory) => void;
}) {
  const [whole, setWhole] = useState<ReadonlyMap<number, OwnerStory>>(() => new Map());
  const [loadError, setLoadError] = useState<string | null>(null);
  const waiting = useMemo(
    () => (stories ?? []).filter((s) => s.unreviewedCount > 0 && s.ep !== skipEp),
    [skipEp, stories]
  );
  const items = useMemo(() => reviewQueue(waiting, whole), [waiting, whole]);
  const [position, setPosition] = useState(0);
  const at = Math.min(position, Math.max(0, items.length - 1));
  const item = items[at];
  const story = item && item.index !== null ? whole.get(item.ep) : undefined;
  const needed = item && item.index === null ? item.ep : null;

  useEffect(() => setPosition(at), [at]);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  /** Numbers being read right now, so a rerender doesn't ask for them twice. */
  const reading = useRef(new Set<number>());
  /** The version of each summary already asked for: asking again wouldn't change the answer. */
  const asked = useRef(new Map<number, string>());

  // The story on screen isn't here yet: read it and the next few still to come.
  useEffect(() => {
    if (needed === null || loadError || reading.current.has(needed)) return;
    const from = waiting.findIndex((s) => s.ep === needed);
    if (asked.current.get(needed) === waiting[from]?.updatedAt) {
      setLoadError(`Episode ${needed} couldn't be read. Try again, or reload the page.`);
      return;
    }
    const batch = waiting
      .slice(from, from + READ_AHEAD)
      .filter((s) => !reading.current.has(s.ep) && !current(whole.get(s.ep), s));
    for (const s of batch) {
      reading.current.add(s.ep);
      asked.current.set(s.ep, s.updatedAt);
    }
    const done = () => {
      for (const s of batch) reading.current.delete(s.ep);
    };
    loadFullStories(batch.map((s) => s.ep)).then(
      (read) => {
        done();
        // Always a new map, even with nothing read: that's what checks again.
        if (mounted.current) {
          setWhole((known) => {
            const next = new Map(known);
            for (const s of read) next.set(s.ep, s);
            return next;
          });
        }
      },
      (err) => {
        done();
        if (mounted.current) setLoadError(errorMessage(err));
      }
    );
  }, [loadError, needed, waiting, whole]);

  const retry = () => {
    asked.current.clear();
    setLoadError(null);
  };

  const saved = useCallback(
    (next: OwnerStory) => {
      setWhole((known) => new Map(known).set(next.ep, next));
      onSaved(next);
    },
    [onSaved]
  );

  if (!stories) return <p className="text-sm text-sub">Loading stories…</p>;

  return (
    <div className="space-y-4">
      {loadError ? (
        <div role="alert" className="space-y-2 rounded-md border border-border p-3 text-sm">
          <p className="text-danger">{loadError}</p>
          <Button type="button" variant="outline" onClick={retry}>
            Try again
          </Button>
        </div>
      ) : null}
      {item && story && item.index !== null ? (
        <ReviewPanel
          key={`${item.ep}:${item.index}`}
          story={story}
          index={item.index}
          remaining={items.length}
          position={at}
          canSave={canSave}
          onSaved={saved}
          onMove={(step) => setPosition(at + step)}
        />
      ) : item ? (
        loadError ? null : (
          <p className="text-sm text-sub">Loading episode {item.ep}…</p>
        )
      ) : (
        <p className="text-sm text-sub">
          Nothing to review. Panels from an{" "}
          <Link className="underline" href="/settings/comics/import">
            import
          </Link>{" "}
          show up here.
        </p>
      )}
    </div>
  );
}
