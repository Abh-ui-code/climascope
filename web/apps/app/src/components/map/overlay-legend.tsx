const RAMPS: Record<string, string[]> = {
  flood: ["#93c5fd", "#3b82f6", "#2563eb", "#1e3a8a", "#172554"],
  heat: ["#fef08a", "#fbbf24", "#f97316", "#dc2626", "#7f1d1d"],
  cyclone: ["#c4b5fd", "#8b5cf6", "#6d28d9", "#4c1d95", "#2e1065"],
};

export function MapOverlayLegend({ hazard, legend }: { hazard: string; legend: { unit: string; title: string; stops: number[] } }) {
  const c = RAMPS[hazard] ?? RAMPS.flood;
  return (
    <div className="rounded-xl border bg-popover/95 p-3 shadow-card backdrop-blur" style={{ width: 220 }}>
      <div className="mb-1.5 text-xs font-semibold">{legend.title}</div>
      <div className="flex h-2.5 overflow-hidden rounded-full">{c.map((x) => <div key={x} className="flex-1" style={{ background: x }} />)}</div>
      <div className="mt-1 flex justify-between text-[10px] tabular text-muted-foreground">{legend.stops.map((s) => <span key={s}>{s}</span>)}</div>
      <div className="mt-0.5 text-right text-[10px] text-muted-foreground">{legend.unit}</div>
    </div>
  );
}
