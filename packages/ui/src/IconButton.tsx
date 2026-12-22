import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "./cn";

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** Libellé lu par les lecteurs d'écran : obligatoire. */
  label: string;
  icon: ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "accent";
  size?: "s" | "m" | "l";
}

const variants = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover",
  secondary: "bg-surface text-primary border border-strong",
  ghost: "bg-transparent text-primary",
  accent: "bg-accent text-on-accent",
};
const sizes = { s: "size-[36px]", m: "size-[44px]", l: "size-[56px]" };

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, variant = "ghost", size = "m", className, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      className={cn(
        "ct-state ct-focus inline-flex shrink-0 items-center justify-center rounded-full transition-colors duration-fast disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled",
        variants[variant],
        sizes[size],
        className,
      )}
      {...rest}
    >
      <span aria-hidden="true" className="inline-flex">{icon}</span>
    </button>
  );
});
