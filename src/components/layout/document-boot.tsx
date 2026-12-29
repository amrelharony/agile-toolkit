"use client";

import { INTRO_BOOT_SCRIPT } from "@/lib/comics/intro";
import { THEME_BOOT_SCRIPT } from "@/lib/theme/boot-script";
import { OPENING_BOOT_SCRIPT } from "@/lib/theme/opening-boot";

/**
 * These scripts still render inline in the initial HTML, before paint. Keeping
 * their static content behind one client boundary means the page's React
 * Server Component payload names this module, instead of serializing the
 * scripts again in every HTML and .rsc file. No loading effect or fetch.
 */
export function DocumentBoot() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      <script dangerouslySetInnerHTML={{ __html: INTRO_BOOT_SCRIPT }} />
      <script dangerouslySetInnerHTML={{ __html: OPENING_BOOT_SCRIPT }} />
    </>
  );
}
