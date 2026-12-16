import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServiceWorker } from "@/components/pwa/service-worker";

/**
 * Audit V3 D04: the page that registers the worker arrived before it, so the
 * app names that page to the worker once it is active (public/sw.js, "Pages
 * this worker never saw").
 */

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The browser's navigator.serviceWorker: a worker that becomes active when the test says. */
function workerApi({ controlled }: { controlled: boolean }) {
  const postMessage = vi.fn();
  let activate!: () => void;
  const ready = new Promise<{ active: { postMessage: typeof postMessage } }>((resolve) => {
    activate = () => resolve({ active: { postMessage } });
  });
  const api = {
    controller: controlled ? {} : null,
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
});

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

  it("leaves a page the worker saw as it loaded", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const { postMessage, activate } = workerApi({ controlled: true });
    render(<ServiceWorker />);
    activate();
    await flush();
    expect(postMessage).not.toHaveBeenCalled();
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
