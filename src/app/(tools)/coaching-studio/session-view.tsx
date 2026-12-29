"use client";

/**
 * One coaching session: its model, day, status and who it's about; on a
 * session about your own situation, what's going on (and Talk it through,
 * which loads only there); on one with someone you coach, the line that
 * keeps Amr's AI out of it; Clean Language's words; OSKAR's two 0–10
 * pickers above its Scale step; one card per step; the model's credit; Mark
 * done (or Open again) and Delete.
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import { CheckCircle2, CircleDot, Link2, Trash2 } from "lucide-react";
import { useAnnounce } from "@/components/a11y/live-announcer";
import { SectionCreditLine } from "@/components/sectioned/section-credit";
import { BlurTextarea } from "@/components/shared/blur-fields";
import { part } from "@/components/shared/page-part";
import { ScalePicker, type ScaleStep } from "@/components/shared/scale-picker";
import { Button } from "@/components/ui/button";
import { cheer } from "@/lib/celebrate/cheer";
import { COACH_FORMATS, modelName } from "@/lib/coaching/models";
import {
  dayLabel,
  dueActions,
  localStampDay,
  sessionWho,
  withAbout,
  withScale,
  withSessionStatus,
} from "@/lib/coaching/model";
import { situationById } from "@/lib/coaching/situations";
import { COACHING_STUDIO_ACTIONS } from "@/lib/history/event-actions";
import { COACH_SELF_ONLY_LINE } from "@/lib/site/coaching-disclosure";
import { COACHING_MAX } from "@/lib/stores/workspace-types";
import { CleanWords } from "./clean-words";
import type { SessionHandle } from "./coaching-handle";
import { ScaleLadder } from "./scale-ladder";
import { StepCard } from "./step-card";
import { StepPath } from "./step-path";

/** Talk it through loads only on a session about your own situation. */
const TalkPanelLazy = dynamic(
  part(() => import("./talk-panel").then((m) => m.TalkPanel)),
  {
    ssr: false,
    loading: () => null,
  }
);

const ZERO_TO_TEN: readonly ScaleStep[] = Array.from({ length: 11 }, (_, n) => ({ value: n }));

/** OSKAR's two numbers on the 0 to 10 line: where things are, and where they'd be happy. */
function ScaleLine({ handle }: { handle: SessionHandle }) {
  const { record: s, write } = handle;
  const set = (which: "now" | "wanted", value: number | null) => {
    write((cur, now) => withScale(cur, which, value, now));
  };
  if (s.status === "done") {
    const read = (n: number | undefined) => (n === undefined ? "not set" : `${n} of 10`);
    return (
      <div className="space-y-2 rounded-lg border border-border bg-card p-3">
        <ScaleLadder now={s.scale?.now} wanted={s.scale?.wanted} />
        <p className="text-sm text-text">
          Where things are today: {read(s.scale?.now)}. Where you&apos;d be happy:{" "}
          {read(s.scale?.wanted)}.
        </p>
      </div>
    );
  }
  return (
    <div className="grid gap-3 rounded-lg border border-border bg-card p-3 @4xl:grid-cols-2">
      <div className="min-w-0 @4xl:col-span-2">
        <ScaleLadder now={s.scale?.now} wanted={s.scale?.wanted} />
      </div>
      <ScalePicker
        label="Where things are today"
        steps={ZERO_TO_TEN}
        value={s.scale?.now ?? null}
        onValueChange={(v) => set("now", v)}
        onClear={() => set("now", null)}
        hint="0 is the worst it could be, 10 is that day."
        optionsClassName="grid grid-cols-6 sm:inline-flex"
        size="sm"
      />
      <ScalePicker
        label="Where you'd be happy"
        steps={ZERO_TO_TEN}
        value={s.scale?.wanted ?? null}
        onValueChange={(v) => set("wanted", v)}
        onClear={() => set("wanted", null)}
        hint="It needn't be 10."
        optionsClassName="grid grid-cols-6 sm:inline-flex"
        size="sm"
      />
    </div>
  );
}

