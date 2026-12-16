/**
 * Text typed into a tool's form before React hydrates it.
 *
 * The form is in the server HTML, so it shows before the scripts arrive.
 * Typing into it then has no React handler behind it: hydration keeps the
 * words in the field but never puts them into state, and the next render (the
 * sign-in check settling, the saved workspace loading) writes the empty state
 * back. The words vanished from the focused field, and an Add then failed
 * on a blank title (or, mid-word, saved the tail of it).
 *
 * Now each form's fields are disabled in the server HTML and come alive in
 * the render right after hydration, at the same size (nothing on the page
 * moves). These tests play a cold start with the real components and store:
 * renderToString, paint that HTML, check no field can take typing, hydrate,
 * then run what production runs next (the app shell's rehydrates, the auth
 * context settling) and check that text typed once the fields are enabled
 * stays.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { cleanup, fireEvent, render } from "@testing-library/react";

vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, {
    success: () => {},
    error: () => {},
    info: () => {},
    warning: () => {},
    message: () => {},
    dismiss: () => {},
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("next/dynamic", () => ({
  default: () =>
    function DynamicStub() {
      return null;
    },
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/x",
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));
// The app shell's AuthProvider starts at "loading" on the server and in the
// first client render, then settles in a mount effect; every
// useAuthOptional() consumer (useHistoryLogger, in nearly every tool)
// re-renders then. This double keeps that contract.
const auth = vi.hoisted(() => {
  const LOADING = { status: "loading", user: null, profile: null, error: null };
  let value: Record<string, unknown> = LOADING;
  const subs = new Set<() => void>();
  return {
    LOADING,
    get: () => value,
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
    settle() {
      value = { status: "anonymous", user: null, profile: null, error: null };
      subs.forEach((f) => f());
    },
    reset() {
      value = LOADING;
    },
  };
});
vi.mock("@/lib/auth/auth-provider", async (importOriginal) => {
  const React = await import("react");
  return {
    ...(await importOriginal<typeof import("@/lib/auth/auth-provider")>()),
    useAuthOptional: () => React.useSyncExternalStore(auth.subscribe, auth.get, () => auth.LOADING),
  };
});
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ReadyFieldset } from "@/components/shared/ready-fieldset";
import { useHydrated } from "@/hooks/use-hydrated";
import { RiceScoringClient } from "@/app/(tools)/rice-scoring/rice-scoring-client";
import { IceScoreClient } from "@/app/(tools)/ice-score/ice-score-client";
import { MoscowClient } from "@/app/(tools)/moscow/moscow-client";
import { WsjfClient } from "@/app/(tools)/wsjf/wsjf-client";
import { CostOfDelayClient } from "@/app/(tools)/cost-of-delay/cost-of-delay-client";
import { EisenhowerClient } from "@/app/(tools)/eisenhower/eisenhower-client";
import { StaceyMatrixClient } from "@/app/(tools)/stacey-matrix/stacey-matrix-client";
import { TechRadarClient } from "@/app/(tools)/tech-radar/tech-radar-client";

const KEY = "agile-toolkit:workspace";
const INITIAL = useWorkspaceStore.getInitialState();

/** A tool as the app shell hosts it. */
function page(el: ReactElement) {
  return function Page() {
    return (
      <LiveAnnouncerProvider>
        <TooltipProvider>{el}</TooltipProvider>
      </LiveAnnouncerProvider>
    );
  };
}

/** Every field a user could type into or pick in. */
const fieldsIn = (c: HTMLElement) =>
  Array.from(
    c.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      'input:not([type="hidden"]), textarea, select'
    )
  );

const mounted: { root: Root | null; container: HTMLElement }[] = [];

/** The server HTML, painted, with no React behind it yet. */
function serverPaint(ui: () => ReactElement): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = renderToString(ui());
  document.body.appendChild(container);
  mounted.push({ root: null, container });
  return container;
}

/** The scripts arrive. Returns the console errors that mention hydration. */
async function hydrate(container: HTMLElement, ui: () => ReactElement) {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await act(async () => {
      mounted[mounted.length - 1].root = hydrateRoot(container, ui(), {
        onRecoverableError: () => {},
      });
    });
  } finally {
    errors.mockRestore();
  }
  return errors.mock.calls
    .map((a) => a.map(String).join(" "))
    .filter((l) => /did not match|hydrat|Expected server HTML/i.test(l));
}

/** What runs right after hydration in production: the shell's rehydrates, then auth settling. */
async function afterHydration() {
  await act(async () => {
    useWorkspaceStore.persist.rehydrate();
  });
  await act(async () => {
    await Promise.resolve(useWorkspaceStore.persist.rehydrate());
  });
  await act(async () => {
    auth.settle();
  });
}

