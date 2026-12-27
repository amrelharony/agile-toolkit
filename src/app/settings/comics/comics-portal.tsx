"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/motion/transition-link";
import { Lock } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { useOwnerState } from "@/lib/auth/use-is-owner";
import {
  listDraftKeys,
  readOpenStory,
  rememberOpenStory,
  NEW_STORY_KEY,
  type DraftKey,
} from "@/lib/comics/draft-store";
import { toOwnerSummary, type OwnerStory, type OwnerStorySummary } from "@/lib/comics/story-input";
import { AMR_OWNER_ONLY } from "@/lib/mascot/pictures/owner-only";
import { EntriesView } from "./entries-view";
import { InsightsView } from "./insights-view";
import { ExtrasEditor } from "./extras-editor";
import { GuestbookView } from "./guestbook-view";
import { LicenceView } from "./licence-view";
import { errorMessage, portalApi, type GuestbookNoteRow, type LicenceRequest } from "./portal-api";
import { ReviewView, reviewCount } from "./review-view";
import { StoriesView, type ListRead } from "./stories-view";
import { LEAVE_WHILE_UPLOADING, StoryEditor } from "./story-editor";

type View = "stories" | "editor" | "review" | "entries" | "insights" | "licence" | "guestbook";

export const PORTAL_SIGN_IN_HREF = `/auth/sign-in?next=${encodeURIComponent("/settings/comics")}`;

export function OwnerOnlyNotice({ href = PORTAL_SIGN_IN_HREF }: { href?: string }) {
  return (
    <div className="max-w-3xl">
      <EmptyState
        picture={AMR_OWNER_ONLY}
        icon={Lock}
        action={
          <Button asChild variant="outline" size="sm">
            <Link href={href}>Owner sign in</Link>
          </Button>
        }
      >
        <p className="font-medium text-text">Owner only</p>
        <p className="mt-1 text-sm">Sign in as the owner to manage the comics.</p>
      </EmptyState>
    </div>
  );
}

function ViewButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant={active ? "toolkit" : "outline"}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function upsertStory(
  stories: OwnerStorySummary[] | null,
  story: OwnerStorySummary
): OwnerStorySummary[] | null {
  if (!stories) return stories;
  const others = stories.filter((s) => s.ep !== story.ep);
  return [...others, story].sort((a, b) => a.ep - b.ep);
}

/**
 * The owner's portal. Gates on `visitor`, never on `settled && !isOwner`: the
 * owner check can time out after 8 seconds on a weak signal, and that must not
 * unmount a half-filled form. Until it's answered the tree stays exactly as it
 * is, typing goes to this device, and saving waits.
 */
