"use client";

import { Contrast, Monitor, Moon, Sun } from "lucide-react";
import { ChosenTick } from "@/components/ink/choice-picture";
import { InkArt } from "@/components/ink/ink-art";
import { ToggleGroup } from "@/components/ui/toggle-group";
import { SMALL_PAGE } from "@/lib/ink/drawings/small-page";
import {
  setThemePreference,
  useAppliedTheme,
  useThemePreference,
  type ThemePreference,
} from "@/lib/theme/theme";
import { cn } from "@/lib/utils";

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "hc", label: "High contrast", icon: Contrast },
  { value: "system", label: "System", icon: Monitor },
];

/** The small page in one theme's own colours, whatever the site wears now. */
function PageIn({ theme, className }: { theme: "light" | "dark" | "hc"; className?: string }) {
  return (
    <span
      data-theme={theme}
      // The class too: it is what drops the paint, as that theme does.
      className={cn("block h-full w-full bg-bg p-1.5", theme === "hc" && "hc", className)}
    >
      <InkArt drawing={SMALL_PAGE} still rich className="h-full w-full" />
    </span>
  );
}

/** What a choice looks like; System is half of each, since the device decides. */
function ThemeSample({ theme, chosen }: { theme: ThemePreference; chosen: boolean }) {
  return (
    <span className="relative block" aria-hidden="true">
      <span className="relative block h-[4.75rem] w-28 overflow-hidden rounded-md border border-border">
        {theme === "system" ? (
          <>
            <PageIn theme="light" />
            <PageIn
              theme="dark"
              className="absolute inset-0 [clip-path:polygon(62%_0,100%_0,100%_100%,38%_100%)]"
            />
          </>
        ) : (
          <PageIn theme={theme} />
        )}
      </span>
      {chosen && <ChosenTick className="absolute -right-2 -top-2" />}
    </span>
  );
}

/** Theme choice for Settings → Appearance. */
export function ThemePicker() {
  const preference = useThemePreference();
  const applied = useAppliedTheme();
  return (
    <section className="panel p-5" aria-labelledby="theme-heading">
      <h2 id="theme-heading" className="font-medium text-text">
        Theme
      </h2>
      <p className="mt-1 max-w-xl text-sm text-sub">
        Light and Dark carry across Amr’s sites. System follows your device and clears the shared
        preference. High contrast uses black, white and yellow with strong focus rings and stays on
        this toolkit.
      </p>
      <ToggleGroup
        className="mt-4 gap-2"
        label="Theme"
        value={preference}
        onValueChange={setThemePreference}
        options={OPTIONS.map(({ value, label, icon: Icon }) => ({
          value,
          label: (
            <span className="flex flex-col items-center gap-2 py-3">
              <ThemeSample theme={value} chosen={value === preference} />
              <span className="inline-flex items-center gap-2">
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </span>
            </span>
          ),
          ariaLabel: label,
        }))}
      />
      {preference === "system" && (
        <p className="mt-3 text-xs text-sub" aria-live="polite">
          Currently {applied === "light" ? "Light" : "Dark"}, from your device.
        </p>
      )}
    </section>
  );
}
