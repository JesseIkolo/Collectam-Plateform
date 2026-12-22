import type { ReactNode } from "react";
import { cn } from "./cn";

const tones = {
  light: "bg-surface text-primary border border-default",
  dark: "bg-transparent text-on-ink",
  brand: "bg-brand-subtle text-brand",
};
const dots = { light: "bg-eco", dark: "bg-accent", brand: "bg-brand" };

/** Figma : Sur-titre (Ton = Clair / Sombre / Marque). */
export function Eyebrow({ tone = "light", children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-8 rounded-full px-16 py-8 text-overline uppercase", tones[tone], tone === "dark" && "px-0", className)}>
      <span className={cn("size-[6px] rounded-full", dots[tone])} aria-hidden="true" />
      {children}
    </span>
  );
}