export function ComicsPortal() {
  const { isOwner, visitor } = useOwnerState();
  const [view, setView] = useState<View>("stories");
  // `instance` names the form: a new story getting its number must not remount it.
  const [editing, setEditing] = useState<{ ep: number | null; instance: number } | null>(null);
  const [stories, setStories] = useState<OwnerStorySummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** The open form's story, read whole by its number: the list holds summaries only. */
  const [opened, setOpened] = useState<OwnerStory | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [requests, setRequests] = useState<LicenceRequest[] | null>(null);
  const [requestsError, setRequestsError] = useState<string | null>(null);
  const [notes, setNotes] = useState<GuestbookNoteRow[] | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState<DraftKey[]>([]);
  /** The open form has pictures in hand, which stop if it closes. */
  const uploading = useRef(false);
  const setUploading = useCallback((active: boolean) => {
    uploading.current = active;
  }, []);
  /** Saved by the open form, so a list fetched just before that can't say it's gone. */
  const savedHere = useRef(new Set<number>());
  /** The number the open form is for, so a story read for an earlier one is dropped. */
  const editingEpRef = useRef<number | null | undefined>(undefined);
  editingEpRef.current = editing ? editing.ep : undefined;
  const openedRef = useRef(opened);
  openedRef.current = opened;

  /** Counts list reads and whole-list answers, so an older read never lands on a newer list. */
  const listSeq = useRef(0);
  /**
   * Requests that bring back the whole list (reads, reorders, schedule chunks)
   * take a stamp as they start, and `listStamp` is the stamp of the one whose
   * list is on screen. A view that wrote something takes a stamp of its own
   * (`nextStamp`) and trusts only a list stamped after it: one asked for
   * earlier may have been made before the write, whenever its answer lands.
   */
  const stamps = useRef(0);
  const [listStamp, setListStamp] = useState(0);
  const nextStamp = useCallback(() => ++stamps.current, []);
  /** Reads the list again: "stale" when a newer list took its place, landed or not. */
  const refreshStories = useCallback(async (): Promise<ListRead> => {
    const seq = ++listSeq.current;
    const stamp = ++stamps.current;
    setLoadError(null);
    try {
      const { stories: fresh } = await portalApi.listStories();
      if (!Array.isArray(fresh)) throw new Error("The list came back unreadable. Try again.");
      if (seq !== listSeq.current) return "stale";
      setStories(fresh);
      setListStamp(stamp);
      return "ok";
    } catch (err) {
      if (seq !== listSeq.current) return "stale";
      setLoadError(errorMessage(err));
      return "failed";
    }
  }, []);
  /** A whole list a request answered with, stamped when that request started. */
  const takeStories = useCallback(
    (fresh: OwnerStorySummary[], stamp: number) => {
      // Never an empty screen for an answer that didn't hold a list: read it instead.
      if (!Array.isArray(fresh)) {
        void refreshStories();
        return;
      }
      listSeq.current += 1;
      setStories(fresh);
      setListStamp(stamp);
    },
    [refreshStories]
  );

  const loadOpened = useCallback(async (ep: number) => {
    setOpenError(null);
    try {
      const { story } = await portalApi.getStory(ep);
      if (editingEpRef.current === ep) setOpened(story);
    } catch (err) {
      if (editingEpRef.current === ep) setOpenError(errorMessage(err));
    }
  }, []);

  const refreshRequests = useCallback(async () => {
    setRequestsError(null);
    try {
      setRequests((await portalApi.licenceRequests()).requests);
    } catch (err) {
      setRequestsError(errorMessage(err));
    }
  }, []);

  const refreshNotes = useCallback(async () => {
    setNotesError(null);
    try {
      setNotes((await portalApi.guestbookNotes()).notes);
    } catch (err) {
      setNotesError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    if (!isOwner) return;
    void refreshStories();
    void refreshRequests();
    void refreshNotes();
  }, [isOwner, refreshNotes, refreshRequests, refreshStories]);

  // The open form's story, read whole once the owner is confirmed. A story this
  // same form has just saved is already here, so it isn't read again; opening it
  // again reads it afresh, since a schedule or a reorder may have changed it.
  const editingEp = editing ? editing.ep : null;
  const editingInstance = editing ? editing.instance : null;
  useEffect(() => {
    if (editingEp === null) {
      setOpened(null);
      setOpenError(null);
      return;
    }
    if (openedRef.current?.ep === editingEp) return;
    setOpened(null);
    setOpenError(null);
    if (isOwner) void loadOpened(editingEp);
  }, [editingEp, editingInstance, isOwner, loadOpened]);

  const retryOpened = useCallback(() => {
    if (editingEpRef.current != null) void loadOpened(editingEpRef.current);
  }, [loadOpened]);

  // On a weak signal the first try can easily fail, and a form may be waiting on it.
  useEffect(() => {
    if (!isOwner || (!loadError && !openError)) return;
    const retry = () => {
      if (document.visibilityState !== "visible") return;
      if (loadError) void refreshStories();
      if (openError) retryOpened();
    };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [isOwner, loadError, openError, refreshStories, retryOpened]);

  // After a reload, back to the form that was open. Effects only: localStorage
  // isn't there for the server's render.
  useEffect(() => {
    setUnsaved(listDraftKeys());
    const open = readOpenStory();
    if (open === null) return;
    setEditing({ ep: open === NEW_STORY_KEY ? null : open, instance: 0 });
    setView("editor");
  }, []);

  const openEditor = useCallback((ep: number | null) => {
    if (uploading.current && !window.confirm(LEAVE_WHILE_UPLOADING)) return;
    uploading.current = false;
    // Whatever was read for the last form goes, even for the same number: the new
    // form must start from a fresh read, not a copy from before a schedule.
    setOpened(null);
    setOpenError(null);
    setEditing((current) => ({ ep, instance: (current?.instance ?? 0) + 1 }));
    setView("editor");
    rememberOpenStory(ep ?? NEW_STORY_KEY);
  }, []);

  const closeEditor = useCallback(() => {
    uploading.current = false;
    setEditing(null);
    setView("stories");
    rememberOpenStory(null);
    setUnsaved(listDraftKeys());
  }, []);

  // Reopened after a reload, but it's gone: deleted elsewhere, say. Any draft stays kept.
  useEffect(() => {
    if (!stories || editing?.ep == null) return;
    if (!stories.some((s) => s.ep === editing.ep) && !savedHere.current.has(editing.ep)) {
      closeEditor();
    }
  }, [closeEditor, editing, stories]);

  /** The form's save or release answered with the whole story: the list keeps its summary. */
  const onSaved = useCallback((story: OwnerStory) => {
    savedHere.current.add(story.ep);
    setStories((current) => upsertStory(current, toOwnerSummary(story)));
    // The open form's own story, or the number a new one has just been given.
    const open = editingEpRef.current;
    if (open === null || open === story.ep) setOpened(story);
    setEditing((current) => {
      if (current?.ep !== null || !current) return current;
      rememberOpenStory(story.ep);
      return { ...current, ep: story.ep };
    });
  }, []);

  /** The review queue never works on the open form's story, so only the list changes. */
  const onReviewed = useCallback((story: OwnerStory) => {
    setStories((current) => upsertStory(current, toOwnerSummary(story)));
  }, []);

  const onDeleted = useCallback(
    (ep: number) => {
      savedHere.current.delete(ep);
      setStories((current) => current?.filter((s) => s.ep !== ep) ?? null);
      closeEditor();
    },
    [closeEditor]
  );

  const unhandled = requests?.filter((r) => !r.handled_at).length ?? 0;
  const waitingNotes = notes?.filter((n) => !n.approved_at).length ?? 0;
  const toReview = useMemo(() => reviewCount(stories ?? []), [stories]);
  const unsavedEps = useMemo(
    () => new Set(unsaved.filter((key): key is number => typeof key === "number")),
    [unsaved]
  );

  if (visitor) return <OwnerOnlyNotice />;

  const editingStory = editing?.ep != null && opened?.ep === editing.ep ? opened : null;

  return (
    <div className="max-w-3xl space-y-4">
      <nav aria-label="Comics portal" className="flex flex-wrap gap-2">
        <ViewButton active={view === "stories"} onClick={() => setView("stories")}>
          Stories
        </ViewButton>
        {editing ? (
          <ViewButton active={view === "editor"} onClick={() => setView("editor")}>
            {editing.ep === null ? "New story" : `Episode ${editing.ep}`}
          </ViewButton>
        ) : null}
        <ViewButton active={view === "review"} onClick={() => setView("review")}>
          Review queue{toReview > 0 ? ` (${toReview})` : ""}
        </ViewButton>
        <ViewButton active={view === "entries"} onClick={() => setView("entries")}>
          Entries
        </ViewButton>
        <ViewButton active={view === "insights"} onClick={() => setView("insights")}>
          Insights
        </ViewButton>
        <ViewButton active={view === "licence"} onClick={() => setView("licence")}>
          Licence requests
          {unhandled > 0 ? (
            <span
              aria-label={`${unhandled} waiting`}
              className="rounded-full bg-accent/10 px-2 text-xs font-semibold text-accent"
            >
              {unhandled}
            </span>
          ) : null}
        </ViewButton>
        <ViewButton active={view === "guestbook"} onClick={() => setView("guestbook")}>
          Guestbook
          {waitingNotes > 0 ? (
            <span
              aria-label={`${waitingNotes} waiting`}
              className="rounded-full bg-accent/10 px-2 text-xs font-semibold text-accent"
            >
              {waitingNotes}
            </span>
          ) : null}
        </ViewButton>
      </nav>

      <div hidden={view !== "stories"}>
        <StoriesView
          stories={stories}
          loadError={loadError}
          unsavedEps={unsavedEps}
          editing={Boolean(editing)}
          onEdit={openEditor}
          onStories={takeStories}
          onRetry={refreshStories}
          listStamp={listStamp}
          nextStamp={nextStamp}
        />
      </div>
      {/* Hidden, not unmounted: visiting another view can't lose what's typed. */}
      {editing ? (
        <div hidden={view !== "editor"}>
          <StoryEditor
            key={editing.instance}
            ep={editing.ep}
            story={editingStory}
            verified={isOwner}
            loadError={openError}
            onRetryLoad={retryOpened}
            onUploading={setUploading}
            onSaved={onSaved}
            onDeleted={onDeleted}
            onClose={closeEditor}
          />
          {/* Outside the story's form, and only once it has a number to save under. */}
          {editing.ep !== null ? (
            <ExtrasEditor key={`extras-${editing.ep}`} ep={editing.ep} verified={isOwner} />
          ) : null}
        </div>
      ) : null}
      {view === "review" ? (
        <ReviewView
          stories={stories}
          canSave={isOwner}
          skipEp={editing?.ep ?? null}
          onSaved={onReviewed}
        />
      ) : null}
      {view === "entries" ? <EntriesView enabled={isOwner} /> : null}
      {view === "insights" ? <InsightsView enabled={isOwner} /> : null}
      {view === "licence" ? (
        <LicenceView requests={requests} loadError={requestsError} onChanged={refreshRequests} />
      ) : null}
      {view === "guestbook" ? (
        <GuestbookView notes={notes} loadError={notesError} onChanged={refreshNotes} />
      ) : null}
    </div>
  );
}
