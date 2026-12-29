import { Meter } from "@/components/ink/meter";
import { nib } from "@/lib/ink/draft";

const SHIELD =
  "M2 2.8Q5.4 3.4 8 1.2Q10.6 3.4 14 2.8Q14.6 7.6 13.2 10.8Q11.6 14 8 15.8Q4.4 14 2.8 10.8Q1.4 7.6 2 2.8Z";
const LINE = nib(SHIELD, 1.5, 3);
/** More than this many and they are too small to count. */
const ROOM = 12;

/**
 * A shield for every threat the mitigation rate counts: whole for the mitigated,
 * in dashes for the rest. A tube when there are too many to tell apart.
 */
export function ShieldRow({ done, of }: { done: number; of: number }) {
  return (
    <div className="mt-1.5 flex h-4 items-center" aria-hidden="true" data-shields={`${done}/${of}`}>
      {of > ROOM ? (
        <Meter value={done} max={of} small className="w-full" />
      ) : (
        of > 0 && (
          <svg
            viewBox={`0 0 ${of * 18} 17`}
            preserveAspectRatio="xMinYMid meet"
            className="h-4 max-w-full"
            focusable="false"
          >
            {Array.from({ length: of }, (_, i) => (
              <g key={i} transform={`translate(${i * 18 + 1} 0)`}>
                {i < done ? (
                  <>
                    <path className="ink-paint ink-fill-success" d={SHIELD} />
                    <path className="ink-fill-ink" d={LINE} />
                  </>
                ) : (
                  <path
                    className="ink-rule ink-tone-sub"
                    d={SHIELD}
                    strokeWidth={1.3}
                    strokeDasharray="2.4 2"
                  />
                )}
              </g>
            ))}
          </svg>
        )
      )}
    </div>
  );
}
