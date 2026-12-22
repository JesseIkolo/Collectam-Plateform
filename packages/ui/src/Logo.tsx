import { cn } from "./cn";

export interface LogoProps {
  /** Figma : Type = Complet / Symbole. */
  type?: "full" | "symbol";
  /** Figma : Fond = Clair / Sombre. */
  onDark?: boolean;
  size?: number;
  className?: string;
}

/** Figma : Logo Collectam. Le symbole seul porte le nom en texte alternatif. */
export function Logo({ type = "full", onDark = false, size = 40, className }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-8", onDark ? "text-on-ink" : "text-primary", className)}>
      <svg width={size} height={size} viewBox="0 0 48 48" fill="none" role={type === "symbol" ? "img" : undefined} aria-label={type === "symbol" ? "Collectam" : undefined} aria-hidden={type === "full" ? true : undefined}>
        <path fillRule="evenodd" clipRule="evenodd" fill="currentColor" d="M48 37.8356C48 43.4492 43.4492 48 37.8356 48H14.0163C11.5501 48 9.1849 47.0203 7.44102 45.2764L2.72374 40.5591C0.979871 38.8153 0.000167695 36.4501 0.000151961 33.9839L0 10.1644C5.23995e-05 4.55082 4.55082 4.21179e-05 10.1644 0L33.9839 0.000149454C36.4501 0.000164928 38.8153 0.979866 40.5591 2.72373L45.2764 7.44101C47.0203 9.18489 48 11.5501 48 14.0163L48 37.8356ZM44.3426 44.3426C50.2871 38.3982 45.9989 24.4722 34.7646 13.238C23.5304 2.00376 9.60427 -2.28461 3.65983 3.65983C-2.28458 9.60428 2.00377 23.5304 13.238 34.7646C24.4722 45.9988 38.3982 50.287 44.3426 44.3426Z" />
        <path fill="currentColor" d="M38.1252 24.5932C38.8585 24.5932 39.5795 24.6454 40.285 24.746C38.7285 31.4676 32.7038 36.4775 25.5089 36.4775C24.7756 36.4775 24.0545 36.4253 23.349 36.3247C24.9056 29.6031 30.9303 24.5932 38.1252 24.5932Z" />
        <path fill="currentColor" d="M11.9504 14.5066C18.9614 15.8426 24.2612 22.0048 24.2612 29.4049C24.2612 31.8515 23.6816 34.1625 22.6527 36.2088C15.6418 34.8728 10.342 28.7107 10.342 21.3106C10.342 18.864 10.9215 16.5529 11.9504 14.5066Z" />
      </svg>
      {type === "full" ? <span className="font-display text-heading-h4 font-medium tracking-tight">Collectam</span> : null}
    </span>
  );
}