/** "What's going on" on a session about your own situation, saved when the field is left. */
function About({ handle }: { handle: SessionHandle }) {
  const { record: s, write } = handle;
  const [problem, setProblem] = useState<string | null>(null);
  const starter = situationById(s.kind);
  const id = `${s.id}-about`;
  return (
    <div className="space-y-1.5">
      {s.status === "done" ? (
        <>
          <p className="text-sm font-medium text-text">What&apos;s going on</p>
          <p className="whitespace-pre-wrap break-words text-sm text-text">
            {s.about?.trim() || "Nothing written."}
          </p>
        </>
      ) : (
        <>
          <label htmlFor={id} className="text-sm font-medium text-text">
            What&apos;s going on
          </label>
          <BlurTextarea
            id={id}
            rows={3}
            value={s.about ?? ""}
            maxLength={COACHING_MAX.about}
            placeholder="e.g. Our Daily Scrum runs long"
            aria-describedby={`${id}-hint`}
            onCommit={(v) => {
              const w = write((cur, now) => withAbout(cur, { about: v }, now));
              setProblem(w.ok ? null : w.message);
            }}
          />
        </>
      )}
      <p id={`${id}-hint`} className="text-xs text-sub">
        Talk it through needs this. Describe people by their role.
        {starter && <> Closest starter: {starter.label}.</>}
      </p>
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}

function StatusBar({ handle }: { handle: SessionHandle }) {
  const { record: s, write, log, example } = handle;
  const announce = useAnnounce();
  const [said, setSaid] = useState<string | null>(null);
  const done = s.status === "done";

  const markDone = () => {
    const w = write((cur, now) => withSessionStatus(cur, "done", now));
    if (!w.ok) return;
    if (!example) {
      log(COACHING_STUDIO_ACTIONS.SESSION_DONE, { sessionId: s.id, model: s.model });
      cheer("coaching-studio", "done");
    }
    setSaid("Marked done.");
    announce("Marked done.");
  };
  const openAgain = () => {
    const w = write((cur, now) => withSessionStatus(cur, "open", now));
    if (!w.ok) return;
    log(COACHING_STUDIO_ACTIONS.SESSION_REOPENED, { sessionId: s.id });
    setSaid("Opened again.");
    announce("Opened again.");
  };

  return (
    <div
      className="flex flex-col gap-2 rounded-lg border border-border bg-surface/40 p-3 sm:flex-row sm:items-center sm:justify-between"
      data-status={s.status}
    >
      <p className="flex min-w-0 items-start gap-1.5 text-sm text-text">
        {done ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        ) : (
          <CircleDot className="mt-0.5 h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
        )}
        <span>
          {done
            ? `Done${s.doneAt ? ` on ${dayLabel(localStampDay(s.doneAt))}` : ""}. Open it again to change it.`
            : "Open. Mark it done when the talk is over."}
        </span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {said && <span className="text-sm text-sub">{said}</span>}
        {done ? (
          <Button type="button" variant="outline" size="sm" onClick={openAgain}>
            Open again
          </Button>
        ) : (
          <Button type="button" variant="toolkit" size="sm" onClick={markDone}>
            Mark done
          </Button>
        )}
      </div>
    </div>
  );
}

export function SessionView({
  handle,
  today,
  agreementTitle,
  onOpenAgreement,
  onRemove,
}: {
  handle: SessionHandle;
  /** Today (YYYY-MM-DD), "" while the page hydrates. */
  today: string;
  /** The title of the agreement it runs under, when that agreement is here. */
  agreementTitle?: string;
  onOpenAgreement?: () => void;
  onRemove: () => void;
}) {
  const { record: s } = handle;
  const format = COACH_FORMATS[s.model];
  const [word, setWord] = useState(() => s.words?.[0] ?? "");
  const late = dueActions(s, today).length;

  return (
    <div className="space-y-4 @container">
      <p className="text-sm text-sub">
        {[
          modelName(s.model),
          dayLabel(s.date),
          s.status === "done" ? "Done" : "Open",
          sessionWho(s),
        ]
          .filter(Boolean)
          .join(" · ")}
        {late > 0 && (
          <span className="font-medium text-warning">
            {" "}
            · {late === 1 ? "1 action past its date" : `${late} actions past their date`}
          </span>
        )}
      </p>
      {/* A title runs to 120 characters: it wraps rather than run off a phone. */}
      {agreementTitle !== undefined && onOpenAgreement && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-auto max-w-full justify-start gap-1.5 whitespace-normal px-2 py-1.5 text-left text-xs text-sub hover:text-accent md-fine:h-auto"
          onClick={onOpenAgreement}
        >
          <Link2 className="h-4 w-4" aria-hidden="true" />
          <span className="min-w-0 break-words">
            Runs under: {agreementTitle || "Coaching agreement"}
          </span>
        </Button>
      )}

      {s.self ? (
        <>
          <About handle={handle} />
          <TalkPanelLazy key={s.id} handle={handle} />
        </>
      ) : (
        <p className="rounded-lg border border-border bg-surface/40 p-3 text-sm text-sub">
          {COACH_SELF_ONLY_LINE}
        </p>
      )}

      {s.model === "clean" && <CleanWords handle={handle} picked={word} onPick={setWord} />}

      <StepPath session={s} format={format} />
      <div className="grid gap-4 @xl:grid-cols-2">
        {format.sections.map((def) => (
          <div key={`${s.id}:${def.id}`} className="min-w-0 space-y-3">
            {def.scale && <ScaleLine handle={handle} />}
            <StepCard handle={handle} def={def} today={today} word={word} />
          </div>
        ))}
      </div>

      <SectionCreditLine credit={format.credit} />
      <StatusBar handle={handle} />

      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-1.5 text-danger hover:text-danger"
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete this session
        </Button>
      </div>
    </div>
  );
}
