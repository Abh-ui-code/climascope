"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowRight, Crosshair, Droplets, FileSpreadsheet, FileText, FlaskConical, Thermometer, UploadCloud, Waves, Wind, Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useMeta } from "@/hooks/use-api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader, ErrorState, EmptyState } from "@/components/layout/page";
import { PortfolioCard } from "@/components/portfolio/portfolio-card";
import { FolderKanban } from "lucide-react";

const ICONS: Record<string, React.ElementType> = { waves: Waves, thermometer: Thermometer, wind: Wind, droplets: Droplets };
const STEPS = [
  { icon: UploadCloud, title: "Upload your sites", text: "CSV, Excel or GeoJSON with coordinates or addresses, an asset type and optionally a value." },
  { icon: Crosshair, title: "Confirm locations", text: "Check every pin on the map. Fix anything we could not place with one click." },
  { icon: Waves, title: "Score four hazards", text: "Flood, extreme heat, tropical cyclone and drought: baseline, 2030 and 2050 under two scenarios." },
  { icon: FileText, title: "Disclose", text: "Download an IFRS S2-structured PDF and a full Excel workbook, with the method note." },
];

export default function Dashboard() {
  const { canWrite } = useAuth();
  const router = useRouter();
  const meta = useMeta();
  const list = useQuery({ queryKey: ["portfolios"], queryFn: api.portfolios, refetchInterval: (q) => (q.state.data?.some((p) => p.status === "assessing") ? 1500 : false) });
  const sample = useMutation({
    mutationFn: api.createSample,
    onSuccess: (p) => router.push(`/portfolios/${p.id}`),
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mx-auto max-w-[1280px]">
      <section className="relative mb-8 overflow-hidden rounded-2xl bg-[linear-gradient(135deg,hsl(190_62%_14%),hsl(186_70%_22%)_55%,hsl(176_55%_30%))] p-7 text-white shadow-pop sm:p-10">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-[420px] rounded-full bg-[radial-gradient(circle,rgba(255,211,107,.28),transparent_65%)]" />
        <svg aria-hidden className="pointer-events-none absolute bottom-0 right-0 h-full w-[55%] opacity-[.18]" viewBox="0 0 400 240" fill="none" preserveAspectRatio="xMaxYMax slice">
          {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M-20 ${190 - i * 22} C 80 ${150 - i * 22}, 160 ${230 - i * 22}, 260 ${180 - i * 22} S 380 ${140 - i * 22}, 440 ${170 - i * 22}`} stroke="#fff" strokeWidth="1.5" />)}
        </svg>
        <div className="relative max-w-2xl">
          <div className="eyebrow !text-white/60">Physical climate risk · IFRS S2</div>
          <h1 className="mt-3 text-[32px] font-semibold leading-[1.1] tracking-tight sm:text-[42px]">Know what the climate will do to every site you own.</h1>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-white/75">Upload a list of locations and get a 1–5 risk score for flood, extreme heat, tropical cyclone and drought, under two scenarios at 2030 and 2050, plus a report that drops into your IFRS S2 disclosure.</p>
          <div className="mt-7 flex flex-wrap gap-3">
            {canWrite && <Button asChild size="lg" className="bg-white text-[hsl(190_62%_14%)] hover:bg-white/90"><Link href="/portfolios/new"><UploadCloud />Upload sites</Link></Button>}
            {canWrite && <Button size="lg" variant="ghost" className="border border-white/25 text-white hover:bg-white/10 hover:text-white" loading={sample.isPending} onClick={() => sample.mutate()} data-testid="try-sample"><FlaskConical />Try the sample portfolio</Button>}
            <Button asChild size="lg" variant="ghost" className="text-white hover:bg-white/10 hover:text-white"><Link href="/assess"><Crosshair />Assess one place<ArrowRight /></Link></Button>
          </div>
        </div>
      </section>

      <section className="mb-10">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Your portfolios</h2>
          {canWrite && <Button asChild variant="outline" size="sm"><Link href="/portfolios/new"><Plus />New portfolio</Link></Button>}
        </div>
        {list.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-[200px] rounded-xl" />)}</div>
        ) : list.error ? <ErrorState error={list.error} retry={() => list.refetch()} /> : list.data!.length === 0 ? (
          <EmptyState icon={FolderKanban} title="No portfolios yet" description={canWrite ? "Upload your own sites, or load the sample portfolio to see what the results look like." : "Nothing has been shared in this workspace yet."} action={!canWrite ? undefined : <div className="flex gap-2"><Button asChild><Link href="/portfolios/new"><UploadCloud />Upload sites</Link></Button><Button variant="outline" onClick={() => sample.mutate()} loading={sample.isPending}><FlaskConical />Sample portfolio</Button></div>} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.data!.slice(0, 6).map((p) => <PortfolioCard key={p.id} p={p} />)}</div>
        )}
      </section>

      <section className="mb-10">
        <h2 className="mb-4 text-lg font-semibold">How it works</h2>
        <ol className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="card-surface relative p-5">
              <div className="mb-3 flex items-center gap-3"><span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary"><s.icon className="size-[18px]" /></span><span className="text-xs font-semibold text-muted-foreground">STEP {i + 1}</span></div>
              <h3 className="text-[15px] font-semibold">{s.title}</h3><p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2 className="mb-4 text-lg font-semibold">What we score</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {meta.data ? Object.entries(meta.data.hazards).map(([id, h]) => {
            const Icon = ICONS[h.icon] ?? Waves;
            return (
              <div key={id} className="card-surface p-5">
                <div className="mb-3 flex items-center justify-between"><span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary"><Icon className="size-5" /></span><span className="eyebrow">{h.kind}</span></div>
                <h3 className="text-[15px] font-semibold">{h.label}</h3>
                <p className="mt-1 text-[13px] text-muted-foreground">{h.metric}</p>
              </div>
            );
          }) : [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[130px] rounded-xl" />)}
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted-foreground"><FileSpreadsheet className="size-4" /> Templates:
          <a className="font-medium text-primary hover:underline" href={api.templateUrl("csv")}>CSV</a> ·
          <a className="font-medium text-primary hover:underline" href={api.templateUrl("xlsx")}>Excel</a></div>
      </section>
    </div>
  );
}
