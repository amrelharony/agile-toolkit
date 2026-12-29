import {
  CONFIDENCE_PLANKS,
  CONFIDENCE_ROPE,
  CONFIDENCE_STONE,
  IMPACT_BREAKER,
  IMPACT_DROP,
  IMPACT_RIPPLE,
  IMPACT_SPLASH,
  IMPACT_WAVE,
} from "@/lib/ink/drawings/options/rice-scoring";
import type { MethodInputArt } from "./method-inputs";

/** RICE's scales in pictures, by input: the RICE tool's form and the hub's score editor draw them. */
export const RICE_ART: Readonly<Record<"impact" | "confidence", MethodInputArt>> = {
  impact: {
    options: {
      "3": IMPACT_BREAKER,
      "2": IMPACT_WAVE,
      "1": IMPACT_SPLASH,
      "0.5": IMPACT_RIPPLE,
      "0.25": IMPACT_DROP,
    },
    optionsClassName: "grid grid-cols-3 gap-2 [&>*]:min-w-0 @md:grid-cols-5",
  },
  confidence: {
    options: { "100": CONFIDENCE_STONE, "80": CONFIDENCE_PLANKS, "50": CONFIDENCE_ROPE },
    optionsClassName: "grid grid-cols-3 gap-2 [&>*]:min-w-0",
  },
};
