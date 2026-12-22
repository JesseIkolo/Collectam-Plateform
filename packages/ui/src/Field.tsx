import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "./cn";

interface FieldShellProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}

function FieldShell({ id, label, hint, error, disabled, children, className }: FieldShellProps) {
  return (
    <div className={cn("flex flex-col gap-8", className)}>
      <label htmlFor={id} className={cn("text-label-m", disabled ? "text-disabled" : "text-primary")}>{label}</label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-caption text-danger" role="alert">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-caption text-secondary">{hint}</p>
      ) : null}
    </div>
  );
}

const control =
  "w-full rounded-md border bg-surface text-body-m text-primary placeholder:text-tertiary transition-colors duration-fast focus:outline focus:outline-2 focus:outline-offset-0 focus:outline-focus focus:border-focus disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled";
const borderOf = (error?: string) => (error ? "border-danger" : "border-strong");
const describedBy = (id: string, hint?: string, error?: string) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

/** Figma : Champ de formulaire (États Défaut / Focus / Erreur / Désactivé). */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hint, error, className, id, disabled, ...rest },
  ref,
) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <FieldShell id={fid} label={label} hint={hint} error={error} disabled={disabled} className={className}>
      <input ref={ref} id={fid} disabled={disabled} aria-invalid={error ? true : undefined} aria-describedby={describedBy(fid, hint, error)} className={cn(control, borderOf(error), "h-48 px-16")} {...rest} />
    </FieldShell>
  );
});

export interface PhoneFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
  hint?: string;
  error?: string;
  /** Indicatif affiché, non modifiable. */
  dialCode?: string;
}

/** Figma : Numéro de téléphone. Indicatif +237 fixe pour le pilote. */
export const PhoneField = forwardRef<HTMLInputElement, PhoneFieldProps>(function PhoneField(
  { label, hint, error, dialCode = "+237", className, id, disabled, ...rest },
  ref,
) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <FieldShell id={fid} label={label} hint={hint} error={error} disabled={disabled} className={className}>
      <div className={cn("flex h-48 items-stretch overflow-hidden rounded-md border bg-surface focus-within:border-focus focus-within:outline focus-within:outline-2 focus-within:outline-focus", borderOf(error), disabled && "bg-disabled")}>
        <span className="flex items-center border-r border-default px-16 text-label-l text-primary" aria-hidden="true">{dialCode}</span>
        <input ref={ref} id={fid} type="tel" inputMode="numeric" autoComplete="tel-national" disabled={disabled} aria-invalid={error ? true : undefined} aria-describedby={describedBy(fid, hint, error)} className="min-w-0 flex-1 bg-transparent px-16 text-body-m text-primary placeholder:text-tertiary focus:outline-none disabled:text-disabled" {...rest} />
      </div>
    </FieldShell>
  );
});

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  error?: string;
}

/** Figma : Zone de texte. Affiche un compteur quand maxLength est fourni. */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { label, hint, error, className, id, disabled, maxLength, value, ...rest },
  ref,
) {
  const auto = useId();
  const fid = id ?? auto;
  const count = typeof value === "string" ? value.length : undefined;
  return (
    <FieldShell id={fid} label={label} hint={hint} error={error} disabled={disabled} className={className}>
      <div className="relative">
        <textarea ref={ref} id={fid} disabled={disabled} value={value} maxLength={maxLength} aria-invalid={error ? true : undefined} aria-describedby={describedBy(fid, hint, error)} className={cn(control, borderOf(error), "min-h-[120px] resize-y px-16 py-12", maxLength && "pb-32")} {...rest} />
        {maxLength && count !== undefined ? (
          <span className="pointer-events-none absolute bottom-12 right-16 text-caption text-tertiary">{count} / {maxLength}</span>
        ) : null}
      </div>
    </FieldShell>
  );
});

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  options: { value: string; label: string }[];
}

/** Figma : Liste déroulante. Sélecteur natif : il ouvre la liste système sur mobile. */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, hint, error, placeholder, options, className, id, disabled, ...rest },
  ref,
) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <FieldShell id={fid} label={label} hint={hint} error={error} disabled={disabled} className={className}>
      <div className="relative">
        <select ref={ref} id={fid} disabled={disabled} aria-invalid={error ? true : undefined} aria-describedby={describedBy(fid, hint, error)} className={cn(control, borderOf(error), "h-48 appearance-none pl-16 pr-48")} {...rest}>
          {placeholder ? <option value="">{placeholder}</option> : null}
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-16 top-1/2 -translate-y-1/2 text-icon-secondary" size={20} aria-hidden="true" />
      </div>
    </FieldShell>
  );
});
