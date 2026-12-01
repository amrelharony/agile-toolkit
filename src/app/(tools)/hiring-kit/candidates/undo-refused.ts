import { toast } from "@/lib/utils/toast";

/**
 * An Undo in the Hiring Kit that couldn't put things back, because the
 * candidates changed since (the caps, an interviewer's scorecard added
 * meanwhile, the byte guard): says what stayed removed and why, as an error
 * toast, so an Undo never half-restores in silence.
 */
export function undoRefused(what: string, why: string): void {
  toast.error(`Couldn't put back ${what}`, { description: why });
}
