"use client";
import * as React from "react";
import * as T from "@radix-ui/react-tooltip";
import { cn } from "@/lib/utils";

export const TooltipProvider = T.Provider;

export function Tip({ content, children, side = "top", className }: { content: React.ReactNode; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right"; className?: string }) {
  return (
    <T.Root delayDuration={150}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className={cn("z-[60] max-w-xs rounded-lg border bg-popover px-3 py-2 text-xs leading-relaxed text-popover-foreground shadow-pop animate-in fade-in-0 zoom-in-95", className)}>
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
