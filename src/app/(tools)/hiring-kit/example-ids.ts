import { exampleId } from "@/lib/utils/example-id";

/**
 * The example plan's id: Clear example removes exactly this row. A module
 * of its own so the page can name the example plan without loading the
 * example (./example and ./candidates/example load on Load example's
 * click); ./example re-exports it.
 */
export const EXAMPLE_PLAN_ID = exampleId("hiring-plan");
