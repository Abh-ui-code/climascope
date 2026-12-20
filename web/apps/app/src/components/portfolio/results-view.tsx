"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Download, ListTree, Map as MapIcon, Pencil, Plus, RotateCw, ScrollText, Table2, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import type { Portfolio } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DownloadButton } from "@/components/portfolio/download-button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ErrorState, PageHeader } from "@/components/layout/page";
import { ScenarioBar } from "./scenario-bar";
import { OverviewTab } from "./overview-tab";
import { SitesTab } from "./sites-tab";
import { MapTab } from "./map-tab";
import { RollupsTab } from "./rollups-tab";
import { IfrsTab } from "./ifrs-tab";
import { SiteDialog } from "./site-dialog";

const KEYS = ["baseline", "ssp245_2030", "ssp245_2050", "ssp585_2030", "ssp585_2050"];

export function ResultsView({ pf }: { pf: Portfolio }) {
  const router = useRouter();
  const { canWrite } = useAuth();
  const path = usePathname();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const tab = sp.get("tab") ?? "overview";
  const keyRaw = sp.get("key") ?? "ssp585_2050";
  const keyId = KEYS.includes(keyRaw) ? keyRaw : "ssp585_2050";
  const [hazard, setHazard] = useState("overall");
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(pf.name); const [entity, setEntity] = useState(pf.entity ?? "");
  const [confirmDel, setConfirmDel] = useState(false);

  const setParam = useCallback((k: string, v: string) => { const p = new URLSearchParams(sp.toString()); p.set(k, v); router.replace(`${path}?${p}`, { scroll: false }); }, [sp, router, path]);
  const summary = useQuery({ queryKey: ["summary", pf.id, keyId], queryFn: () => api.summary(pf.id, keyId), placeholderData: (p) => p });
  const rerun = useMutation({ mutationFn: () => api.runAssessment(pf.id), onSuccess: () => { qc.invalidateQueries({ queryKey: ["portfolio", pf.id] }); toast.success("Re-running the assessment"); }, onError: (e: Error) => toast.error(e.message) });
  const rename = useMutation({ mutationFn: () => api.patchPortfolio(pf.id, { name, entity }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["portfolio", pf.id] }); qc.invalidateQueries({ queryKey: ["portfolios"] }); setRenaming(false); toast.success("Saved"); }, onError: (e: Error) => toast.error(e.message) });
  const del = useMutation({ mutationFn: () => api.deletePortfolio(pf.id), onSuccess: () => { qc.invalidateQueries({ queryKey: ["portfolios"] }); toast.success("Portfolio deleted"); router.push("/portfolios"); }, onError: (e: Error) => toast.error(e.message) });

  const s = summary.data;
  const goSites = (h: string) => { setHazard(h); setParam("tab", "sites"); };

  return (
    <div className="mx-auto max-w-[1360px]">
      <PageHeader crumbs={[{ label: "Portfolios", href: "/portfolios" }, { label: pf.name }]}
        title={<span className="flex flex-wrap items-center gap-3">{pf.name}<Badge variant="success" className="translate-y-px">Assessed</Badge></span>}
        description={<>{pf.entity ? <>{pf.entity} · </> : null}{pf.sites} sites · assessed {fmtDate(pf.assessed_at)} · method v{pf.method_version}{pf.is_sample ? " · sample data" : ""}</>}
        actions={<>
          {canWrite && <>
            <Button variant="outline" size="sm" onClick={() => setAdding(true)} data-testid="add-site"><Plus />Add site</Button>
            <Button variant="outline" size="sm" loading={rerun.isPending} onClick={() => rerun.mutate()}><RotateCw />Re-run</Button>
            <Button variant="outline" size="sm" onClick={() => setRenaming(true)} aria-label="Rename portfolio"><Pencil />Edit</Button>
          </>}
          <DownloadButton id={pf.id} kind="pdf" size="sm" testId="header-pdf"><Download />PDF report</DownloadButton>
        </>} />

      <div className="sticky top-14 z-20 -mx-4 mb-5 border-b bg-background/85 px-4 py-3 backdrop-blur-md lg:-mx-8 lg:px-8">
        <ScenarioBar value={keyId} onChange={(k) => setParam("key", k)} />
      </div>

      <Tabs value={tab} onValueChange={(v) => setParam("tab", v)}>
        <TabsList className="max-w-full overflow-x-auto" aria-label="Results sections">
          <TabsTrigger value="overview" data-testid="tab-overview"><BarChart3 />Overview</TabsTrigger>
          <TabsTrigger value="map" data-testid="tab-map"><MapIcon />Map</TabsTrigger>
          <TabsTrigger value="sites" data-testid="tab-sites"><Table2 />Sites</TabsTrigger>
          <TabsTrigger value="rollups" data-testid="tab-rollups"><ListTree />Roll-ups</TabsTrigger>
          <TabsTrigger value="ifrs" data-testid="tab-ifrs"><ScrollText />IFRS S2</TabsTrigger>
        </TabsList>
        {summary.error && !s ? <div className="mt-5"><ErrorState error={summary.error} retry={() => summary.refetch()} /></div> : !s ? (
          <div className="mt-5 grid gap-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-xl" />)}</div>
        ) : (
          <>
            <TabsContent value="overview"><OverviewTab s={s} pid={pf.id} keyId={keyId} goSites={goSites} /></TabsContent>
            <TabsContent value="map"><MapTab pf={pf} keyId={keyId} hazard={hazard} setHazard={setHazard} /></TabsContent>
            <TabsContent value="sites"><SitesTab pid={pf.id} keyId={keyId} hazard={hazard} setHazard={setHazard} /></TabsContent>
            <TabsContent value="rollups"><RollupsTab s={s} /></TabsContent>
            <TabsContent value="ifrs"><IfrsTab pf={pf} s585={s} /></TabsContent>
          </>
        )}
      </Tabs>

      <SiteDialog pid={pf.id} open={adding} onOpenChange={setAdding} />
      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent>
          <div><DialogTitle>Portfolio details</DialogTitle><DialogDescription>The name and reporting entity appear on the PDF and Excel reports.</DialogDescription></div>
          <div className="space-y-3"><div><label className="mb-1.5 block text-[13px] font-medium" htmlFor="rn">Name</label><Input id="rn" value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div><label className="mb-1.5 block text-[13px] font-medium" htmlFor="re">Reporting entity</label><Input id="re" value={entity} onChange={(e) => setEntity(e.target.value)} /></div></div>
          <div className="flex items-center justify-between border-t pt-4"><Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => { setRenaming(false); setConfirmDel(true); }}><Trash2 />Delete portfolio</Button>
            <div className="flex gap-2"><Button variant="ghost" onClick={() => setRenaming(false)}>Cancel</Button><Button loading={rename.isPending} onClick={() => rename.mutate()}>Save</Button></div></div>
        </DialogContent>
      </Dialog>
      <Dialog open={confirmDel} onOpenChange={setConfirmDel}>
        <DialogContent><div><DialogTitle>Delete “{pf.name}”?</DialogTitle><DialogDescription>All {pf.sites} sites and their scores are removed. This cannot be undone.</DialogDescription></div>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setConfirmDel(false)}>Keep it</Button><Button variant="destructive" loading={del.isPending} onClick={() => del.mutate()} data-testid="confirm-delete">Delete</Button></div></DialogContent>
      </Dialog>
    </div>
  );
}
