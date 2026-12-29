import type { InkDrawing } from "@/lib/ink/types";
import {
  HOUSE_DOOR,
  HOUSE_FLOWERS,
  HOUSE_PLAN,
  HOUSE_STANDS,
} from "@/lib/ink/drawings/options/moscow";
import type { MoscowBucket } from "@/lib/prioritization/methods/moscow";

/** What each MoSCoW bucket is to a house, wherever a bucket is shown (the tool and the hub). */
export const BUCKET_ART: Readonly<Record<MoscowBucket, InkDrawing>> = {
  must: HOUSE_STANDS,
  should: HOUSE_DOOR,
  could: HOUSE_FLOWERS,
  wont: HOUSE_PLAN,
};
