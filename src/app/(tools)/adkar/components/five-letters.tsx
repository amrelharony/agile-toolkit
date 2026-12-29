/**
 * ADKAR spelt out: a letter and the picture of its element, the same one that
 * stands on the stages further down. Decorative: the sentence it stands under
 * says what every letter is.
 */

import { InkArt } from "@/components/ink/ink-art";
import { ADKAR_ELEMENTS, ELEMENT_LABEL } from "@/lib/adkar/model";
import { ELEMENT_ART } from "@/lib/ink/drawings/options/adkar";

export function FiveLetters() {
  return (
    <div className="ink-slot @container" aria-hidden="true">
      <div className="mt-2 flex flex-wrap gap-x-1.5 gap-y-1 @md:gap-x-5">
        {ADKAR_ELEMENTS.map((el) => (
          <span key={el} className="flex items-center gap-0.5 @md:gap-1">
            <span className="font-display text-base font-bold leading-none text-text @md:text-xl">
              {ELEMENT_LABEL[el][0]}
            </span>
            <InkArt drawing={ELEMENT_ART[el]} still rich className="h-9 w-9 @md:h-11 @md:w-11" />
          </span>
        ))}
      </div>
    </div>
  );
}
