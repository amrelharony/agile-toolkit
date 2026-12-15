"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { checkExtras, pickableTools } from "@/lib/comics/extras";
import { PortalError, errorMessage, portalApi } from "./portal-api";

/** "From the story's theme": the Select can't hold an empty value. */
const THEME = "theme";

/**
 * A saved story's own tool, under its editor. It saves on its own, through its
 * own route: the story's fields don't wait on it, and before migration 0033
 * runs this says so instead of failing the story's save.
 */
export function ExtrasEditor({ ep, verified }: { ep: number; verified: boolean }) {
  const tools = useMemo(() => pickableTools(), []);
  const [loaded, setLoaded] = useState(false);
  const [unavailable, setUnavailable] = useState<string | null>(null);
  const [tool, setTool] = useState(THEME);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!verified) return;
    let live = true;
    portalApi
      .storyExtras(ep)
      .then(({ extras }) => {
        if (!live) return;
        setTool(extras.tryTool ?? THEME);
        setLoaded(true);
      })
      .catch((err) => {
        if (!live) return;
        setUnavailable(errorMessage(err));
      });
    return () => {
      live = false;
    };
  }, [ep, verified]);

  const save = async () => {
    setError(null);
    setStatus(null);
    const checked = checkExtras({ tryTool: tool === THEME ? null : tool });
    if (!checked.ok) {
      setError("Pick a tool from the list.");
      return;
    }
    setBusy(true);
    try {
      const { extras } = await portalApi.saveExtras(ep, checked.extras);
      setTool(extras.tryTool ?? THEME);
      setStatus("Saved. The story's pages show it now.");
    } catch (err) {
      setError(err instanceof PortalError ? err.message : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby={`extras-${ep}`}
      className="mt-6 space-y-4 rounded-lg border border-border p-3"
    >
      <h3 id={`extras-${ep}`} className="font-semibold text-text">
        The story&apos;s own tool
      </h3>
      {unavailable ? (
        <p role="alert" className="text-sm text-danger">
          {unavailable}
        </p>
      ) : !loaded ? (
        <p className="text-sm text-sub">Loading…</p>
      ) : (
        <>
          <p className="text-sm text-sub">
            Take it to your team links the tool the story&apos;s theme picks. Pick one here to link
            a different tool.
          </p>

          <Field label="Try this with your team" hint="The tool under the story.">
            {(props) => (
              <Select value={tool} onValueChange={(value) => setTool(value)}>
                <SelectTrigger {...props}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={THEME}>From the story&apos;s theme</SelectItem>
                  {tools.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>

          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          {status ? (
            <p role="status" className="text-sm text-sub">
              {status}
            </p>
          ) : null}
          <Button type="button" variant="toolkit" disabled={!verified || busy} onClick={save}>
            Save the tool
          </Button>
        </>
      )}
    </section>
  );
}
