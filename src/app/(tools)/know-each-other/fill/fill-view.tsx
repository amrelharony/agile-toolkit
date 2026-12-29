"use client";

/**
 * The fill-in page (/know-each-other/fill#ask=…): a teammate writes their
 * own user manual, personal map, game facts and own words, from the link
 * the facilitator sent, and makes a reply code to send back.
 *
 * It never mounts the tool's page: no workspace store, no history, no
 * gamification signal, and no tool verbs for Amr (NOT_TOOL_PAGES). What the
 * person writes is kept in this tab only (sessionStorage, as a draft per
 * link) until they close the tab or clear it, and leaves the page only when
 * they copy or share their reply, as the notice at the top says.
 *
 * The address's fragment is read after mount, and again when it changes:
 * no `#ask=` asks the starter lists; an `#ask=` that can't be read (cut by a
 * chat app, edited) says so, as Poker's estimate page does.
 */

import dynamic from "next/dynamic";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Eraser, Send, Share2 } from "lucide-react";
import { ToolPageWrapper } from "@/components/layout/tool-page-wrapper";
import { AmrBeside } from "@/components/shared/amr-still";
import { EmptyState } from "@/components/shared/empty-state";
import { WorkspaceLoading } from "@/components/shared/workspace-loading";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { part } from "@/components/shared/page-part";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { InkArt } from "@/components/ink/ink-art";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useClientToday } from "@/hooks/use-client-today";
import {
  PART_FACT,
  PART_MANUAL,
  PART_MAP,
  PART_WINDOW,
} from "@/lib/ink/drawings/options/know-each-other";
import type { InkDrawing } from "@/lib/ink/types";
import {
  JOHARI_CREDIT,
  KNOW_GAME_NAME,
  KNOW_PART_HEADINGS,
  PERSONAL_MAPS_CREDIT,
} from "@/lib/know-each-other/credit";
import {
  EMPTY_FILL_DRAFT,
  fillDraftFor,
  fillProblems,
  hasFillDraft,
  hydrateFillDraft,
  makeFillReply,
  setFillDraft,
  useFillDraft,
  type FillDraft,
  type FillField,
} from "@/lib/know-each-other/fill-draft";
import {
  KNOW_REPLY_LINK_MAX,
  fillAskFromHash,
  newKnowReplyId,
  replyLink,
  type FillAsk,
  type KnowReply,
} from "@/lib/know-each-other/pack";
import { wordLabel, wordSet } from "@/lib/know-each-other/words";
import { AMR_BROKEN_LINK } from "@/lib/mascot/pictures/broken-link";
import { AMR_SEND_IT_YOURSELF } from "@/lib/mascot/pictures/send-it-yourself";
import type { ChoiceDraft, ChoiceSheet } from "@/lib/realtime/vote-room/choice";
import {
  KNOW_FILL_NOTICE,
  KNOW_NEW_REPLY_LINE,
  KNOW_REPLY_WARNING,
} from "@/lib/site/know-disclosure";
import { KNOW_MAX } from "@/lib/stores/workspace-types";
import type { FormErrors } from "@/lib/utils/form";
import { focusFirstInvalid } from "@/lib/utils/form";
import { hashSeed } from "@/lib/utils/random";
import { undoable } from "@/lib/utils/undoable";
import { fillReplyMarkdown } from "./markdown";

// The word picker and the export load when they're first shown.
const ChoiceAnswerForm = dynamic(
  part(() =>
    import("@/components/collab/vote-room/choice-answer-form").then((m) => m.ChoiceAnswerForm)
  ),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-sm text-sub">
        Loading the words…
      </p>
    ),
  }
);
const ExportButton = dynamic(
  part(() => import("@/components/shared/export-button").then((m) => m.ExportButton)),
  { ssr: false }
);

/** Who sent the link, as the page names them. */
const hostOf = (ask: Pick<FillAsk, "host"> | null) => ask?.host ?? "the facilitator";

