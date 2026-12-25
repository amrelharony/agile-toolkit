import { toast } from "@/lib/utils/toast";

/**
 * For a button whose code loads on click (an example, a send): says so when
 * the code doesn't arrive, where the press alone would do nothing. The next
 * press tries the import again.
 *
 *   void import("./example").then(({ buildExample }) => { … }, cantLoad("the example"));
 *
 *   const mix = await import("@/lib/team-mixer/mix").catch(cantLoad("the split"));
 *   if (!mix) return;
 */
export function cantLoad(what: string) {
  return (error: unknown): undefined => {
    console.error(`[load] ${what} didn't load`, error);
    toast.error(
      typeof navigator !== "undefined" && navigator.onLine === false
        ? `Couldn't load ${what}: you're offline. Try again once you're back online.`
        : `Couldn't load ${what}. Check your connection and try again.`,
      { id: `cant-load-${what}` }
    );
    return undefined;
  };
}
