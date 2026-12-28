/**
 * The places an opening can be set in, each a drawing in the site's ink of its own file.
 * The team room is on the page already (HOME_HERO, handed down by the server); the others
 * are fetched when an opening is set in one.
 */

import type { InkScene } from "@/lib/ink/types";
import type { PlaceId } from "./openings";

const LOADERS: Readonly<Record<Exclude<PlaceId, "room">, () => Promise<InkScene>>> = {
  ahwa: () => import("@/lib/ink/drawings/scenes/places/ahwa").then((m) => m.AHWA),
  roof: () => import("@/lib/ink/drawings/scenes/places/roof").then((m) => m.ROOF),
  theatre: () => import("@/lib/ink/drawings/scenes/places/theatre").then((m) => m.THEATRE),
  workshop: () => import("@/lib/ink/drawings/scenes/places/workshop").then((m) => m.WORKSHOP),
};

/** The drawing of a place; null when it can't be fetched, and the room stays. */
export async function loadPlace(place: PlaceId, room: InkScene): Promise<InkScene> {
  if (place === "room") return room;
  try {
    return await LOADERS[place]();
  } catch {
    return room;
  }
}
