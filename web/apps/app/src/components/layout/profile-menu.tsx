"use client";
import * as D from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { ChevronDown, LogOut, Users } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { appUrl, usesSubdomains } from "@/lib/tenant";
import { cn } from "@/lib/utils";

const item = "flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none transition-colors data-[highlighted]:bg-accent";

/** Avatar + name in the top-right corner, opening the account menu. */
export function ProfileMenu() {
  const { user, tenant, signOut } = useAuth();
  if (!user) return null;
  const initial = user.name.slice(0, 1).toUpperCase();
  return (
    <D.Root>
      <D.Trigger data-testid="user-chip" aria-label={`Account menu for ${user.name}`}
        className="group flex items-center gap-2.5 rounded-full py-1 pl-1 pr-2.5 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent">
        <span className="grid size-8 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary">{initial}</span>
        <span className="hidden max-w-[160px] truncate text-sm font-medium sm:block" data-testid="profile-name">{user.name}</span>
        <ChevronDown className="size-3.5 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
      </D.Trigger>
      <D.Portal>
        <D.Content align="end" sideOffset={8} className={cn("z-[70] w-72 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-pop animate-in fade-in-0 zoom-in-95")}>
          <div className="flex items-center gap-3 px-2.5 py-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-base font-semibold text-primary-foreground">{initial}</span>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-semibold">{user.name}</div>
              <div className="truncate text-xs text-muted-foreground">{user.email}</div>
              <div className="mt-1.5 inline-flex items-center rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary" data-testid="profile-role">{user.role}</div>
            </div>
          </div>
          <div className="mx-1 rounded-lg bg-muted/60 px-2.5 py-2 text-xs">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Workspace</div>
            <div className="mt-0.5 truncate font-medium" data-testid="menu-tenant-name">{tenant?.name}</div>
            <div className="truncate text-muted-foreground" data-testid="workspace-host">{typeof window !== "undefined" ? window.location.host : tenant?.slug}</div>
          </div>
          <D.Separator className="my-1.5 h-px bg-border" />
          <D.Item asChild><Link href="/team" className={item}><Users className="size-4 text-muted-foreground" />Team</Link></D.Item>
          <D.Item data-testid="sign-out" className={cn(item, "text-destructive data-[highlighted]:bg-destructive/10")}
            onSelect={() => { signOut(); if (usesSubdomains()) window.location.href = appUrl("/login"); }}>
            <LogOut className="size-4" />Sign out
          </D.Item>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
