import type { ReactNode } from "react";
import { InkCircle } from "@/components/ink/ink-circle";
import { PersonBadge, personPaint } from "@/components/ink/person-badge";
import { roleHolders, templateOf } from "@/lib/decisions/model";
import { TEMPLATES } from "@/lib/decisions/templates";
import { draftArrow, draftBox, draftLine, nib } from "@/lib/ink/draft";
import type { InkTone } from "@/lib/ink/types";
import type { Decision, DecisionRole, DecisionTemplate } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * Who plays which role, in the order a decision passes them: what is known
 * goes to the one who proposes, past the ones who must agree, up to the one
 * who decides, and on to the ones who carry it out or are told.
 */
const WAY: Readonly<Record<DecisionTemplate, readonly (DecisionRole | "decider")[]>> = {
  adr: [],
  daci: ["contributor", "driver", "decider", "informed"],
  rapid: ["input", "recommend", "agree", "decider", "perform"],
};

export interface RoleStop {
  role: DecisionRole | "decider";
  /** As its field below is labelled. */
  label: string;
  /** The role's letter: the one in brackets, or its first. */
  letter: string;
  names: string[];
}

/** A record's roles in the order the decision passes them; none for an ADR, which names only a decider. */
export function roleStops(d: Decision): RoleStop[] {
  const template = templateOf(d);
  const spec = TEMPLATES[template];
  return WAY[template].map((role) => {
    const label =
      role === "decider"
        ? spec.deciderLabel
        : (spec.roles.find((r) => r.role === role)?.label ?? role);
    const names = role === "decider" ? [d.decider ?? ""] : roleHolders(d, role);
    return {
      role,
      label,
      letter: /\((\w)\)/.exec(label)?.[1] ?? label.charAt(0),
      names: names.map((n) => n.trim()).filter(Boolean),
    };
  });
}

/** How many stand there, and how many more there are: never "+1" where that one would fit. */
export function standing(
  names: readonly string[],
  room: number
): { shown: string[]; more: number } {
  if (names.length <= room) return { shown: [...names], more: 0 };
  return { shown: names.slice(0, room - 1), more: names.length - room + 1 };
}

const CHAIR = [
  nib("M7.4 2.4Q7 10 7.4 19.6", 2.2, 3),
  nib("M20.4 2.6Q20.8 10 20.4 19.4", 2.2, 4),
  nib("M7.2 5.4Q14 4.8 20.6 5.6", 2.2, 5),
  nib("M7.4 11Q14 10.4 20.4 11.2", 2.2, 6),
  nib("M4.6 19.8L23.2 19.4L24.6 23.4L3.2 23.8Z", 2.2, 7),
  nib("M5.2 23.8L4.6 33.4", 2.2, 8),
  nib("M22.6 23.4L23.4 33.2", 2.2, 9),
].join("");

/** Nobody has this role yet. */
function EmptyChair() {
  return (
    <svg viewBox="0 0 28 34" className="h-[2.125rem] w-7" focusable="false" data-chair="">
      <path className="ink-paint ink-fill-paper" d="M4.6 19.8L23.2 19.4L24.6 23.4L3.2 23.8Z" />
      <path className="ink-fill-sub" d={CHAIR} />
    </svg>
  );
}

const POST = draftBox(1.6, 1, 5, 60, { seed: 4, r: 1 });
const POST_LINE = nib(POST, 1.8, 6);
const BEAM = draftBox(1, 1.4, 98, 6.4, { seed: 9, r: 1.6 });

function GatePost() {
  return (
    <svg
      viewBox="0 0 8 62"
      preserveAspectRatio="none"
      className="h-full w-2 shrink-0"
      focusable="false"
    >
      <path className="ink-paint ink-fill-wood" d={POST} />
      <path className="ink-fill-ink" d={POST_LINE} />
    </svg>
  );
}

/** The gate that those who must agree stand in: each of them can keep it shut. */
function Gate({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex h-full items-end pt-1.5">
      <svg
        viewBox="0 0 100 9"
        preserveAspectRatio="none"
        className="absolute -left-1 top-0 z-10 h-[0.5625rem] w-[calc(100%+0.5rem)]"
        focusable="false"
      >
        <path className="ink-paint ink-fill-paper" d={BEAM} />
        <path className="ink-paint ink-fill-wood" d={BEAM} />
        <path
          className="ink-rule ink-tone-ink"
          d={BEAM}
          strokeWidth={1.8}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <GatePost />
      {children}
      <GatePost />
    </div>
  );
}

const LONG = draftArrow(1, 8, 26, 8, { seed: 5, head: 8 });
const ARROW = `${nib(LONG.shaft, 2.4, 3)}${nib(LONG.head, 2.4, 4)}`;
const SHORT_HEAD = nib("M2.4 3.2Q5.6 5.8 7.8 8Q5.4 10.4 2.6 13", 2.2, 5);
const GROUND = nib(draftLine(1, 3, 119, 3, { seed: 8 }), 2.2, 4);

function Onward() {
  return (
    <span className="flex h-[4.5rem] shrink-0 items-end self-start pb-5">
      <svg
        viewBox="0 0 10 16"
        className="h-4 w-2.5 @[36rem]:hidden"
        focusable="false"
        aria-hidden="true"
      >
        <path className="ink-fill-ink" d={SHORT_HEAD} />
      </svg>
      <svg
        viewBox="0 0 28 16"
        className="hidden h-4 w-7 @[36rem]:block"
        focusable="false"
        aria-hidden="true"
      >
        <path className="ink-fill-ink" d={ARROW} />
      </svg>
    </span>
  );
}

