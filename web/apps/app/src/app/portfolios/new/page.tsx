"use client";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, FileSpreadsheet, FileUp, FlaskConical, MapPinned, Upload, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { PageHeader } from "@/components/layout/page";

const ACCEPT = ".csv,.xlsx,.xlsm,.geojson,.json,.txt";

export default function NewPortfolio() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [entity, setEntity] = useState("");
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () => api.createPortfolio(file!, name, entity),
    onSuccess: (p) => { toast.success(`Loaded ${p.sites} sites`); router.push(`/portfolios/${p.id}`); },
    onError: (e: Error) => setError(e.message),
  });
  const sample = useMutation({
    mutationFn: api.createSample,
    onSuccess: (p) => router.push(`/portfolios/${p.id}`),
    onError: (e: Error) => toast.error(e.message),
  });

  function pick(f: File | undefined | null) {
    if (!f) return;
    setError(null);
    if (!/\.(csv|xlsx|xlsm|geojson|json|txt)$/i.test(f.name)) { setError("Unsupported file type. Use .csv, .xlsx or .geojson."); return; }
    if (f.size > 25_000_000) { setError("That file is larger than 25 MB."); return; }
    setFile(f);
    if (!name) setName(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  }

  return (
    <div className="mx-auto max-w-[1080px]">
      <PageHeader crumbs={[{ label: "Portfolios", href: "/portfolios" }, { label: "New" }]} title="New portfolio" description="Upload the sites you want to assess. You will check every location on a map before anything is scored." />
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardContent className="space-y-5 p-6">
            <div>
              <Label htmlFor="file-input">Sites file</Label>
              <div
                role="button" tabIndex={0} aria-label="Choose or drop a file"
                onClick={() => input.current?.click()} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), input.current?.click())}
                onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
                className={cn("grid cursor-pointer place-items-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-all", drag ? "border-primary bg-primary-soft" : "bg-muted/40 hover:border-primary/50 hover:bg-primary-soft/60", file && "border-solid border-primary/40 bg-primary-soft/50")}>
                {file ? (
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground"><FileSpreadsheet className="size-5" /></span>
                    <div className="text-left"><div className="font-medium" data-testid="file-name">{file.name}</div><div className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(0)} KB · ready</div></div>
                    <button type="button" aria-label="Remove file" className="ml-2 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground" onClick={(e) => { e.stopPropagation(); setFile(null); if (input.current) input.current.value = ""; }}><X className="size-4" /></button>
                  </div>
                ) : (
                  <>
                    <span className="mb-3 grid size-12 place-items-center rounded-2xl bg-card text-primary shadow-card"><FileUp className="size-6" /></span>
                    <div className="font-medium">Drop a file here, or <span className="text-primary underline underline-offset-2">browse</span></div>
                    <div className="mt-1 text-xs text-muted-foreground">CSV, Excel or GeoJSON · up to 5,000 sites · 25 MB</div>
                  </>
                )}
                <input id="file-input" ref={input} type="file" accept={ACCEPT} className="sr-only" data-testid="file-input" onChange={(e) => pick(e.target.files?.[0])} />
              </div>
              {error && <p role="alert" className="mt-2 text-sm text-destructive" data-testid="upload-error">{error}</p>}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><Label htmlFor="pf-name">Portfolio name</Label><Input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Group sites 2025" maxLength={160} /></div>
              <div><Label htmlFor="pf-entity">Reporting entity <span className="font-normal text-muted-foreground">(optional)</span></Label><Input id="pf-entity" value={entity} onChange={(e) => setEntity(e.target.value)} placeholder="Appears on the IFRS S2 report" maxLength={160} /></div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
              <p className="text-xs text-muted-foreground">Next: review locations on a map, then run the assessment.</p>
              <Button size="lg" disabled={!file} loading={create.isPending} onClick={() => { setError(null); create.mutate(); }} data-testid="upload-submit"><Upload />Upload and continue</Button>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>What to include</CardTitle><CardDescription>One row per site. We recognise common column names.</CardDescription></CardHeader>
            <CardContent>
              <dl className="space-y-2.5 text-[13px]">
                {[["name", "Site name"], ["latitude, longitude", "Best: exact coordinates"], ["address / city / country", "Used when there are no coordinates (city-level match)"], ["asset_type", "office, factory, warehouse, data_centre, farm, retail"], ["value", "Asset value or revenue share: weights the roll-up"], ["geometry", "Optional GeoJSON polygon for a site footprint"]].map(([k, v]) => (
                  <div key={k} className="flex gap-3"><dt className="w-[42%] shrink-0 font-mono text-xs text-primary">{k}</dt><dd className="text-muted-foreground">{v}</dd></div>
                ))}
              </dl>
              <div className="mt-4 flex gap-2">
                <Button asChild variant="outline" size="sm"><a href={api.templateUrl("csv")} download>CSV template</a></Button>
                <Button asChild variant="outline" size="sm"><a href={api.templateUrl("xlsx")} download>Excel template</a></Button>
              </div>
            </CardContent>
          </Card>
          <Card className="bg-primary-soft/50">
            <CardContent className="flex items-start gap-3 p-5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-card text-primary shadow-card"><FlaskConical className="size-5" /></span>
              <div className="flex-1"><div className="font-semibold">No file handy?</div><p className="mt-0.5 text-[13px] text-muted-foreground">Load 41 example sites across 5 continents and explore a finished assessment.</p>
                <Button className="mt-3" variant="outline" size="sm" loading={sample.isPending} onClick={() => sample.mutate()}>Use the sample portfolio</Button></div>
            </CardContent>
          </Card>
          <div className="flex items-start gap-2 rounded-xl border bg-card/60 p-4 text-xs text-muted-foreground"><MapPinned className="mt-0.5 size-4 shrink-0 text-primary" /><span>Addresses are matched to the city centre offline. For site-level accuracy, upload latitude and longitude, or drag the pin on the review step.</span></div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><CheckCircle2 className="size-4 text-risk-1" />Your file is processed on the server you run and not shared.</div>
        </div>
      </div>
    </div>
  );
}
