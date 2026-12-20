"use client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useMeta } from "@/hooks/use-api";
import type { SiteRow } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { LocationPicker, type LatLon } from "@/components/map/location-picker";

/** Add a site, or edit one's name / asset type / value / location. */
export function SiteDialog({ pid, site, open, onOpenChange, onSaved }: { pid: string; site?: SiteRow | null; open: boolean; onOpenChange: (o: boolean) => void; onSaved?: (s: SiteRow) => void }) {
  const qc = useQueryClient();
  const meta = useMeta();
  const [name, setName] = useState("");
  const [asset, setAsset] = useState("office");
  const [value, setValue] = useState("");
  const [loc, setLoc] = useState<LatLon>({ lat: null, lon: null });
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    setName(site?.name ?? ""); setAsset(site?.asset_type ?? "office");
    setValue(site?.value ? String(site.value) : ""); setLoc({ lat: site?.lat ?? null, lon: site?.lon ?? null });
  }, [open, site]);

  const save = useMutation({
    mutationFn: async () => {
      const v = value.trim() === "" ? undefined : Number(value.replace(/[, ]/g, ""));
      if (v !== undefined && !(v >= 0)) throw new Error("Value must be a positive number");
      if (!name.trim()) throw new Error("Give the site a name");
      if (loc.lat == null || loc.lon == null) throw new Error("Pick a location on the map, or type coordinates");
      const moved = !site || site.lat !== loc.lat || site.lon !== loc.lon;
      const body: Record<string, unknown> = { name, asset_type: asset, value: v, ...(moved ? { lat: loc.lat, lon: loc.lon } : {}) };
      return site ? api.patchSite(pid, site.id, body) : api.addSite(pid, body);
    },
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ["portfolio", pid] }); qc.invalidateQueries({ queryKey: ["sites", pid] });
      qc.invalidateQueries({ queryKey: ["summary", pid] }); qc.invalidateQueries({ queryKey: ["geojson", pid] }); qc.invalidateQueries({ queryKey: ["site", pid] });
      qc.invalidateQueries({ queryKey: ["portfolios"] });
      toast.success(site ? "Site updated and re-scored" : "Site added and scored");
      onSaved?.(s); onOpenChange(false);
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide>
        <div><DialogTitle>{site ? "Edit site" : "Add a site"}</DialogTitle><DialogDescription>{site ? "Change anything and the site is re-scored immediately." : "Place the site on the map, then it is scored straight away."}</DialogDescription></div>
        <div className="grid gap-6 md:grid-cols-[1fr_1.15fr]">
          <div className="space-y-4">
            <div><Label htmlFor="sd-name">Site name</Label><Input id="sd-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chennai warehouse" maxLength={200} data-testid="site-name" /></div>
            <div><Label htmlFor="sd-asset">Asset type</Label>
              <Select id="sd-asset" value={asset} onChange={(e) => setAsset(e.target.value)}>
                {Object.entries(meta.data?.asset_types ?? { office: "Office" }).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select></div>
            <div><Label htmlFor="sd-value">Value <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="sd-value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Asset value or revenue share" /></div>
            {err && <p role="alert" className="text-sm text-destructive" data-testid="site-error">{err}</p>}
          </div>
          <LocationPicker value={loc} onChange={setLoc} />
        </div>
        <div className="flex justify-end gap-2 border-t pt-4"><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button loading={save.isPending} onClick={() => { setErr(null); save.mutate(); }} data-testid="site-save">{site ? "Save and re-score" : "Add and score"}</Button></div>
      </DialogContent>
    </Dialog>
  );
}
