"use client";

import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      // Horizontal-scroll fallback when more tabs exist than fit. The 4 / 5+
      // tab pages (settings, ai-feature-spec, model-comparison) previously
      // clipped the rightmost tabs at 320 px; now the list scrolls and the
      // active tab can be swiped into view. Scrollbar hidden — touch users
      // get the swipe-list behaviour without a chrome eyesore.
      // On touch screens the list grows to fit triggers at the 44 px floor
      // (`pointer-coarse:h-auto`); a call site's own height still merges.
      "inline-flex h-9 items-center justify-start rounded-lg bg-muted p-1 text-muted-foreground max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pointer-coarse:h-auto",
      className
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      // `shrink-0` so triggers keep their natural width inside the scrolling
      // list — otherwise they squeeze to ellipses before scroll engages.
      // `pointer-coarse:min-h-11`: a 44 px touch target on phones and
      // tablets (the trigger is about 28 px tall otherwise).
      "inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow pointer-coarse:min-h-11",
      className
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      // `empty:hidden`: a panel kept mounted (forceMount) with nothing in it yet
      // is still a tab stop, so the focus would vanish into it.
      "mt-2 ring-offset-background empty:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
