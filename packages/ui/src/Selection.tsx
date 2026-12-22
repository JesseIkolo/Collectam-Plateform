import type { ReactNode } from "react";
import { cn } from "./cn";

export interface SegmentedControlProps<T extends string> {
  label: string;
  options: { value: T; label: ReactNode; lang?: string }[];
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
}

/** Figma : Contrôle segmenté. Choix unique parmi deux à quatre options courtes. */
export function SegmentedControl<T extends string>({ label, options, value, onValueChange, className }: SegmentedControlProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex gap-4 self-start rounded-full bg-subtle p-4", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            lang={o.lang}
            aria-checked={active}
            onClick={() => onValueChange(o.value)}
            className={cn("ct-focus h-[44px] rounded-full px-16 text-label-m transition-colors duration-fast", active ? "bg-surface text-primary shadow-elevation-1" : "text-secondary")}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export interface RadioCardGroupProps<T extends string> {
  label: string;
  options: { value: T; title: string; description?: string; icon?: ReactNode }[];
  value: T | null;
  onValueChange: (value: T) => void;
  className?: string;
}

/** Figma : cartes de choix de l'écran « Vous êtes… ». Toute la carte est cliquable. */
export function RadioCardGroup<T extends string>({ label, options, value, onValueChange, className }: RadioCardGroupProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-col gap-12", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onValueChange(o.value)}
            className={cn(
              "ct-focus flex items-center gap-16 rounded-lg border p-16 text-left transition-colors duration-fast",
              active ? "border-brand bg-brand-subtle outline outline-1 outline-brand" : "border-default bg-surface",
            )}
          >
            {o.icon ? (
              <span className={cn("flex size-40 shrink-0 items-center justify-center rounded-full", active ? "bg-brand text-on-brand" : "bg-brand-subtle text-brand")} aria-hidden="true">{o.icon}</span>
            ) : null}
            <span className="flex min-w-0 flex-1 flex-col gap-4">
              <span className="text-label-l text-primary">{o.title}</span>
              {o.description ? <span className="text-caption text-secondary">{o.description}</span> : null}
            </span>
            <span className={cn("flex size-20 shrink-0 items-center justify-center rounded-full border", active ? "border-brand" : "border-strong")} aria-hidden="true">
              {active ? <span className="size-[10px] rounded-full bg-brand" /> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}
