import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("size-8", className)} fill="none" aria-hidden>
      <rect width="32" height="32" rx="9" fill="url(#cs-g)" />
      <path d="M7 21c3.2-6.8 6-9.6 9-9.6S21.8 14.2 25 21" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity=".95" />
      <path d="M10.5 21c1.7-3.6 3.5-5.2 5.5-5.2s3.8 1.6 5.5 5.2" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity=".6" />
      <circle cx="16" cy="9.2" r="2.1" fill="#ffd36b" />
      <defs>
        <linearGradient id="cs-g" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#11a0a8" /><stop offset="1" stopColor="#0a5560" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Logo({ className, dark }: { className?: string; dark?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <div className="leading-none">
        <div className={cn("text-[17px] font-semibold tracking-tight", dark && "text-white")}>ClimaScope</div>
        <div className={cn("mt-1 text-[10px] font-medium uppercase tracking-[0.14em]", dark ? "text-white/50" : "text-muted-foreground")}>Physical climate risk</div>
      </div>
    </div>
  );
}
