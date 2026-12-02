import type { AnchorHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

/** Figma : Avatar (Taille S 32 / M 40 / L 56, Type Initiales). */
export function Avatar({ initials, size = "m", className }: { initials: string; size?: "s" | "m" | "l"; className?: string }) {
  const sizes = { s: "size-32 text-label-s", m: "size-40 text-label-m", l: "size-[56px] text-label-l" };
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-brand-subtle text-brand", sizes[size], className)} aria-hidden="true">
      {initials}
    </span>
  );
}

/** Figma : Barre de progression (Ton Marque / Éco). */
export function ProgressBar({ value, label, tone = "brand", className }: { value: number; label: string; tone?: "brand" | "eco"; className?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} className={cn("h-8 w-full overflow-hidden rounded-full bg-subtle", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-base", tone === "eco" ? "bg-eco" : "bg-brand")} style={{ width: `${v}%` }} />
    </div>
  );
}

/** Figma : Lien. */
export function TextLink({ className, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a className={cn("ct-focus rounded-xs text-brand underline-offset-4 hover:underline", className)} {...rest}>
      {children}
    </a>
  );
}

/** Figma : Séparateur. */
export function Separator({ orientation = "horizontal", className }: { orientation?: "horizontal" | "vertical"; className?: string }) {
  return <div role="separator" aria-orientation={orientation} className={cn("shrink-0 bg-[var(--color-border-default)]", orientation === "horizontal" ? "h-px w-full" : "h-full w-px", className)} />;
}

/** Figma : Carte statistique (Ton Clair / Ink / Marque). */
export function StatCard({ label, value, caption, tone = "light", className }: { label: string; value: ReactNode; caption?: string; tone?: "light" | "ink" | "brand"; className?: string }) {
  const tones = {
    light: "bg-surface border border-default text-primary",
    ink: "bg-ink text-on-ink",
    brand: "bg-brand text-on-brand",
  };
  const sub = tone === "light" ? "text-secondary" : "text-on-dark-secondary";
  return (
    <div className={cn("flex flex-col gap-8 rounded-lg p-20", tones[tone], className)}>
      <span className={cn("text-body-s", sub)}>{label}</span>
      <span className="font-display text-heading-h3">{value}</span>
      {caption ? <span className={cn("text-caption", sub)}>{caption}</span> : null}
    </div>
  );
}

/** Figma : Squelette (Ligne / Carte). Même géométrie que le contenu final. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("ct-pulse rounded-sm bg-subtle", className)} aria-hidden="true" />;
}

/** Figma : État vide. Dire pourquoi c'est vide et proposer l'action suivante. */
export function EmptyState({ illustration, title, text, action, className }: { illustration?: ReactNode; title: string; text?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center gap-16 p-32 text-center", className)}>
      {illustration}
      <div className="flex flex-col gap-8">
        <p className="font-display text-heading-h4 text-primary">{title}</p>
        {text ? <p className="text-body-s text-secondary">{text}</p> : null}
      </div>
      {action}
    </div>
  );
}
