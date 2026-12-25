"use client";

/**
 * "Copy fill-in link": a link that lets each person write their own entries
 * on their own device (/know-each-other/fill#ask=…), offered as Copy, Share
 * and a QR code (when it fits one). The link carries the prompt lists (left
 * out when they are the starter lists), how many game facts to ask for, the
 * Johari word set and, if given, the facilitator's name, all after the #.
 *
 * What it asks for (the parts, how many facts, the word set) is kept in the
 * tool's settings (`linkParts`, `factsAsked`, `wordSetId`); the name is kept
 * only while the page is open. `link_made` is logged once per link, with the
 * parts it asks for, when it is copied, shared (once the share sheet sends
 * it) or drawn as a QR code (each link the open QR code draws).
 */

import dynamic from "next/dynamic";
import { part } from "@/components/shared/page-part";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { QrCode as QrIcon, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { KNOW_PART_HEADINGS, partInSentence } from "@/lib/know-each-other/credit";
import { KNOW_EACH_OTHER_ACTIONS } from "@/lib/history/event-actions";
import {
  KNOW_LINK_NOTHING,
  KNOW_LINK_TOO_LONG,
  fillLink,
  makeFillLink,
  type FillAsk,
} from "@/lib/know-each-other/pack";
import type { KnowSettings } from "@/lib/know-each-other/state";
import { hydrateKnowSettings, updateKnowSettings } from "@/lib/know-each-other/store";
import { KNOW_WORD_SETS, wordSet } from "@/lib/know-each-other/words";
import { KNOW_MAX, KNOW_PARTS, type KnowPart } from "@/lib/stores/workspace-types";
import { SELECT_CLASS } from "./fields";

// The QR encoder loads the first time a code is shown.
const QrCode = dynamic(
  part(() => import("@/components/collab/qr-code").then((m) => m.QrCode)),
  {
    ssr: false,
    loading: () => (
      <p role="status" className="text-xs text-sub">
        Drawing the QR code…
      </p>
    ),
  }
);

export interface FillLinkPanelProps {
  settings: KnowSettings;
  /** Log `link_made` with the parts the link asks for (never a name or text). */
  log: (action: string, payload?: Record<string, unknown>) => void;
}

/** Each part's name in the list of what a link asks for. */
const PART_LABEL: Record<KnowPart, string> = {
  manual: KNOW_PART_HEADINGS.manual,
  map: KNOW_PART_HEADINGS.map,
  facts: KNOW_PART_HEADINGS.facts,
  words: `Their own words for the ${KNOW_PART_HEADINGS.words}`,
};

/** A run of phrases as one: "a, b and c". */
const listed = (items: readonly string[]) =>
  items.length <= 1
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

/** "Asks for a user manual (8 prompts), a personal map (8 branches), 2 game facts and their own Johari words (With other people)." */
export function asksLine(ask: FillAsk): string {
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  const parts = ask.parts.map((p) => {
    switch (p) {
      case "manual":
        return `a ${partInSentence(KNOW_PART_HEADINGS.manual)} (${n(ask.manual.length, "prompt", "prompts")})`;
      case "map":
        return `a ${partInSentence(KNOW_PART_HEADINGS.map)} (${n(ask.map.length, "branch", "branches")})`;
      case "facts":
        return n(
          ask.facts,
          partInSentence(KNOW_PART_HEADINGS.facts).replace(/s$/, ""),
          partInSentence(KNOW_PART_HEADINGS.facts)
        );
      case "words":
        return `their own words for the ${KNOW_PART_HEADINGS.words} (${wordSet(ask.wordSetId).name})`;
    }
  });
  return `The link asks for ${listed(parts)}.`;
}

/** A setting the link asks with, written once this browser's settings are read back. */
function save(fn: (s: KnowSettings) => KnowSettings) {
  void hydrateKnowSettings().then(() => updateKnowSettings(fn));
}

export function FillLinkPanel({ settings, log }: FillLinkPanelProps) {
  const headingId = useId();
  const [host, setHost] = useState("");
  const [origin, setOrigin] = useState("");
  const [canShare, setCanShare] = useState(false);
  const [qr, setQr] = useState(false);
  /** Links already logged as made, by their code. */
  const logged = useRef(new Set<string>());
  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const made = useMemo(() => makeFillLink(settings, { host }), [settings, host]);
  const link = made.ok ? fillLink(made.code, origin) : null;

  /** Log the link as made, once per link. */
  const noteMade = useCallback(() => {
    if (!made.ok || logged.current.has(made.code)) return;
    logged.current.add(made.code);
    log(KNOW_EACH_OTHER_ACTIONS.LINK_MADE, { parts: made.ask.parts });
  }, [made, log]);

  // Each link drawn as a QR code is logged: the one shown when the code
  // opens, and each new one drawn while it stays open (a name typed, a part
  // changed). The fallback line for a link too long for a QR code isn't one.
  useEffect(() => {
    if (!qr || !link) return;
    let live = true;
    // The encoder's chunk is the one the QR code itself loads.
    void import("@/lib/qr/encode").then(
      ({ QR_MAX_BYTES }) => {
        if (live && new TextEncoder().encode(link).length <= QR_MAX_BYTES) noteMade();
      },
      () => {}
    );
    return () => {
      live = false;
    };
  }, [qr, link, noteMade]);

  const share = () => {
    if (!made.ok) return;
    void navigator
      .share({
        title: "Know Each Other",
        text: "Fill in how you like to work, then send me your reply.",
        url: fillLink(made.code, origin || window.location.origin),
      })
      // Logged once it's shared: a share sheet closed unsent isn't a link made.
      .then(noteMade)
      .catch(() => {
        /* closed, or not allowed: Copy still works */
      });
  };

  const toggleQr = () => setQr((open) => !open);

  const togglePart = (part: KnowPart, on: boolean) =>
    save((s) => {
      const wanted = new Set(s.linkParts);
      if (on) wanted.add(part);
      else wanted.delete(part);
      return { ...s, linkParts: KNOW_PARTS.filter((p) => wanted.has(p)) };
    });

  const picked = new Set(settings.linkParts);

  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-surface p-3"
    >
      <h3 id={headingId} className="text-sm font-medium text-text">
        Ask people to fill in their own
      </h3>
      <p className="text-xs text-sub">
        Send the link: each person writes on their own device and sends you back a reply code to
        paste here.
      </p>
      {made.ok ? (
        <>
          <p className="break-words text-xs text-sub">{asksLine(made.ask)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <CopyButton
              text={() => fillLink(made.code, origin || window.location.origin)}
              label="Copy fill-in link"
              announcement="Fill-in link copied"
              onCopied={noteMade}
              className="pointer-coarse:min-h-11"
            />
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 pointer-coarse:min-h-11"
              aria-expanded={qr}
              onClick={toggleQr}
            >
              <QrIcon aria-hidden="true" />
              {qr ? "Hide QR code" : "Show QR code"}
            </Button>
          </div>
          {qr && link && (
            <QrCode
              text={link}
              label="QR code for the fill-in link"
              className="w-44 max-w-full"
              fallback={
                <p className="text-xs text-sub">Too long for a QR code: copy or share the link.</p>
              }
            />
          )}
        </>
      ) : (
        <p className="text-xs text-danger" role="alert">
          {made.reason === "too_long" ? KNOW_LINK_TOO_LONG : KNOW_LINK_NOTHING}
        </p>
      )}

      <details className="min-w-0 rounded-md">
        <summary className="cursor-pointer py-2 text-sm text-sub hover:text-text pointer-coarse:min-h-11">
          Change what it asks for
        </summary>
        <div className="mt-2 flex min-w-0 flex-col gap-3">
          <fieldset className="min-w-0 space-y-1">
            <legend className="mb-1 text-sm text-text">Ask for</legend>
            {KNOW_PARTS.map((part) => (
              <label
                key={part}
                className="flex min-w-0 items-center gap-2 text-sm text-text pointer-coarse:min-h-11"
              >
                <input
                  type="checkbox"
                  className="h-4 w-4 shrink-0 accent-[var(--accent)]"
                  checked={picked.has(part)}
                  onChange={(e) => togglePart(part, e.target.checked)}
                />
                <span className="min-w-0 break-words">{PART_LABEL[part]}</span>
              </label>
            ))}
          </fieldset>
          <div className="flex min-w-0 flex-wrap gap-3">
            {picked.has("facts") && (
              <Field label="Game facts to ask for" className="min-w-0 basis-40">
                {(props) => (
                  <select
                    {...props}
                    className={SELECT_CLASS}
                    value={settings.factsAsked > 0 ? settings.factsAsked : 1}
                    onChange={(e) => {
                      // Read now: the select shows the stored value again before the write lands.
                      const factsAsked = Number(e.target.value);
                      save((s) => ({ ...s, factsAsked }));
                    }}
                  >
                    {Array.from({ length: KNOW_MAX.facts }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            {picked.has("words") && (
              // Named apart from the Johari tab's own "Word set", which shows
              // beside this panel: both write the set a window starts on.
              <Field label="Word set to pick from" className="min-w-0 basis-48">
                {(props) => (
                  <select
                    {...props}
                    className={SELECT_CLASS}
                    value={settings.wordSetId}
                    onChange={(e) => {
                      const wordSetId = wordSet(e.target.value).id;
                      save((s) => ({ ...s, wordSetId }));
                    }}
                  >
                    {KNOW_WORD_SETS.map((set) => (
                      <option key={set.id} value={set.id}>
                        {set.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
          </div>
          <Field
            label="Your name (optional)"
            hint="Shown at the top of their page, so they know who asked."
            className="min-w-0 sm:max-w-sm"
          >
            {(props) => (
              <Input
                {...props}
                value={host}
                maxLength={KNOW_MAX.name}
                autoComplete="name"
                onChange={(e) => setHost(e.target.value)}
                placeholder="e.g. Priya"
              />
            )}
          </Field>
        </div>
      </details>
    </section>
  );
}