/** The notice at the top (W4), with the facilitator's name in it. */
export function fillNotice(host: string | null): string {
  return KNOW_FILL_NOTICE.split("{name}").join(host ?? "the facilitator");
}

/** The line beside Copy reply and Share (W5). */
export function replyWarning(host: string | null): string {
  return KNOW_REPLY_WARNING.split("{name}").join(host ?? "the facilitator");
}

/** The line under the reply: a new reply replaces only the parts it holds. */
export function newReplyLine(host: string | null): string {
  return KNOW_NEW_REPLY_LINE.split("{name}").join(host ?? "the facilitator");
}

export function FillView() {
  // Null until this browser has read its own address (the server has no fragment).
  const [hash, setHash] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setHash(window.location.hash);
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const ask = useMemo(() => (hash === null ? null : fillAskFromHash(hash)), [hash]);

  return (
    <ToolPageWrapper
      title="Fill in your own"
      description={`Write how you like to work, then send your reply to ${hostOf(ask)}.`}
    >
      {hash === null ? (
        <WorkspaceLoading>Reading the link…</WorkspaceLoading>
      ) : ask ? (
        // A new link starts a new draft.
        <FillForm key={hash} ask={ask} packKey={hashSeed(hash)} />
      ) : (
        <EmptyState picture={AMR_BROKEN_LINK}>
          <p className="text-sm text-text">
            This link doesn&apos;t hold a complete list of questions.
          </p>
          <p className="mt-1 text-sm text-sub">
            Ask the facilitator to send it again, and open the whole link.
          </p>
        </EmptyState>
      )}
    </ToolPageWrapper>
  );
}

const SECTION = "flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-surface px-4 py-4";

