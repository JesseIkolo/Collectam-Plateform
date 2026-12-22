import { cn } from "./cn";

export interface SpinnerProps {
  size?: 16 | 20 | 24;
  className?: string;
}

/** Indicateur de chargement. Purement décoratif : l'état est annoncé par le parent (aria-busy). */
export function Spinner({ size = 20, className }: SpinnerProps) {
  return (
    <svg className={cn("ct-spin shrink-0", className)} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
