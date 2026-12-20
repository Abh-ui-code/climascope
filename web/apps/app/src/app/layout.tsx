import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "./providers";
import { ShellGate } from "@/components/layout/shell-gate";

export const metadata: Metadata = {
  title: { default: "ClimaScope · Physical climate risk", template: "%s · ClimaScope" },
  description: "Score flood, extreme heat, tropical cyclone and drought risk for every site, under two climate scenarios at 2030 and 2050, with an IFRS S2 report.",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers><ShellGate>{children}</ShellGate></Providers>
      </body>
    </html>
  );
}
