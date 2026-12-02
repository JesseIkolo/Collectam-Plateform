import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "eco" | "danger";
export type ButtonSize = "s" | "m" | "l";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Figma : Variante = Primaire / Secondaire / Ghost / Éco / Danger */
  variant?: ButtonVariant;
  /** Figma : Taille = S (36 px) / M (44 px) / L (56 px). Sur mobile, M au minimum. */
  size?: ButtonSize;
  /** Figma : État = Chargement. Remplace l'icône et bloque le clic. */
  loading?: boolean;
  /** Icône placée après le libellé. */
  icon?: ReactNode;
  fullWidth?: boolean;
}

const variants: Record<ButtonVariant, string> = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover",
  secondary: "bg-surface text-primary border border-strong",
  ghost: "bg-transparent text-brand",
  eco: "bg-eco text-on-brand",
  danger: "bg-danger text-on-brand",
};

// État Désactivé. Il ne s'applique pas pendant le chargement, où le bouton garde sa couleur.
const disabledStyles: Record<ButtonVariant, string> = {
  primary: "disabled:bg-disabled disabled:text-disabled",
  secondary: "disabled:bg-disabled disabled:text-disabled disabled:border-default",
  ghost: "disabled:text-disabled",
  eco: "disabled:bg-disabled disabled:text-disabled",
  danger: "disabled:bg-disabled disabled:text-disabled",
};

const sizes: Record<ButtonSize, string> = {
  s: "h-[36px] px-16 gap-8 text-label-m",
  m: "h-[44px] px-20 gap-8 text-label-l",
  l: "h-[56px] px-24 gap-12 text-label-l",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "m", loading = false, icon, fullWidth, className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "ct-state ct-focus inline-flex items-center justify-center whitespace-nowrap rounded-full font-sans transition-colors duration-fast disabled:cursor-not-allowed",
        variants[variant],
        sizes[size],
        loading ? "disabled:cursor-progress" : disabledStyles[variant],
        fullWidth && "w-full",
        className,
      )}
      {...rest}
    >
      {loading && <Spinner size={size === "s" ? 16 : 20} />}
      <span>{children}</span>
      {!loading && icon ? <span className="inline-flex shrink-0" aria-hidden="true">{icon}</span> : null}
    </button>
  );
});
