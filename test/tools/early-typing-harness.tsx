/**
 * A cold start for a tool page, shared by the early-typing census tests
 * (test/tools/early-typing-*.test.tsx): the server HTML painted with no
 * React behind it, then hydration, then what production runs right after it.
 *
 * Each test file mocks what a tool page needs around it itself (the app
 * shell's wrapper, toasts, next/navigation, next/dynamic), and the sign-in
 * context with ./early-typing-auth.
 */
import { readdirSync } from "node:fs";
import { act, type ComponentType, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { cleanup, fireEvent } from "@testing-library/react";
import { expect, vi } from "vitest";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { authDouble, guestDouble } from "./early-typing-auth";
import { settleDynamic } from "./early-typing-dynamic";

/** A tool as the app shell hosts it. */
export function page(Tool: ComponentType): () => ReactElement {
  return function Page() {
    return (
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <Tool />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
  };
}

type EntryField = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/**
 * Every control a person could type into, pick in or tick. Left out: the
 * visually hidden inputs and selects Radix renders beside its own switch,
 * slider and select buttons for native form posts (aria-hidden, nobody
 * reaches them), and anything inside a `hidden` panel.
 */
export function entryFields(c: HTMLElement): EntryField[] {
  return Array.from(
    c.querySelectorAll<EntryField>('input:not([type="hidden"]), textarea, select')
  ).filter((f) => !f.closest('[aria-hidden="true"], [hidden]') && f.style.display !== "none");
}

/** "textarea Notes", for a failing assertion. */
export function nameOf(f: Element): string {
  const id = f.getAttribute("id");
  const label = id ? f.ownerDocument.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
  const name =
    f.getAttribute("aria-label") ||
    label?.textContent ||
    f.getAttribute("placeholder") ||
    f.getAttribute("name") ||
    f.closest("label")?.textContent ||
    "";
  return `${f.tagName.toLowerCase()} ${name.trim()}`.trim();
}

/**
 * Disabled itself, or by a disabled fieldset around it. jsdom's :disabled
 * follows the fieldset rule whole, the first-legend exception included.
 */
const isDisabled = (f: Element) => f.matches(":disabled");

/** The names of the fields in `c` that take typing now. */
export function enabledFields(c: HTMLElement): string[] {
  return entryFields(c)
    .filter((f) => !isDisabled(f))
    .map(nameOf);
}

const mounted: { root: Root | null; container: HTMLElement }[] = [];

/** The server HTML, painted, with no React behind it yet. */
export function serverPaint(ui: () => ReactElement): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = renderToString(ui());
  document.body.appendChild(container);
  mounted.push({ root: null, container });
  return container;
}

/** The scripts arrive. Returns the console errors that mention hydration. */
export async function hydrate(container: HTMLElement, ui: () => ReactElement) {
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  const entry = mounted.find((m) => m.container === container)!;
  try {
    await act(async () => {
      entry.root = hydrateRoot(container, ui(), { onRecoverableError: () => {} });
    });
  } finally {
    errors.mockRestore();
  }
  return errors.mock.calls
    .map((a) => a.map(String).join(" "))
    .filter((l) => /did not match|hydrat|Expected server HTML/i.test(l));
}

/** The app shell's rehydrate of the saved workspace (it runs twice in production). */
export async function rehydrateWorkspace() {
  await act(async () => {
    useWorkspaceStore.persist.rehydrate();
  });
  await act(async () => {
    await Promise.resolve(useWorkspaceStore.persist.rehydrate());
  });
}

/** What runs right after hydration in production: the shell's rehydrates, then auth settling. */
export async function afterHydration() {
  await rehydrateWorkspace();
  await act(async () => {
    authDouble.settle();
  });
}

export function typeInto(field: HTMLInputElement | HTMLTextAreaElement, text: string) {
  field.focus();
  fireEvent.change(field, { target: { value: text } });
}

/**
 * The census: a tool's form takes no typing in the server HTML, and every
 * field the fieldset held is enabled once the page has hydrated, with no
 * hydration error (the fieldset renders the same on both sides).
 */
export async function expectReadyOnlyAfterHydration(ui: () => ReactElement) {
  const container = serverPaint(ui);
  const fields = entryFields(container);
  expect(fields.length, "the server HTML has a form").toBeGreaterThan(0);
  expect(
    fields.filter((f) => !isDisabled(f)).map(nameOf),
    "fields that take typing before hydration"
  ).toEqual([]);
  // A field disabled on its own (a live room's lock, say) stays so.
  const ownDisabled = new Set(fields.filter((f) => f.hasAttribute("disabled")).map(nameOf));

  const hydrationErrors = await hydrate(container, ui);
  expect(hydrationErrors).toEqual([]);
  const after = entryFields(container).filter((f) => !ownDisabled.has(nameOf(f)));
  expect(after.length).toBeGreaterThan(0);
  expect(after.filter(isDisabled).map(nameOf), "fields still disabled after hydration").toEqual([]);
}

/** A fresh workspace and sign-in for each test; call from beforeEach. */
export function resetWorld() {
  authDouble.reset();
  localStorage.clear();
  useWorkspaceStore.setState(useWorkspaceStore.getInitialState(), true);
  localStorage.clear();
}

/** Unmounts every painted page; call from afterEach. */
export function unmountAll() {
  for (const m of mounted.splice(0)) {
    const root = m.root;
    if (root) act(() => root.unmount());
    m.container.remove();
  }
  cleanup();
  localStorage.clear();
}

// ── The whole-app census ─────────────────────────────────────────────────

/** Every page under src/app, as its folder there ("." for the home page). */
export function appPages(): string[] {
  const routes: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(`src/app/${dir}`, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(dir === "." ? entry.name : `${dir}/${entry.name}`);
      else if (entry.name === "page.tsx") routes.push(dir);
    }
  };
  walk(".");
  return routes.sort();
}

