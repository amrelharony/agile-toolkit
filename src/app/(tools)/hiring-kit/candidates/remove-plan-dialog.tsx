"use client";

import { useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { countText } from "@/lib/hiring/candidates/model";

/**
 * Removing a plan that has candidates: remove the plan only (its
 * candidates stay under "Candidates of a removed role" until they're
 * removed there or expire), or "Remove its <n> candidates too". Either way
 * one Undo puts back everything the choice removed. Focus starts on
 * Cancel, so Enter never removes anything by accident. Loaded on first use.
 */
export function RemovePlanDialog({
  open,
  role,
  count,
  onOpenChange,
  onRemove,
}: {
  open: boolean;
  role: string;
  count: number;
  onOpenChange: (open: boolean) => void;
  onRemove: (withCandidates: boolean) => void;
}) {
  // After a choice the plan is gone, so the page moves focus itself (to the
  // next plan's heading or New plan); after Cancel focus goes back to Remove plan.
  const chosen = useRef(false);
  const choose = (withCandidates: boolean) => {
    chosen.current = true;
    onRemove(withCandidates);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-md"
        onCloseAutoFocus={(e) => {
          if (chosen.current) e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>Remove the plan for {role}?</DialogTitle>
          <DialogDescription>
            It has {countText(count, "candidate")}. Removing only the plan keeps them under
            Candidates of a removed role, until you remove them there or 90 days after their last
            change.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-wrap gap-2 sm:gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} autoFocus>
            Cancel
          </Button>
          <Button type="button" variant="outline" onClick={() => choose(false)}>
            Remove the plan only
          </Button>
          <Button type="button" variant="destructive" onClick={() => choose(true)}>
            Remove its {countText(count, "candidate")} too
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