function FillForm({ ask, packKey }: { ask: FillAsk; packKey: number }) {
  const has = (part: FillAsk["parts"][number]) => ask.parts.includes(part);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    // Opening a link only reads: another link's draft stays, for going back to it.
    void hydrateFillDraft().then(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, [packKey]);
  const stored = useFillDraft((s) => fillDraftFor(s.drafts, packKey));
  const draft = stored ?? EMPTY_FILL_DRAFT;

  const [attempted, setAttempted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [made, setMade] = useState<{ reply: KnowReply; codes: string[] } | null>(null);
  const [focusInvalid, setFocusInvalid] = useState(0);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const replyHeadingRef = useRef<HTMLHeadingElement>(null);
  const replyHeadingId = useId();
  const mapRuleId = useId();
  const errors: FormErrors<FillField> = useMemo(
    () => (attempted ? fillProblems(ask, draft).errors : {}),
    [attempted, ask, draft]
  );

  useEffect(() => {
    if (focusInvalid > 0) focusFirstInvalid(fieldsRef.current);
  }, [focusInvalid]);
  useEffect(() => {
    if (made) replyHeadingRef.current?.focus();
  }, [made]);

  /** Change the draft: a reply made from the old one is gone. */
  const change = (fn: (d: FillDraft) => FillDraft) => {
    setMade(null);
    setProblem(null);
    setFillDraft(packKey, fn);
  };

  const make = (e?: React.FormEvent) => {
    e?.preventDefault();
    const r = makeFillReply(ask, draft, newKnowReplyId());
    if (!r.ok) {
      setAttempted(true);
      setProblem(r.problem ?? null);
      setFocusInvalid((n) => n + 1);
      return;
    }
    setAttempted(false);
    setProblem(null);
    setMade({ reply: r.reply, codes: r.codes });
  };

  const clear = () => {
    const saved = fillDraftFor(useFillDraft.getState().drafts, packKey);
    nameRef.current?.focus();
    if (!saved || !hasFillDraft(saved)) return;
    undoable({
      id: `know-fill-clear-${Date.now()}`,
      label: "Cleared your draft",
      apply: () => {
        setMade(null);
        setAttempted(false);
        setProblem(null);
        setFillDraft(packKey, () => EMPTY_FILL_DRAFT);
      },
      revert: () => setFillDraft(packKey, () => saved),
    });
  };

  if (!ready) return <WorkspaceLoading>Reading your draft…</WorkspaceLoading>;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <p
        role="note"
        className="rounded-lg border border-accent/20 bg-accent/10 px-3 py-2.5 text-sm text-text"
      >
        {fillNotice(ask.host)}
      </p>

      <form onSubmit={make} noValidate className="flex flex-col gap-4">
        <div ref={fieldsRef} className="flex flex-col gap-4">
          <div className={SECTION}>
            <Field label="Your name" error={errors.name} required>
              {(props) => (
                <Input
                  {...props}
                  ref={nameRef}
                  value={draft.name}
                  maxLength={KNOW_MAX.name}
                  autoComplete="name"
                  onChange={(e) => change((d) => ({ ...d, name: e.target.value }))}
                  placeholder="e.g. Maya"
                />
              )}
            </Field>
          </div>

          {has("manual") && (
            <PartSection
              drawing={PART_MANUAL}
              heading={KNOW_PART_HEADINGS.manual}
              lead="Every prompt is optional."
            >
              {ask.manual.map((q) => (
                <Field
                  key={q.id}
                  label={q.label}
                  hint={q.text}
                  error={errors[`manual:${q.id}`]}
                  className="min-w-0"
                >
                  {(props) => (
                    <Textarea
                      {...props}
                      rows={2}
                      value={draft.manual[q.id] ?? ""}
                      maxLength={KNOW_MAX.answer}
                      onChange={(e) =>
                        change((d) => ({ ...d, manual: { ...d.manual, [q.id]: e.target.value } }))
                      }
                    />
                  )}
                </Field>
              ))}
            </PartSection>
          )}

          {has("map") && (
            <PartSection
              drawing={PART_MAP}
              heading={KNOW_PART_HEADINGS.map}
              lead={`A few things on each branch, one per line: up to ${KNOW_MAX.branchItems}.`}
              leadId={mapRuleId}
              credit={<SectionCreditLine credit={PERSONAL_MAPS_CREDIT} />}
            >
              {ask.map.map((b) => (
                <Field
                  key={b.id}
                  label={b.label}
                  hint={b.text}
                  error={errors[`map:${b.id}`]}
                  className="min-w-0"
                >
                  {(props) => (
                    <Textarea
                      {...props}
                      // The line rule is the part's lead, shown once: each branch reads it out too.
                      aria-describedby={[props["aria-describedby"], mapRuleId]
                        .filter(Boolean)
                        .join(" ")}
                      rows={3}
                      value={draft.map[b.id] ?? ""}
                      maxLength={KNOW_MAX.branchItems * (KNOW_MAX.mapItem + 1)}
                      onChange={(e) =>
                        change((d) => ({ ...d, map: { ...d.map, [b.id]: e.target.value } }))
                      }
                    />
                  )}
                </Field>
              ))}
            </PartSection>
          )}

          {has("facts") && (
            <PartSection
              drawing={PART_FACT}
              heading={KNOW_PART_HEADINGS.facts}
              lead={`For ${KNOW_GAME_NAME}: the team guesses whose fact is whose. Something true about you that few people here would know.`}
            >
              {ask.factIdeas.length > 0 && (
                <div className="min-w-0 text-sm text-sub">
                  <p>Ideas:</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-5">
                    {ask.factIdeas.map((idea, i) => (
                      <li key={i} className="break-words">
                        {idea}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {Array.from({ length: ask.facts }, (_, i) => (
                <Field
                  key={i}
                  label={`Fact ${i + 1}`}
                  error={errors[`fact:${i}`]}
                  className="min-w-0"
                >
                  {(props) => (
                    <Input
                      {...props}
                      value={draft.facts[i] ?? ""}
                      maxLength={KNOW_MAX.fact}
                      onChange={(e) =>
                        change((d) => {
                          const facts = Array.from(
                            { length: Math.max(d.facts.length, i + 1) },
                            (_, j) => d.facts[j] ?? ""
                          );
                          facts[i] = e.target.value;
                          return { ...d, facts };
                        })
                      }
                    />
                  )}
                </Field>
              ))}
            </PartSection>
          )}
        </div>
      </form>

      {has("words") && (
        <WordsPart
          ask={ask}
          picks={draft.words}
          onPick={(words) => change((d) => ({ ...d, words }))}
        />
      )}

      <div className="flex flex-col gap-2">
        {errors.entries && (
          <p className="text-sm text-danger" role="alert">
            {errors.entries}
          </p>
        )}
        {problem && (
          <p className="text-sm text-danger" role="alert">
            {problem}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className="h-11 gap-2" onClick={() => make()}>
            <Send aria-hidden="true" />
            Make my reply
          </Button>
          <Button type="button" variant="ghost" className="h-11 gap-2" onClick={clear}>
            <Eraser aria-hidden="true" />
            Clear my draft
          </Button>
        </div>
      </div>

      {made && (
        <ReplyPanel
          made={made}
          host={ask.host}
          headingId={replyHeadingId}
          headingRef={replyHeadingRef}
        />
      )}
    </div>
  );
}

/** A part's heading, with the drawing the facilitator's page gives that part. */
function PartTitle({ drawing, children }: { drawing: InkDrawing; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <InkArt drawing={drawing} still rich className="h-11 w-11 shrink-0" />
      <div className="flex min-w-0 flex-col gap-1">{children}</div>
    </div>
  );
}

function PartSection({
  drawing,
  heading,
  lead,
  leadId,
  credit,
  children,
}: {
  drawing: InkDrawing;
  heading: string;
  lead: string;
  /** The lead's id, for fields that name it in their own description. */
  leadId?: string;
  credit?: React.ReactNode;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={SECTION}>
      <PartTitle drawing={drawing}>
        <h2 id={id} className="font-display text-lg text-text">
          {heading}
        </h2>
        <p id={leadId} className="text-sm text-sub">
          {lead}
        </p>
      </PartTitle>
      {children}
      {credit}
    </section>
  );
}

/**
 * Own words for the Johari window, picked with the vote kit's checkbox form
 * (up to 4). Once kept they show as a line, with Pick again and Remove my
 * words; picking again keeps the earlier words until new ones are kept.
 */
function WordsPart({
  ask,
  picks,
  onPick,
}: {
  ask: FillAsk;
  picks: readonly string[];
  onPick: (words: string[]) => void;
}) {
  const set = wordSet(ask.wordSetId);
  const headingId = useId();
  const [picking, setPicking] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  /** Where focus goes once the part has redrawn: the pressed button is gone by then. */
  const focus = useRef<"summary" | "heading" | "form" | null>(null);
  const labels = picks.map((w) => wordLabel(set.id, w)).filter((w): w is string => Boolean(w));
  const showForm = picking || labels.length === 0;

  useEffect(() => {
    const want = focus.current;
    focus.current = null;
    if (want === "summary") summaryRef.current?.focus();
    else if (want === "heading") headingRef.current?.focus();
    else if (want === "form") {
      sectionRef.current?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.focus();
    }
  }, [showForm, labels.length]);

  const sheet: ChoiceSheet = useMemo(
    () => ({
      id: `words-${set.id}`,
      title: `Pick up to ${KNOW_MAX.picks} words that fit you`,
      mode: "multi",
      limit: KNOW_MAX.picks,
      options: set.words.map((w) => ({ id: w.id, text: w.label })),
    }),
    [set]
  );

  const keep = async (d: ChoiceDraft) => {
    const ids = set.words.filter((w) => (d[w.id] ?? 0) > 0).map((w) => w.id);
    onPick(ids);
    focus.current = "summary";
    setPicking(false);
    return "sent" as const;
  };

  return (
    <section ref={sectionRef} aria-labelledby={headingId} className={SECTION}>
      <PartTitle drawing={PART_WINDOW}>
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-lg text-text focus:outline-none"
        >
          Your own words
        </h2>
        <p className="text-sm text-sub">
          For your {KNOW_PART_HEADINGS.words}: words from “{set.name}”.
        </p>
      </PartTitle>
      {showForm ? (
        <>
          {labels.length > 0 && (
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-text">
              <p className="min-w-0 break-words">Your words now: {labels.join(", ")}.</p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="pointer-coarse:min-h-11"
                onClick={() => {
                  focus.current = "summary";
                  setPicking(false);
                }}
              >
                Cancel
              </Button>
            </div>
          )}
          <ChoiceAnswerForm sheet={sheet} submitLabel="Keep these words" onSubmit={keep} />
        </>
      ) : (
        <div className="flex min-w-0 flex-col gap-2">
          <p
            ref={summaryRef}
            tabIndex={-1}
            className="break-words text-sm text-text focus:outline-none"
          >
            Your words: {labels.join(", ")}.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="pointer-coarse:min-h-11"
              onClick={() => {
                focus.current = "form";
                setPicking(true);
              }}
            >
              Pick again
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="pointer-coarse:min-h-11"
              onClick={() => {
                focus.current = "heading";
                onPick([]);
              }}
            >
              Remove my words
            </Button>
          </div>
        </div>
      )}
      <SectionCreditLine credit={JOHARI_CREDIT} />
    </section>
  );
}

/** The reply once made: its code (or codes), Copy reply, Copy link, Share and the writer's own copy. */
function ReplyPanel({
  made,
  host,
  headingId,
  headingRef,
}: {
  made: { reply: KnowReply; codes: string[] };
  host: string | null;
  headingId: string;
  headingRef: React.RefObject<HTMLHeadingElement>;
}) {
  const today = useClientToday();
  const [origin, setOrigin] = useState("");
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);
  const { codes, reply } = made;
  const text = codes.join("\n");
  const one = codes.length === 1 && codes[0].length <= KNOW_REPLY_LINK_MAX ? codes[0] : null;
  const markdown = useMemo(() => fillReplyMarkdown(reply, today), [reply, today]);

  const share = () => {
    void navigator.share({ title: "My answers for Know Each Other", text }).catch(() => {
      /* closed, or not allowed: the copy buttons still work */
    });
  };

  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-success/20 bg-success/10 px-4 py-4"
    >
      <AmrBeside picture={AMR_SEND_IT_YOURSELF}>
        <div className="flex flex-col gap-3">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-lg text-text focus:outline-none"
          >
            Your reply
          </h2>
          <p className="text-sm text-text" role="status">
            {codes.length === 1
              ? "Your reply is ready."
              : `Your reply is ready, in ${codes.length} codes: send all of them.`}
          </p>
        </div>
      </AmrBeside>
      <div className="flex min-w-0 flex-col gap-2">
        {codes.map((code, i) => (
          <p
            key={i}
            className="max-h-32 overflow-y-auto break-all rounded-md border border-border bg-card px-2 py-1.5 font-data text-xs text-text"
          >
            {code}
          </p>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <CopyButton
          text={text}
          label="Copy reply"
          announcement="Reply copied"
          className="pointer-coarse:min-h-11"
        />
        {one && (
          <CopyButton
            text={() => replyLink(one, origin || window.location.origin)}
            label="Copy link"
            announcement="Link copied"
            className="pointer-coarse:min-h-11"
          />
        )}
        {canShare && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 pointer-coarse:min-h-11"
            onClick={share}
          >
            <Share2 aria-hidden="true" />
            Share
          </Button>
        )}
      </div>
      <p className="text-xs text-sub">{replyWarning(host)}</p>
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
        <span className="text-sm text-text">Download my answers</span>
        <ExportButton
          filename="my-know-each-other-answers"
          markdown={markdown}
          context="your answers"
        />
      </div>
      <p className="text-xs text-sub">{newReplyLine(host)}</p>
    </section>
  );
}
