import { expect } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";

/**
 * The shared half of test/ui/next-step-examples-*.test.tsx: each tool's
 * page with its example loaded and cleared, and the "Next step" card under
 * it (the real card, given the `nextStep` the page hands its wrapper).
 *
 * The test files mock the wrapper to the page plus the real card (as
 * next-step-page.test.tsx does) and every tool's rule to one step that
 * always applies, PROBE_STEP: the card then always shows, whatever the
 * tool's own rule would make of an empty workspace, and only what the page
 * says about its example changes it.
 */

/** The step the probe rule gives every tool. */
export const PROBE_STEP = "Probe step";

export interface ExampleCase {
  /** The tool, as the test names it. */
  tool: string;
  page: () => ReactElement;
  /** The button that shows the example; "Load an example" unless named. */
  load?: RegExp;
  /** Before the page opens: what the person picked last time, say. */
  before?: () => void;
  /** The tab the example button sits on, opened first. */
  tab?: string;
  /** Opens the part of the page the example button sits on, when that isn't a tab. */
  open?: () => void;
  /**
   * The example shows as the page opens (a first visit's starter, or an
   * older build's saved example): the card starts on the person's own data,
   * and Clear example makes it plain.
   */
  shownAtStart?: boolean;
}

const card = () => screen.getByRole("complementary", { name: PROBE_STEP });

/**
 * The card is the plain "Next step" over the person's own (empty) data;
 * while the example shows it says its step is for their own data; once
 * the example is cleared it is plain again.
 */
export async function expectCardFollowsExample({
  page,
  load,
  before,
  tab,
  open,
  shownAtStart,
}: ExampleCase): Promise<void> {
  before?.();
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>{page()}</LiveAnnouncerProvider>
    </TooltipProvider>
  );
  await screen.findByRole("complementary", { name: PROBE_STEP });

  if (!shownAtStart) {
    expect(card()).toHaveTextContent(/^Next stepProbe step/);
    // Radix tabs switch on the mouse going down.
    if (tab) fireEvent.mouseDown(screen.getByRole("tab", { name: tab }), { button: 0 });
    open?.();
    const [show] = await screen.findAllByRole("button", { name: load ?? /^Load an example/ });
    fireEvent.click(show);
  }
  await waitFor(() => expect(card()).toHaveTextContent(/^Next step for your own dataProbe step/));
  expect(card()).toHaveTextContent("This step reads what you've saved, not the example.");

  const [clear] = await screen.findAllByRole("button", { name: /^Clear example/ });
  fireEvent.click(clear);
  await waitFor(() => expect(card()).toHaveTextContent(/^Next stepProbe step/));
  expect(card()).not.toHaveTextContent(/not the example/);
}
