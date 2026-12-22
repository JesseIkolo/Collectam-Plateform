import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { cn, IconButton } from "@collectam/ui";

export interface ScreenProps {
  children: ReactNode;
  /** Actions collées en bas de l'écran, l'action principale en premier. */
  footer?: ReactNode;
  /** Étape en cours (1 à totalSteps) : affiche le retour et la progression. */
  step?: number;
  totalSteps?: number;
  /** Destination du bouton retour. Sans valeur, pas de bouton. */
  back?: string;
  className?: string;
}

/** Gabarit d'un écran mobile : colonne de 480 px au plus, contenu défilant, actions en bas. */
export function Screen({ children, footer, step, totalSteps = 4, back, className }: ScreenProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-[480px] flex-col bg-canvas">
      {back || step ? (
        <header className="flex items-center gap-8 px-12 pt-8">
          {back ? <IconButton label={t("common.back")} icon={<ArrowLeft size={20} />} onClick={() => navigate(back)} /> : <span className="size-[44px]" />}
          {step ? (
            <>
              <span className="text-label-m text-secondary">{t("common.step", { current: step, total: totalSteps })}</span>
              <div className="ml-auto flex gap-4 pr-12" role="progressbar" aria-valuemin={1} aria-valuemax={totalSteps} aria-valuenow={step} aria-label={t("common.step", { current: step, total: totalSteps })}>
                {Array.from({ length: totalSteps }, (_, i) => (
                  <span key={i} className={cn("h-4 w-16 rounded-full", i < step ? "bg-brand" : "bg-strong")} />
                ))}
              </div>
            </>
          ) : null}
        </header>
      ) : null}
      <main className={cn("flex flex-1 flex-col gap-24 px-20 pb-24 pt-20", className)}>{children}</main>
      {footer ? <footer className="sticky bottom-0 flex flex-col gap-8 bg-canvas px-20 pb-24 pt-12">{footer}</footer> : null}
    </div>
  );
}

/** Titre et texte d'introduction d'un écran. */
export function ScreenTitle({ title, text }: { title: string; text?: ReactNode }) {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="font-display text-heading-h3 text-primary">{title}</h1>
      {text ? <p className="text-body-m text-secondary">{text}</p> : null}
    </div>
  );
}
