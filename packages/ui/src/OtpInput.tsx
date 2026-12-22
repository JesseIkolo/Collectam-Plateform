import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "./cn";

export interface OtpInputProps {
  /** Libellé du groupe, lu par les lecteurs d'écran. */
  label: string;
  /** Libellé de chaque case : reçoit sa position (1 à length). */
  digitLabel: (position: number) => string;
  value: string;
  onChange: (value: string) => void;
  /** Appelé dès que la dernière case est remplie. */
  onComplete?: (value: string) => void;
  length?: number;
  error?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}

/** Figma : Code OTP (États Vide / Saisie / Complète / Erreur). Accepte le collage et la saisie automatique du code reçu. */
export function OtpInput({ label, digitLabel, value, onChange, onComplete, length = 6, error, disabled, autoFocus, className }: OtpInputProps) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  const commit = (next: string, focusIndex: number) => {
    const clean = next.replace(/\D/g, "").slice(0, length);
    onChange(clean);
    refs.current[Math.min(focusIndex, length - 1)]?.focus();
    if (clean.length === length) onComplete?.(clean);
  };

  const onInput = (index: number, raw: string) => {
    const typed = raw.replace(/\D/g, "");
    if (!typed) return commit(value.slice(0, index) + value.slice(index + 1), index);
    // Plusieurs chiffres d'un coup : saisie automatique du code par le téléphone.
    commit(value.slice(0, index) + typed + value.slice(index + typed.length), index + typed.length);
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      event.preventDefault();
      commit(value.slice(0, index - 1), index - 1);
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      refs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < length - 1) {
      event.preventDefault();
      refs.current[index + 1]?.focus();
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text");
    commit(pasted, pasted.replace(/\D/g, "").length);
  };

  return (
    <div role="group" aria-label={label} className={cn("flex gap-8", className)}>
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => { refs.current[index] = el; }}
          value={digit}
          onChange={(e) => onInput(index, e.target.value)}
          onKeyDown={(e) => onKeyDown(index, e)}
          onPaste={onPaste}
          onFocus={(e) => e.currentTarget.select()}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={length}
          aria-label={digitLabel(index + 1)}
          aria-invalid={error || undefined}
          disabled={disabled}
          autoFocus={autoFocus && index === 0}
          className={cn(
            "h-[56px] w-full min-w-0 max-w-[52px] rounded-md border bg-surface text-center font-display text-heading-h4 text-primary transition-colors duration-fast",
            "focus:border-focus focus:outline focus:outline-2 focus:outline-focus disabled:bg-disabled disabled:text-disabled",
            error ? "border-danger" : digit ? "border-brand" : "border-strong",
          )}
        />
      ))}
    </div>
  );
}