const typeInto = (field: HTMLInputElement | HTMLTextAreaElement, text: string) => {
  field.focus();
  fireEvent.change(field, { target: { value: text } });
};

const savedRice: PrioritizationItem = {
  id: "saved-1",
  framework: "rice",
  title: "Saved earlier",
  fields: { reach: 50, reachPeriod: "quarter", impact: 1, confidence: 50, effort: 1 },
  status: "scored",
  updatedAt: "2026-12-01T09:00:00.000Z",
};

beforeEach(() => {
  auth.reset();
  localStorage.clear();
  useWorkspaceStore.setState(INITIAL, true);
  localStorage.clear();
});

afterEach(() => {
  for (const m of mounted.splice(0)) {
    const root = m.root;
    if (root) act(() => root.unmount());
    m.container.remove();
  }
  cleanup();
  localStorage.clear();
});

/** [tool, its page, the field typed into first]. */
const TOOLS: [string, () => ReactElement, string][] = [
  ["RICE", page(<RiceScoringClient />), "input"],
  ["ICE", page(<IceScoreClient />), "input"],
  ["MoSCoW", page(<MoscowClient />), "input"],
  ["WSJF", page(<WsjfClient />), "input"],
  ["Cost of Delay", page(<CostOfDelayClient />), "input"],
  ["Eisenhower", page(<EisenhowerClient />), "input"],
  ["Stacey Matrix", page(<StaceyMatrixClient />), 'input[aria-label="Item or problem"]'],
  ["Tech Radar", page(<TechRadarClient />), 'input[aria-label="Blip name"]'],
];

describe("a tool's form before and after hydration", () => {
  it.each(TOOLS)(
    "%s: no field takes typing before the scripts arrive, and text typed once they have stays",
    async (_tool, ui, firstField) => {
      const container = serverPaint(ui);
      const fields = fieldsIn(container);
      expect(fields.length).toBeGreaterThan(0);
      // Nothing to type into before React owns the fields.
      for (const f of fields) expect(f).toBeDisabled();

      const hydrationErrors = await hydrate(container, ui);
      expect(hydrationErrors).toEqual([]);
      // The same fields, now enabled, at once.
      for (const f of fields) expect(f).toBeEnabled();
      const title = container.querySelector<HTMLInputElement>(firstField)!;
      expect(fields).toContain(title);

      typeInto(title, "Test one");
      await afterHydration();
      expect(container.querySelector(firstField)).toBe(title);
      expect(title.value).toBe("Test one");
    }
  );

  it("RICE with saved rows: the form is disabled until hydration and keeps what's typed after", async () => {
    const ui = page(<RiceScoringClient />);
    const container = serverPaint(ui);
    const title = container.querySelector("input")!;
    expect(title).toBeDisabled();
    // This browser's saved workspace, read by the module-level rehydrate
    // before hydration, so the first client render differs from the server's.
    localStorage.setItem(
      KEY,
      JSON.stringify({ state: { prioritizations: [savedRice] }, version: 1 })
    );
    useWorkspaceStore.persist.rehydrate();
    await hydrate(container, ui);
    expect(title).toBeEnabled();
    typeInto(title, "Test one");
    await afterHydration();
    expect(container).toHaveTextContent("Saved earlier");
    expect(title.value).toBe("Test one");
  });
});

describe("ReadyFieldset", () => {
  function Probe({ seen }: { seen: boolean[] }) {
    seen.push(useHydrated());
    return (
      <ReadyFieldset>
        <input aria-label="Name" />
      </ReadyFieldset>
    );
  }

  it("is disabled in the server HTML, with no layout of its own beyond a block", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(
      <ReadyFieldset className="mt-2">
        <input aria-label="Name" />
      </ReadyFieldset>
    );
    const fieldset = host.querySelector("fieldset")!;
    expect(fieldset).toHaveAttribute("disabled");
    // min-w-0: a fieldset's default min-width (its content's) would let a
    // wide field push it past a narrow column.
    expect(fieldset).toHaveClass("min-w-0", "mt-2");
    expect(host.querySelector("input")).toBeDisabled();
  });

  it("is enabled from its first render when it mounts after hydration (an editor, a client navigation)", () => {
    const seen: boolean[] = [];
    const { getByLabelText } = render(<Probe seen={seen} />);
    expect(seen[0]).toBe(true);
    expect(getByLabelText("Name")).toBeEnabled();
  });
});