/** Part `part` (from 1) of `parts` of appPages(), for a census split over files. */
export function appPagesPart(part: number, parts: number): string[] {
  const all = appPages();
  const size = Math.ceil(all.length / parts);
  return all.slice((part - 1) * size, part * size);
}

type PageProps = { params: Record<string, string>; searchParams: Record<string, string> };
type PageComponent = (props: PageProps) => ReactNode | Promise<ReactNode>;

/** The query a page gets in the census where its form needs one; any other gets none. */
const PAGE_QUERY: Record<string, Record<string, string>> = {
  // Squad Session's actions form is on an episode's session.
  "(tools)/squad-session": { ep: "1" },
};

/**
 * A value for each dynamic segment, one that every page with that segment
 * takes (a page refuses a bad one with notFound(), which fails its case).
 */
const SEGMENT_VALUE: Record<string, string> = {
  n: "1", // a comic episode
  tool: "planning-poker", // a tool with visitor rooms, and one a guest can be invited to
  code: "ABCDEFGHJKMN", // a well-formed visitor room code
  entityId: "entity-1",
  boardId: "board-1",
  roomCode: "ROOM42",
};

/** The params Next gives a page: a value for each `[segment]` of its route. */
function paramsOf(route: string): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [, name] of Array.from(route.matchAll(/\[(\w+)\]/g))) {
    const value = SEGMENT_VALUE[name];
    if (value === undefined) throw new Error(`${route}: give [${name}] a value in SEGMENT_VALUE`);
    params[name] = value;
  }
  return params;
}

/** The pages for someone with no guest session yet; every other guest page wants one. */
const NO_GUEST_SESSION = new Set(["(guest)/guest/join"]);

/** A page's server HTML, with its dynamic imports rendered as Next renders them. */
export async function pageServerHtml(route: string): Promise<string> {
  const file = route === "." ? "@/app/page" : `@/app/${route}/page`;
  const Page = ((await import(/* @vite-ignore */ file)) as { default: PageComponent }).default;
  guestDouble.signIn(!NO_GUEST_SESSION.has(route));
  const props: PageProps = { params: paramsOf(route), searchParams: PAGE_QUERY[route] ?? {} };
  // An async server page is awaited for its element; any other is a component.
  const Sync = Page as ComponentType<PageProps>;
  const body = Page.constructor.name === "AsyncFunction" ? await Page(props) : <Sync {...props} />;
  const ui = page(() => <>{body}</>);
  let html = renderToString(ui());
  for (let round = 0; round < 5 && (await settleDynamic()); round++) html = renderToString(ui());
  return html;
}

/**
 * Fields a page may show enabled in its server HTML. Each says why; a new
 * entry needs as good a reason. An entry that lets no field through is
 * stale, and fails the census (staleAllowances): left in, it would let the
 * next field on its page through unasked.
 */
const ALLOWED: Record<string, (field: Element) => boolean> = {
  // The board switcher holds one option on the server ("No boards yet"):
  // nothing can be picked before hydration.
  "(tools)/canvas": (f) =>
    f instanceof HTMLSelectElement &&
    f.getAttribute("aria-label") === "Active board" &&
    f.options.length <= 1,
  // Its forms are gated on their own branch; drop this entry when it lands.
  "(tools)/wardley-map": () => true,
  // The folder picker takes no typing: it opens the system's folder dialog,
  // and no render clears a file input (React never writes its value).
  "settings/comics/import": (f) => f instanceof HTMLInputElement && f.type === "file",
};

/** The pages whose ALLOWED entry let a field through, in this run. */
const allowanceUsed = new Set<string>();

/** The fields of a page's server HTML that take typing, less the allowed ones. */
export async function typingFieldsInServerHtml(route: string): Promise<string[]> {
  const host = document.createElement("div");
  host.innerHTML = await pageServerHtml(route);
  document.body.appendChild(host);
  try {
    const allowed = ALLOWED[route] ?? (() => false);
    const fields = entryFields(host).filter((f) => !isDisabled(f));
    if (fields.some(allowed)) allowanceUsed.add(route);
    return fields.filter((f) => !allowed(f)).map(nameOf);
  } finally {
    host.remove();
  }
}

/**
 * The ALLOWED entries gone stale: one naming no page, or one for a page
 * among `routes` (read already, in this run) that let no field through.
 */
export function staleAllowances(routes: string[]): string[] {
  const pages = new Set(appPages());
  return Object.keys(ALLOWED).filter(
    (route) => !pages.has(route) || (routes.includes(route) && !allowanceUsed.has(route))
  );
}