const SHOULDERS = "M2.2 17.4Q2.4 5.6 11.6 3.4Q18 1.8 24.4 3.2Q33.6 5.4 33.8 17.2Z";
const SHOULDERS_LINE = nib("M2.2 17.6Q2.4 5.6 11.6 3.4Q18 1.8 24.4 3.2Q33.6 5.4 33.8 17.4", 2.2, 5);

/** Someone who stands there: the badge is the head. */
function Standing({ paint, children }: { paint: InkTone; children: ReactNode }) {
  return (
    <span className="inline-flex flex-col items-center">
      <span className="relative z-10">{children}</span>
      <svg
        viewBox="0 0 36 18"
        className="-mt-1 h-3.5 w-7 @[36rem]:h-[1.125rem] @[36rem]:w-9"
        focusable="false"
      >
        <path className="ink-paint ink-fill-paper" d={SHOULDERS} />
        <path className={cn("ink-paint", PAINT[paint])} d={SHOULDERS} />
        <path className="ink-fill-ink" d={SHOULDERS_LINE} />
      </svg>
    </span>
  );
}

const PAINT: Readonly<Partial<Record<InkTone, string>>> = {
  accent: "ink-fill-accent",
  accent2: "ink-fill-accent2",
  accent3: "ink-fill-accent3",
  wood: "ink-fill-wood",
  info: "ink-fill-info",
  plum: "ink-fill-plum",
  moss: "ink-fill-moss",
  paper: "ink-fill-paper",
};

/** How many stand side by side where there is room for them. */
const ROOM = 3;

function People({ names }: { names: readonly string[] }) {
  const { shown, more } = standing(names, ROOM);
  return (
    <>
      {/* A phone has room for one at each stop; the rest are counted beside the letter. */}
      <span className="inline-flex @[36rem]:hidden">
        <Standing paint={personPaint(names[0])}>
          <PersonBadge name={names[0]} className="h-7 w-7" />
        </Standing>
      </span>
      <span className="hidden @[36rem]:flex">
        {shown.map((name, i) => (
          <span key={i} className={cn("inline-flex", i > 0 && "-ml-1.5")}>
            <Standing paint={personPaint(name)}>
              <PersonBadge name={name} />
            </Standing>
          </span>
        ))}
        {more > 0 && (
          <span className="-ml-1.5 inline-flex">
            <Standing paint="paper">
              <InkCircle seed={more} className="h-9 w-9">
                +{more}
              </InkCircle>
            </Standing>
          </span>
        )}
      </span>
    </>
  );
}

/**
 * The way a DACI or RAPID decision takes through its people. A picture of the
 * fields under it, which stay the place to read and change them, so it is
 * hidden from assistive tech whole.
 */
export function RoleMap({ decision }: { decision: Decision }) {
  const stops = roleStops(decision);
  if (stops.length === 0) return null;
  return (
    <div className="@container" aria-hidden="true" data-role-map="">
      <div className="flex items-start gap-1 @[36rem]:gap-2">
        {stops.map((stop, i) => {
          const people = stop.names.length === 0 ? <EmptyChair /> : <People names={stop.names} />;
          return [
            i > 0 && <Onward key={`to-${stop.role}`} />,
            <div
              key={stop.role}
              className="flex min-w-0 flex-1 basis-0 flex-col items-center text-center"
              data-role-stop={stop.role}
              data-people={stop.names.length}
            >
              <div className="flex h-[4.5rem] w-full flex-col items-center justify-end">
                {stop.role === "agree" ? <Gate>{people}</Gate> : people}
                {stop.role === "decider" && <Step />}
              </div>
              <svg
                viewBox="0 0 120 6"
                preserveAspectRatio="none"
                className="block h-1.5 w-full"
                focusable="false"
              >
                <path className="ink-fill-ink" d={GROUND} />
              </svg>
              <span className="mt-1 text-xs font-semibold text-text @[36rem]:hidden">
                {stop.letter}
                {stop.names.length > 1 && (
                  <span className="font-normal text-sub"> +{stop.names.length - 1}</span>
                )}
              </span>
              <span className="mt-1 hidden max-w-full break-words text-xs font-semibold text-text @[36rem]:block">
                {stop.label}
              </span>
              {stop.names.length > 0 && (
                <span className="hidden max-w-full text-xs text-sub @[36rem]:line-clamp-2 @[36rem]:break-words">
                  {stop.names.join(", ")}
                </span>
              )}
            </div>,
          ];
        })}
      </div>
    </div>
  );
}

const STEP = draftBox(1.4, 1.4, 61, 15, { seed: 7, r: 2 });
const STEP_LINE = nib(STEP, 2, 8);

/** The one with the last word stands a step higher than the rest. */
function Step() {
  return (
    <svg
      viewBox="0 0 64 17"
      className="-mb-0.5 h-3 w-11 @[36rem]:h-[1.0625rem] @[36rem]:w-16"
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={STEP} />
      <path
        className="ink-paint"
        d={STEP}
        style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
      />
      <path className="ink-fill-ink" d={STEP_LINE} />
    </svg>
  );
}
