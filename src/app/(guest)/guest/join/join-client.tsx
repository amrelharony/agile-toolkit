"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PresenceBadge } from "@/app/(tools)/canvas/components/presence-badge";
import { ChosenTick } from "@/components/ink/choice-picture";
import { Button } from "@/components/ui/button";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { AlertTriangle } from "lucide-react";
import { SQUAD_COLORS, SQUAD_COLOR_NAMES } from "@/lib/squads/colors";
import { cn } from "@/lib/utils";
import { AmrStill } from "@/components/shared/amr-still";
import { AMR_WELCOME_IN } from "@/lib/mascot/pictures/welcome-in";
import { AMR_WRONG_FIT } from "@/lib/mascot/pictures/wrong-fit";

interface Props {
  initialCode: string;
  nextUrl: string;
}

/** "a minute", "an hour" or "5 minutes", from a retry-after header in seconds. */
function waitWords(retryAfter: string | null): string {
  const minutes = Math.ceil(Number(retryAfter) / 60);
  if (!(minutes > 1)) return "a minute";
  return minutes >= 60 ? "an hour" : `${minutes} minutes`;
}

export function JoinClient({ initialCode, nextUrl }: Props) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [displayName, setDisplayName] = useState("");
  const [color, setColor] = useState<string>(SQUAD_COLORS[0]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The server didn't know the code: Amr shows that it doesn't fit. */
  const [wrongCode, setWrongCode] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setWrongCode(false);
    // Codes are base64url, so any whitespace came from a paste that wrapped
    // or picked up a space; the server compares the exact 32 characters.
    const trimmedCode = code.replace(/\s+/g, "");
    const trimmedName = displayName.trim();
    if (!trimmedCode || !trimmedName) {
      setError("Code and display name are required.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/guest/redeem", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          code: trimmedCode,
          displayName: trimmedName,
          color,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        const code = j.error ?? `failed_${res.status}`;
        if (code === "squad_not_found") {
          setError("That code isn't valid. Double-check with whoever shared it.");
          setWrongCode(true);
        } else if (code === "invalid_input") {
          setError("Display name or color is invalid.");
        } else if (code === "service_unavailable") {
          setError("The guest service is not configured on this deployment.");
        } else if (code === "name_taken") {
          setError(
            "Someone in this squad already uses that name. If it's you, add an initial or a number."
          );
        } else if (code === "rate_limited") {
          setError(
            `Too many tries from this connection. Try again in ${waitWords(res.headers.get("retry-after"))}.`
          );
        } else {
          setError("Couldn't join. Please try again.");
        }
        setSubmitting(false);
        return;
      }
      router.push(nextUrl || "/guest");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen-dvh flex items-center justify-center px-6 py-12">
      <div className="w-full max-w-lg space-y-6">
        <header className="text-center space-y-2">
          <AmrStill
            picture={wrongCode ? AMR_WRONG_FIT : AMR_WELCOME_IN}
            decorative
            className="mx-auto"
          />
          <h1 className="text-2xl font-semibold text-text">Join as a guest</h1>
          <p className="text-sub text-sm">
            Enter the squad code you were given, then pick a display name.
          </p>
        </header>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 border border-danger/40 bg-danger/10 rounded px-3 py-2 text-sm text-danger"
          >
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={onSubmit}>
          {/* Disabled until hydration: text typed earlier would be lost. */}
          <ReadyFieldset className="space-y-4">
            <label className="block">
              <span className="text-xs text-sub mb-1 block">Squad code</span>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Paste your invite code"
                // The code is case-sensitive: iOS would capitalise the first
                // letter and the server would say it isn't valid.
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                inputMode="text"
                // 44 px tall with 16 px text on touch at any width (iOS zooms
                // on a focused field under 16 px, and a landscape phone is
                // wider than md); 36 px / 14 px only for a mouse at md+.
                className="w-full h-11 pointer-fine:md:h-9 bg-surface border border-border rounded px-3 text-base pointer-fine:md:text-sm text-text font-mono focus:outline-none focus:border-accent"
              />
            </label>

            <label className="block">
              <span className="text-xs text-sub mb-1 block">Display name</span>
              <span className="flex items-center gap-3">
                <PresenceBadge name={displayName} color={color} className="h-11 w-11 text-lg" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How others will see you"
                  maxLength={60}
                  className="min-w-0 flex-1 h-11 pointer-fine:md:h-9 bg-surface border border-border rounded px-3 text-base pointer-fine:md:text-sm text-text focus:outline-none focus:border-accent"
                />
              </span>
            </label>

            <fieldset className="space-y-2">
              <legend className="text-xs text-sub">Your color</legend>
              <div className="grid w-fit grid-cols-4 gap-3 pt-1 sm:grid-cols-8">
                {SQUAD_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    aria-label={SQUAD_COLOR_NAMES[c]}
                    aria-pressed={color === c}
                    className={cn(
                      "min-touch-coarse relative h-10 w-10 rounded-full transition-transform",
                      // The browser's own ring says where the keyboard is; this one is the choice.
                      color === c
                        ? "scale-110 ring-2 ring-text ring-offset-2 ring-offset-bg"
                        : "hover:scale-105"
                    )}
                  >
                    <PresenceBadge
                      name={displayName}
                      color={c}
                      className="h-full w-full text-base"
                    />
                    {color === c && <ChosenTick className="absolute -right-2 -top-2" />}
                  </button>
                ))}
              </div>
            </fieldset>

            <Button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-accent text-bg hover:bg-accent/80"
            >
              {submitting ? "Joining…" : "Join squad"}
            </Button>
          </ReadyFieldset>
        </form>
      </div>
    </main>
  );
}
