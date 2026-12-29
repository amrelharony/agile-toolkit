import {
  MODE_COLLABORATING,
  MODE_FACILITATING,
  MODE_SERVICE,
  TYPE_ENABLING,
  TYPE_NONE,
  TYPE_PLATFORM,
  TYPE_STREAM,
  TYPE_SUBSYSTEM,
} from "@/lib/ink/drawings/options/team-topologies";
import type { InkDrawing, InkTone } from "@/lib/ink/types";
import type { OrgTeamType, TeamInteractionMode } from "@/lib/stores/workspace-types";

export interface TypeArt {
  drawing: InkDrawing;
  /** Its paint, on the board's lanes and on the map. None for a team without a type. */
  paint?: InkTone;
}

/** Each type's picture and paint: the same on the board, the form, the links and the map. */
const TYPE_ART: Readonly<Record<OrgTeamType, TypeArt>> = {
  "stream-aligned": { drawing: TYPE_STREAM, paint: "accent2" },
  platform: { drawing: TYPE_PLATFORM, paint: "wood" },
  enabling: { drawing: TYPE_ENABLING, paint: "accent3" },
  "complicated-subsystem": { drawing: TYPE_SUBSYSTEM, paint: "plum" },
};
const NO_TYPE: TypeArt = { drawing: TYPE_NONE };

/** The art of a type, or of a lane of the board or the map by its id. */
export const typeArt = (type: string | null | undefined): TypeArt =>
  (type && Object.hasOwn(TYPE_ART, type) && TYPE_ART[type as OrgTeamType]) || NO_TYPE;

export const MODE_ART: Readonly<Record<TeamInteractionMode, InkDrawing>> = {
  collaboration: MODE_COLLABORATING,
  "x-as-a-service": MODE_SERVICE,
  facilitating: MODE_FACILITATING,
};
