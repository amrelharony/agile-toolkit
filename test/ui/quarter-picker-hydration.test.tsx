import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, screen } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { QuarterPicker } from "@/components/shared/quarter-picker";
import { currentQuarter } from "@/lib/roadmap/quarters";

/**
 * The pages are built once. Built in the last days of December and opened on
 * 1 January, the picker's "2026 Q4 (this quarter)" and the years around it
 * were other words than the browser's, and React threw the page away and drew
 * it again (#418/#425).
 */
const Page = () => <QuarterPicker label="Quarter" value={currentQuarter()} onChange={() => {}} />;

let root: Root | null = null;
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("QuarterPicker on a page built last quarter", () => {
  it("hydrates without an error and shows the quarter it is now", () => {
    vi.setSystemTime(new Date(2026, 11, 29, 12));
    const html = renderToString(<Page />);
    vi.setSystemTime(new Date(2027, 0, 1, 9));
    const el = document.createElement("div");
    el.innerHTML = html;
    document.body.append(el);
    const problems: unknown[] = [];
    const error = vi.spyOn(console, "error").mockImplementation((...a) => void problems.push(a[0]));
    act(() => {
      root = hydrateRoot(el, <Page />, { onRecoverableError: (e) => problems.push(e) });
    });
    error.mockRestore();
    expect(problems).toEqual([]);
    expect(screen.getByRole("combobox")).toHaveValue("2027 Q1");
    expect(screen.getByRole("option", { name: "2027 Q1 (this quarter)" })).toBeInTheDocument();
  });
});
