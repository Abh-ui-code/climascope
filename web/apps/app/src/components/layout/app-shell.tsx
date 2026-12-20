"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { BookOpenText, ChevronRight, Crosshair, FolderKanban, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen, Plus, Users, X } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Logo, LogoMark } from "@/components/brand/logo";
import { Tip } from "@/components/ui/tooltip";
import { ProfileMenu } from "./profile-menu";
import { ThemeToggle } from "./theme-toggle";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/portfolios", label: "Portfolios", icon: FolderKanban },
  { href: "/assess", label: "Quick assess", icon: Crosshair },
  { href: "/methodology", label: "Methodology", icon: BookOpenText },
  { href: "/team", label: "Team", icon: Users },
];

function Nav({ onNavigate, collapsed = false, onToggle }: { onNavigate?: () => void; collapsed?: boolean; onToggle?: () => void }) {
  const path = usePathname();
  const { data: meta } = useQuery({ queryKey: ["meta"], queryFn: api.meta, staleTime: 3600_000 });
  const layers = meta ? Object.entries(meta.layers) : [];
  const { canWrite } = useAuth();
  return (
    <div className="flex h-full flex-col">
      <div className={cn("pb-5 pt-6", collapsed ? "flex justify-center px-0" : "px-5")}>{collapsed ? <LogoMark /> : <Logo dark />}</div>
      <div className={collapsed ? "px-3" : "px-3"}>
        {canWrite && (collapsed
          ? <Tip side="right" content="New portfolio"><Button asChild size="icon" className="w-full bg-white/10 text-white shadow-none hover:bg-white/15"><Link href="/portfolios/new" aria-label="New portfolio"><Plus /></Link></Button></Tip>
          : <Button asChild className="w-full justify-start bg-white/10 text-white shadow-none hover:bg-white/15" onClick={onNavigate}><Link href="/portfolios/new"><Plus /> New portfolio</Link></Button>)}
      </div>
      <nav className="mt-5 flex flex-col gap-0.5 px-3" aria-label="Main">
        {NAV.map((n) => {
          const active = n.exact ? path === n.href : path === n.href || path.startsWith(`${n.href}/`);
          const link = (
            <Link key={n.href} href={n.href} onClick={onNavigate} aria-current={active ? "page" : undefined} aria-label={collapsed ? n.label : undefined}
              className={cn("group relative flex items-center rounded-lg py-2.5 text-sm font-medium transition-colors", collapsed ? "justify-center px-0" : "gap-3 px-3", active ? "bg-white/12 text-white" : "text-sidebar-foreground/75 hover:bg-white/6 hover:text-white")}>
              {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-[hsl(184_70%_55%)]" />}
              <n.icon className={cn("size-[18px] shrink-0", active ? "text-[hsl(184_70%_62%)]" : "opacity-70 group-hover:opacity-100")} />{!collapsed && n.label}
            </Link>
          );
          return collapsed ? <Tip key={n.href} side="right" content={n.label}>{link}</Tip> : link;
        })}
      </nav>
      <div className="mt-auto">
        {!collapsed && (
          <div className="space-y-3 p-4 pb-3">
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/45">Hazard data</div>
              <ul className="space-y-1.5">
                {(layers.length ? layers : [["flood"], ["heat"], ["cyclone"], ["drought"]] as [string, { complete: boolean }?][]).map(([k, v]) => (
                  <li key={k} className="flex items-center justify-between text-xs text-white/80">
                    <span className="capitalize">{k}</span>
                    <span className={cn("inline-flex items-center gap-1.5", v?.complete ? "text-emerald-300" : v ? "text-amber-300" : "text-white/30")}>
                      <span className={cn("size-1.5 rounded-full", v?.complete ? "bg-emerald-400" : v ? "bg-amber-400" : "bg-white/30")} />{v ? (v.complete ? "ready" : "partial") : "…"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="px-1 text-[11px] text-white/40">Method v{meta?.method_version ?? "…"} · IFRS S2 aligned</div>
          </div>
        )}
        {onToggle && (
          <div className="border-t border-white/10 p-2.5">
            <Tip side="right" content={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
              <button onClick={onToggle} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} data-testid="sidebar-toggle"
                className={cn("flex w-full items-center rounded-lg py-2.5 text-sidebar-foreground/70 transition-colors hover:bg-white/8 hover:text-white", collapsed ? "justify-center" : "gap-3 px-3 text-sm font-medium")}>
                {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <><PanelLeftClose className="size-[18px]" />Collapse</>}
              </button>
            </Tip>
          </div>
        )}
      </div>
    </div>
  );
}

const TITLES: [RegExp, string][] = [
  [/^\/$/, "Dashboard"], [/^\/portfolios$/, "Portfolios"], [/^\/portfolios\/new$/, "New portfolio"],
  [/^\/portfolios\/[^/]+\/sites\/[^/]+$/, "Site"], [/^\/portfolios\/[^/]+$/, "Portfolio"],
  [/^\/assess$/, "Quick assess"], [/^\/methodology$/, "Methodology"], [/^\/team$/, "Team"],
];

const COLLAPSE_KEY = "climascope.sidebar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const path = usePathname();
  const { tenant } = useAuth();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1"), []);
  const toggle = () => setCollapsed((c) => { window.localStorage.setItem(COLLAPSE_KEY, c ? "0" : "1"); return !c; });
  const page = TITLES.find(([re]) => re.test(path))?.[1] ?? "";
  return (
    <div className={cn("min-h-screen transition-[grid-template-columns] duration-200 lg:grid", collapsed ? "lg:grid-cols-[72px_1fr]" : "lg:grid-cols-[256px_1fr]")} data-sidebar={collapsed ? "collapsed" : "expanded"}>
      <aside className="sticky top-0 hidden h-screen overflow-hidden bg-sidebar text-sidebar-foreground lg:block" aria-label="Sidebar"><Nav collapsed={collapsed} onToggle={toggle} /></aside>
      {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={cn("fixed inset-y-0 left-0 z-50 w-72 bg-sidebar text-sidebar-foreground transition-transform lg:hidden", open ? "translate-x-0" : "-translate-x-full")}>
        <button className="absolute right-3 top-4 rounded-md p-1.5 text-white/70 hover:bg-white/10" onClick={() => setOpen(false)} aria-label="Close menu"><X className="size-5" /></button>
        <Nav onNavigate={() => setOpen(false)} />
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/80 px-4 backdrop-blur-md lg:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu /></Button>
          <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
            <span className="truncate font-medium" data-testid="tenant-name">{tenant?.name}</span>
            {page && <><ChevronRight className="size-3.5 shrink-0 text-muted-foreground" /><span className="truncate text-muted-foreground" data-testid="crumb-page">{page}</span></>}
          </nav>
          <div id="topbar-slot" className="hidden" />
          <ThemeToggle />
          <ProfileMenu />
        </header>
        <main className="min-w-0 flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
        <footer className="border-t px-4 py-4 text-[11px] text-muted-foreground lg:px-8">
          Hazard data: WRI Aqueduct (CC BY 4.0) · NASA NEX-GDDP-CMIP6 (CC0) · STORM (4TU, CC0) · IBTrACS (NOAA) · GeoNames (CC BY 4.0) · Basemap © OpenStreetMap contributors
        </footer>
      </div>
    </div>
  );
}
