"use client";
import { Droplets, Thermometer, Waves, Wind } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { Portfolio } from "@/lib/types";

const STAGES = [
  { at: 0, icon: Waves, text: "Reading flood depth layers" },
  { at: 0.35, icon: Thermometer, text: "Counting extreme-heat days" },
  { at: 0.6, icon: Wind, text: "Looking up cyclone wind return levels" },
  { at: 0.8, icon: Droplets, text: "Matching water-stress basins" },
];

export function AssessingView({ pf }: { pf: Portfolio }) {
  const pct = Math.round(pf.progress * 100);
  const stage = [...STAGES].reverse().find((s) => pf.progress >= s.at) ?? STAGES[0];
  return (
    <Card className="mx-auto mt-10 max-w-xl p-8 text-center" data-testid="assessing">
      <div className="mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-primary-soft text-primary"><stage.icon className="size-8 animate-pulse" /></div>
      <h2 className="text-xl font-semibold">Scoring {pf.sites} sites</h2>
      <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">{stage.text}…</p>
      <div className="mt-6"><Progress value={pct} label="Assessment progress" /></div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground tabular"><span>{Math.round(pf.progress * pf.sites)} / {pf.sites} sites</span><span>{pct}%</span></div>
    </Card>
  );
}
