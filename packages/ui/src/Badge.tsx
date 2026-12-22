import type { ReactNode } from "react";
import { cn } from "./cn";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger" | "brand";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-subtle text-secondary",
  info: "bg-info-subtle text-info",
  success: "bg-success-subtle text-success",
  warning: "bg-warning-subtle text-warning",
  danger: "bg-danger-subtle text-danger",
  brand: "bg-brand-subtle text-brand",
};

/** Figma : Badge de statut. La couleur est toujours doublée par le texte. */
export function Badge({ tone = "neutral", children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-24 items-center gap-8 rounded-full px-12 text-label-s", tones[tone], className)}>
      <span className="size-[6px] rounded-full bg-current" aria-hidden="true" />
      {children}
    </span>
  );
}
