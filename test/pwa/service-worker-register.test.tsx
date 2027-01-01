import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServiceWorker } from "@/components/pwa/service-worker";

/**
 * Audit V3 D04: the page that registers the worker arrived before it, and a
 * page reached by an in-app link never passes through it as a page load, so
 * the app names those pages to the worker once it is active (public/sw.js,
 * "Pages this worker never saw").
 */

/** The app router's address, which the test moves. */
const route = vi.hoisted(() => ({
  pathname: "/",
  query: "",
  /** While set, the part that reads the address is suspended, as before it hydrates. */
  wait: null as Promise<void> | null,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => {
    if (route.wait) throw route.wait;
    return route.pathname;
  },
  useSearchParams: () => new URLSearchParams(route.query),
}));

/** A client navigation: the address bar and the router both move. */
function go(pathname: string, query = "") {
  route.pathname = pathname;
  route.query = query;
  window.history.pushState(null, "", query ? `${pathname}?${query}` : pathname);
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The browser's navigator.serviceWorker: a worker that becomes active when the test says. */
function workerApi({ controlled }: { controlled: boolean }) {
  const postMessage = vi.fn();
  let activate!: () => void;
  const ready = new Promise<{ active: { postMessage: typeof postMessage } }>((resolve) => {
    activate = () => resolve({ active: { postMessage } });
  });
  const api = {
    controller: (controlled ? {} : null) as object | null,
    ready,
    register: vi.fn(async () => ({})),
    getRegistrations: vi.fn(async () => []),
  };
  Object.defineProperty(navigator, "serviceWorker", { value: api, configurable: true });
  return { api, postMessage, activate };
}

/** The files the browser lists as loaded by this page. */
function loaded(names: string[]) {
  vi.spyOn(performance, "getEntriesByType").mockImplementation((type: string) =>
    type === "resource" ? names.map((name) => ({ name }) as PerformanceEntry) : []
  );
}

afterEach(() => {
  Reflect.deleteProperty(navigator, "serviceWorker");
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  route.wait = null;
  go("/");
});

/** The pages named to the worker, by address. */
const named = (postMessage: ReturnType<typeof vi.fn>) =>
  postMessage.mock.calls.map(([message]) => (message as { url: string }).url);

describe("the service worker's page", () => {
  it("names the page it loaded before any worker, once one is active", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { api, postMessage, activate } = workerApi({ controlled: false });
    const origin = window.location.origin;
    loaded([
      `${origin}/_next/static/chunks/main-app.js`,
      `${origin}/_next/static/css/app.css`,
      `${origin}/api/mascot/weather`,
      `https://cdn.elsewhere.test/_next/static/chunks/other.js`,
    ]);
    render(<ServiceWorker />);
    await flush();
    expect(api.register).toHaveBeenCalledWith("/sw.js", { scope: "/" });
    expect(postMessage).not.toHaveBeenCalled();

    activate();
    await flush();
    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage).toHaveBeenCalledWith({
      type: "save-page",
      url: window.location.href,
      files: [`${origin}/_next/static/chunks/main-app.js`, `${origin}/_next/static/css/app.css`],
    });
  });

  it("includes files still loading when the first worker takes over, once per address", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { postMessage, activate } = workerApi({ controlled: false });
    const prefix = `${location.origin}/_next/static/`;
    loaded([prefix + "core.js"]);
    render(<ServiceWorker />);
    const assets = document.createElement("div");
    assets.innerHTML = `
      <script src="/_next/static/core.js"></script>
      <script src="/_next/static/notebook.js"></script>
      <link rel="stylesheet" href="/_next/static/notebook.css">
      <link rel="preload" as="font" href="/_next/static/text.woff2">
      <link rel="prefetch" href="/_next/static/unvisited.js">
      <script src="https://other.example/_next/static/external.js"></script>
      <script src="/api/ignored"></script>
    `;
    document.body.append(assets);
    try {
      activate();
      await flush();
      expect(postMessage).toHaveBeenCalledWith({
        type: "save-page",
        url: location.href,
        files: ["core.js", "notebook.js", "notebook.css", "text.woff2"].map(
          (name) => prefix + name
        ),
      });
    } finally {
      assets.remove();
    }
  });

  it("names the first page when the worker takes over before the page is ready to", async () => {
    // A slow phone: the worker registers, activates and claims the open page
    // while the part that names pages still waits for its turn to render.
    vi.stubEnv("NODE_ENV", "production");
    const { api, postMessage, activate } = workerApi({ controlled: false });
    let hydrate!: () => void;
    route.wait = new Promise<void>((resolve) => (hydrate = resolve));
    render(<ServiceWorker />);
    await flush();
    expect(api.register).toHaveBeenCalled();
    api.controller = {};
    activate();
    await act(async () => {
      route.wait = null;
      hydrate();
      await flush();
    });
    expect(named(postMessage)).toEqual([window.location.href]);
  });

  it("leaves a page the worker saw as it loaded", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { postMessage, activate } = workerApi({ controlled: true });
    render(<ServiceWorker />);
    activate();
    await flush();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("names each page reached by a link, a story's episode included", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { postMessage, activate } = workerApi({ controlled: true });
    const origin = window.location.origin;
    const view = render(<ServiceWorker />);
    activate();
    await flush();

    go("/retro");
    view.rerender(<ServiceWorker />);
    await flush();
    go("/comics", "ep=8");
    view.rerender(<ServiceWorker />);
    await flush();
    go("/comics", "ep=9");
    view.rerender(<ServiceWorker />);
    await flush();
    // A render with the address unchanged names nothing more.
    view.rerender(<ServiceWorker />);
    await flush();

    expect(named(postMessage)).toEqual([
      `${origin}/retro`,
      `${origin}/comics?ep=8`,
      `${origin}/comics?ep=9`,
    ]);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: "save-page" }));
  });

  it("names the first page and a link's page reached before the worker was active", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { postMessage, activate } = workerApi({ controlled: false });
    const origin = window.location.origin;
    const view = render(<ServiceWorker />);
    go("/standup");
    view.rerender(<ServiceWorker />);
    await flush();
    expect(postMessage).not.toHaveBeenCalled();

    activate();
    await flush();
    expect(named(postMessage)).toEqual([`${origin}/`, `${origin}/standup`]);
  });

  it("names nothing when the worker is switched off", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_DISABLE_SW", "1");
    const { api, postMessage, activate } = workerApi({ controlled: false });
    render(<ServiceWorker />);
    activate();
    await flush();
    expect(api.getRegistrations).toHaveBeenCalled();
    expect(api.register).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("names nothing outside production", async () => {
    const { api, postMessage, activate } = workerApi({ controlled: false });
    render(<ServiceWorker />);
    activate();
    await flush();
    expect(api.register).not.toHaveBeenCalled();
    expect(postMessage).not.toHaveBeenCalled();
  });
});
