"use client";
import { useQuery } from "@tanstack/react-query";
import { Loader2, MapPin, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

export type Place = { label: string; lat: number; lon: number };

export function PlaceSearch({ onSelect, placeholder = "Search a city…", className, id }: { onSelect: (p: Place) => void; placeholder?: string; className?: string; id?: string }) {
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 220); return () => clearTimeout(t); }, [q]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const res = useQuery({ queryKey: ["places", dq], queryFn: () => api.places(dq), enabled: dq.length >= 2, staleTime: 60_000 });
  const items = res.data ?? [];
  const choose = (p: Place) => { onSelect(p); setQ(p.label); setOpen(false); };

  return (
    <div ref={box} className={cn("relative", className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <input id={id} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }} onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter" && items[active]) { e.preventDefault(); choose(items[active]); }
          else if (e.key === "Escape") setOpen(false);
        }}
        role="combobox" aria-expanded={open} aria-autocomplete="list" aria-controls="place-list" placeholder={placeholder} autoComplete="off" data-testid="place-search"
        className="h-10 w-full rounded-lg border bg-card pl-9 pr-9 text-sm shadow-sm transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30" />
      {res.isFetching && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
      {open && dq.length >= 2 && (
        <ul id="place-list" role="listbox" className="absolute z-[70] mt-1.5 max-h-64 w-full overflow-auto rounded-xl border bg-popover p-1 shadow-pop">
          {items.length === 0 && !res.isFetching && <li className="px-3 py-2.5 text-sm text-muted-foreground">No city found. Click the map or type coordinates.</li>}
          {items.map((p, i) => (
            <li key={`${p.label}-${p.lat}`} role="option" aria-selected={i === active}>
              <button type="button" onMouseEnter={() => setActive(i)} onClick={() => choose(p)} className={cn("flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm", i === active ? "bg-accent" : "hover:bg-accent/60")}>
                <MapPin className="size-4 shrink-0 text-primary" /><span className="truncate">{p.label}</span>
                <span className="ml-auto shrink-0 text-[11px] tabular text-muted-foreground">{p.lat.toFixed(2)}, {p.lon.toFixed(2)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
