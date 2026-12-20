"use client";
import { cn } from "@/lib/utils";
import { useMeta } from "@/hooks/use-api";

const COLORS: Record<string, string> = { ssp245: "#0e7c86", ssp585: "#c4343e" };

/** Segmented control: baseline + 2 scenarios x 2 years. */
export function ScenarioBar({ value, onChange, className }: { value: string; onChange: (k: string) => void; className?: string }) {
  const meta = useMeta();
  const keys = meta.data?.keys ?? [
    { key: "baseline", label: "Baseline", scenario: null, year: 2020 }, { key: "ssp245_2030", label: "", scenario: "ssp245", year: 2030 }, { key: "ssp245_2050", label: "", scenario: "ssp245", year: 2050 },
    { key: "ssp585_2030", label: "", scenario: "ssp585", year: 2030 }, { key: "ssp585_2050", label: "", scenario: "ssp585", year: 2050 },
  ];
  const groups = [
    { id: "base", title: "Today", items: keys.filter((k) => !k.scenario) },
    { id: "ssp245", title: "SSP2-4.5 · moderate emissions", items: keys.filter((k) => k.scenario === "ssp245") },
    { id: "ssp585", title: "SSP5-8.5 · high emissions", items: keys.filter((k) => k.scenario === "ssp585") },
  ];
  return (
    <div className={cn("flex flex-wrap items-end gap-x-5 gap-y-2", className)} role="radiogroup" aria-label="Scenario and time horizon" data-testid="scenario-bar">
      {groups.map((g) => (
        <div key={g.id}>
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            {g.id !== "base" && <span className="size-2 rounded-full" style={{ background: COLORS[g.id] }} />}{g.title}
          </div>
          <div className="inline-flex gap-0.5 rounded-xl border bg-card p-0.5 shadow-sm">
            {g.items.map((k) => (
              <button key={k.key} role="radio" aria-checked={value === k.key} onClick={() => onChange(k.key)} data-key={k.key}
                className={cn("rounded-[10px] px-3.5 py-1.5 text-sm font-medium transition-all", value === k.key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>
                {k.scenario ? k.year : "Baseline"}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
