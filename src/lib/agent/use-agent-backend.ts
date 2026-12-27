"use client";

/**
 * Asks GET /api/ai/tool once which AI backend the server has (OpenClaw or GLM),
 * so UI like the header chip can show "AI: OpenClaw" when the owner's Ask Amr
 * buttons work without a BYOK key. Cached module-wide: the route's answer
 * doesn't change within a session.
 *
 * The route is owner-only, so callers pass `enabled: false` for visitors: no
 * request is made and the hook returns null (the chip then shows the BYOK
 * state). Disabling also drops the cached answer, so after the owner signs out
 * a visitor on the same browser doesn't keep seeing the owner's server AI.
 */

import { useEffect, useState } from "react";
import { TOOL_AI_OWNER_PATH } from "@/lib/ai/contract";

export interface AgentBackend {
  mode: "server" | "client";
  provider: string | null;
  model: string | null;
}

let cached: AgentBackend | null = null;

export function useAgentBackend({ enabled }: { enabled: boolean }): AgentBackend | null {
  const [state, setState] = useState<AgentBackend | null>(() => (enabled ? cached : null));

  useEffect(() => {
    if (!enabled) {
      cached = null;
      setState(null);
      return;
    }
    if (cached) {
      setState(cached);
      return;
    }
    let cancelled = false;
    fetch(TOOL_AI_OWNER_PATH, { method: "GET" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { mode?: string; provider?: string | null; model?: string | null } | null) => {
        if (cancelled || !j) return;
        cached = {
          mode: j.mode === "server" ? "server" : "client",
          provider: typeof j.provider === "string" ? j.provider : null,
          model: typeof j.model === "string" ? j.model : null,
        };
        setState(cached);
      })
      .catch(() => {
        /* unauth or offline — leave null, chip falls back to BYOK display */
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  // Gate the return too: the state from an earlier owner render must not
  // show for the one render between sign-out and the effect clearing it.
  return enabled ? state : null;
}
