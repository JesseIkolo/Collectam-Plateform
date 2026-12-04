import { useId, type ReactNode } from "react";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as RadioPrimitive from "@radix-ui/react-radio-group";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { Check, Minus } from "lucide-react";
import { cn } from "./cn";

export interface CheckboxProps {
  label: ReactNode;
  checked?: boolean | "indeterminate";
  defaultChecked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  name?: string;
  required?: boolean;
  error?: string;
  className?: string;
}

/** Figma : Case à cocher (Coché = Non / Oui / Mixte). La zone cliquable inclut le libellé. */
export function Checkbox({ label, checked, defaultChecked, onCheckedChange, disabled, name, required, error, className }: CheckboxProps) {
  const id = useId();
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div className="flex min-h-[44px] items-center gap-12">
        <CheckboxPrimitive.Root
          id={id}
          name={name}
          required={required}
          checked={checked}
          defaultChecked={defaultChecked}
          onCheckedChange={(v) => onCheckedChange?.(v === true)}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          className={cn(
            "ct-focus flex size-24 shrink-0 items-center justify-center rounded-xs border border-strong bg-surface text-on-brand transition-colors duration-fast",
            "data-[state=checked]:border-brand data-[state=checked]:bg-brand data-[state=indeterminate]:border-brand data-[state=indeterminate]:bg-brand",
            "disabled:cursor-not-allowed disabled:border-default disabled:bg-disabled",
            error && "border-danger",
          )}
        >
          <CheckboxPrimitive.Indicator>{checked === "indeterminate" ? <Minus size={16} /> : <Check size={16} />}</CheckboxPrimitive.Indicator>
        </CheckboxPrimitive.Root>
        <label htmlFor={id} className={cn("text-body-m", disabled ? "text-disabled" : "text-primary")}>{label}</label>
      </div>
      {error ? <p className="text-caption text-danger" role="alert">{error}</p> : null}
    </div>
  );
}

export interface RadioGroupProps {
  label: string;
  value?: string;
  onValueChange?: (value: string) => void;
  options: { value: string; label: ReactNode; disabled?: boolean }[];
  name?: string;
  className?: string;
}

/** Figma : Bouton radio, groupé. Chaque ligne fait 44 px de haut (cible tactile). */
export function RadioGroup({ label, value, onValueChange, options, name, className }: RadioGroupProps) {
  const id = useId();
  return (
    <RadioPrimitive.Root aria-label={label} value={value} onValueChange={onValueChange} name={name} className={cn("flex flex-col", className)}>
      {options.map((o) => (
        <div key={o.value} className="flex min-h-[44px] items-center gap-12">
          <RadioPrimitive.Item
            id={`${id}-${o.value}`}
            value={o.value}
            disabled={o.disabled}
            className="ct-focus flex size-24 shrink-0 items-center justify-center rounded-full border border-strong bg-surface data-[state=checked]:border-brand disabled:cursor-not-allowed disabled:bg-disabled"
          >
            <RadioPrimitive.Indicator className="size-12 rounded-full bg-brand" />
          </RadioPrimitive.Item>
          <label htmlFor={`${id}-${o.value}`} className={cn("text-body-m", o.disabled ? "text-disabled" : "text-primary")}>{o.label}</label>
        </div>
      ))}
    </RadioPrimitive.Root>
  );
}

export interface SwitchProps {
  label: ReactNode;
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

/** Figma : Interrupteur. L'effet est immédiat, sans bouton de validation. */
export function Switch({ label, checked, onCheckedChange, disabled, className }: SwitchProps) {
  const id = useId();
  return (
    <div className={cn("flex min-h-[44px] items-center justify-between gap-16", className)}>
      <label htmlFor={id} className={cn("text-body-m", disabled ? "text-disabled" : "text-primary")}>{label}</label>
      <SwitchPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        className="ct-focus relative h-[28px] w-48 shrink-0 rounded-full bg-strong transition-colors duration-fast data-[state=checked]:bg-brand disabled:cursor-not-allowed disabled:bg-disabled"
      >
        <SwitchPrimitive.Thumb className="block size-24 translate-x-2 rounded-full bg-static-white shadow-elevation-1 transition-transform duration-fast data-[state=checked]:translate-x-[22px]" />
      </SwitchPrimitive.Root>
    </div>
  );
}
