import { Droplets, Thermometer, Waves, Wind } from "lucide-react";
import { Logo } from "@/components/brand/logo";

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-sidebar p-12 text-white lg:flex lg:flex-col lg:justify-between" aria-hidden>
        <div className="absolute -right-32 -top-32 size-[520px] rounded-full bg-[radial-gradient(circle,hsl(184_70%_45%/.35),transparent_65%)]" />
        <div className="absolute -bottom-40 -left-20 size-[480px] rounded-full bg-[radial-gradient(circle,hsl(40_90%_60%/.18),transparent_65%)]" />
        <Logo dark className="relative" />
        <div className="relative max-w-md">
          <h2 className="text-4xl font-semibold leading-[1.1] tracking-tight">Know what the climate will do to every site you own.</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-white/65">Flood, extreme heat, tropical cyclone and drought scores for 2030 and 2050, under two scenarios, with an IFRS S2 report your auditors can follow.</p>
          <ul className="mt-8 grid grid-cols-2 gap-3 text-sm text-white/80">
            {[[Waves, "Flood"], [Thermometer, "Extreme heat"], [Wind, "Tropical cyclone"], [Droplets, "Drought"]].map(([I, l]) => { const Icon = I as typeof Waves; return <li key={l as string} className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-3.5 py-3"><Icon className="size-4 text-[hsl(184_70%_62%)]" />{l as string}</li>; })}
          </ul>
        </div>
        <p className="relative text-xs text-white/40">Each company has its own private workspace. Portfolios are never shared between workspaces.</p>
      </aside>
      <main className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-[400px]">
          <Logo className="mb-10 lg:hidden" />
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
          <div className="mt-7">{children}</div>
          <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>
        </div>
      </main>
    </div>
  );
}
