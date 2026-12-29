"use client";

import { LevelWeb, WebKeys, type LevelAxis } from "../maturity/level-web";

/** What the page adds to the name of a dimension without a score. */
const NOT_ASSESSED = "(not assessed)";

interface PlatformMaturityRadarProps {
  /** value is null for a dimension not assessed yet (drawn at the centre). */
  data: { subject: string; value: number | null; fullMark: number }[];
  /** The level the roadmap leads to. */
  aim?: number;
}

/** The eight dimensions on one web, "(not assessed)" on a line of its own under a name. */
export function PlatformMaturityRadar({ data, aim }: PlatformMaturityRadarProps) {
  const axes = data.map(({ subject, value }): LevelAxis => {
    const unscored = subject.endsWith(NOT_ASSESSED);
    const name = unscored ? subject.slice(0, -NOT_ASSESSED.length).trim() : subject;
    return {
      name,
      level: value,
      note: unscored ? NOT_ASSESSED : undefined,
      tip: `${name}: ${value ?? NOT_ASSESSED}`,
    };
  });
  return (
    <>
      <LevelWeb axes={axes} aim={aim} note={NOT_ASSESSED} />
      <WebKeys aim={aim === undefined ? undefined : `Level ${aim}`} />
    </>
  );
}
