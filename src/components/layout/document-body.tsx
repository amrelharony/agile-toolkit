"use client";

import { useEffect, type ReactNode } from "react";
import { InkDefs } from "@/components/ink/ink-defs";
import { ServiceWorker } from "@/components/pwa/service-worker";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSaveTypingOnLeave } from "@/hooks/use-save-typing-on-leave";
import { NotifyProvider } from "@/lib/notify/provider";
import { watchComposingKeys } from "@/lib/utils/composing-keys";
import { watchDateBoxes } from "@/lib/utils/date-box-typing";
import { watchNumberBoxes } from "@/lib/utils/number-box-typing";
import { watchScriptedFocus } from "@/lib/utils/scripted-focus";
import { AppShell } from "./app-shell";
import { AppToaster } from "./app-toaster";
import { ThemeRestore } from "./theme-restore";

/**
 * One client entry for the shared UI. A separate entry per provider made
 * Next serialize the layout's chunk list six times in every route payload.
 * Server-rendered pages still pass through unchanged as children.
 */
export function DocumentBody({ children }: { children: ReactNode }) {
  useSaveTypingOnLeave();
  useEffect(watchComposingKeys, []);
  useEffect(watchNumberBoxes, []);
  useEffect(watchDateBoxes, []);
  useEffect(watchScriptedFocus, []);
  return (
    <>
      <InkDefs />
      <TooltipProvider>
        <AppShell>{children}</AppShell>
        <AppToaster />
        <NotifyProvider />
      </TooltipProvider>
      <ServiceWorker />
      <ThemeRestore />
    </>
  );
}
