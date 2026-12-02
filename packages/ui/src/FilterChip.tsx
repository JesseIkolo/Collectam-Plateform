import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "./cn";

export interface FilterChipProps {
  selected?: boolean;
  onSelectedChange?: (selected: boolean) => void;
  children: ReactNode;
  disabled?: boolean;
  /** "radio" dans un choix unique, "checkbox" dans un choix multiple. */
  role?: "radio" | "checkbox";
  className?: string;
}

/** Figma : Puce de filtre. 44 px de haut (la maquette est à 36 px, sous la cible tactile). */
export function FilterChip({ selected = false, onSelectedChange, children, disabled, role = "checkbox", className }: FilterChipProps) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={selected}
      disabled={disabled}
      onClick={() => onSelectedChange?.(!selected)}
      className={cn(
        "ct-state ct-focus inline-flex h-[44px] items-center gap-8 whitespace-nowrap rounded-full px-16 text-label-m transition-colors duration-fast disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled",
        selected ? "bg-inverse text-inverse" : "border border-strong bg-surface text-primary",
        className,
      )}
    >
      {selected ? <Check size={16} className="text-on-ink-highlight" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}

export interface FilterBarProps<T extends string> {
  label: string;
  options: { value: T; label: ReactNode }[];
  value: T;
  onValueChange: (value: T) => void;
  className?: string;
}

/** Figma : Barre de filtres, à choix unique. Défile horizontalement sur mobile. */
export function FilterBar<T extends string>({ label, options, value, onValueChange, className }: FilterBarProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-8", className)}>
      {options.map((o) => (
        <FilterChip key={o.value} role="radio" selected={o.value === value} onSelectedChange={() => onValueChange(o.value)}>
          {o.label}
        </FilterChip>
      ))}
    </div>
  );
}
