/** Risk-scale helpers. Colour is never the only signal: every level also has a name. */
export const LEVEL_NAMES: Record<number, string> = { 1: "Low", 2: "Moderate", 3: "Elevated", 4: "High", 5: "Very high" };
export const LEVEL_VAR = (l: number) => `hsl(var(--risk-${Math.min(5, Math.max(1, l))}))`;
export const LEVEL_HEX: Record<number, string> = { 1: "#3b9d8f", 2: "#a3c653", 3: "#f2c14e", 4: "#e8833a", 5: "#c4343e" };

/** Displayed integer level: round half up, 1..5. */
export function toLevel(score: number | null | undefined): number | null {
  if (score == null || Number.isNaN(score)) return null;
  return Math.min(5, Math.max(1, Math.floor(score + 0.5)));
}

/** Text colour that stays readable on a risk-coloured chip. */
export function onLevel(l: number): string {
  return l === 3 || l === 2 ? "#1c2a1c" : "#ffffff";
}

export const HAZARD_ORDER = ["flood", "heat", "cyclone", "drought"] as const;
export type HazardId = (typeof HAZARD_ORDER)[number];

export const HAZARD_LABEL: Record<string, string> = {
  overall: "Overall", flood: "Flood", heat: "Extreme heat", cyclone: "Tropical cyclone", drought: "Drought & water stress",
};
export const HAZARD_SHORT: Record<string, string> = {
  overall: "Overall", flood: "Flood", heat: "Heat", cyclone: "Cyclone", drought: "Drought",
};
