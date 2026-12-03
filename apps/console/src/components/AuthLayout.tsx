import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn, Eyebrow, Logo } from "@collectam/ui";
import { LANGUAGES } from "../i18n";

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  return (
    <div role="group" aria-label={t("common.language")} className="flex items-center">
      {LANGUAGES.map((lng) => {
        const active = i18n.language === lng;
        return (
          <button key={lng} type="button" lang={lng} aria-pressed={active} onClick={() => i18n.changeLanguage(lng)}
            className={cn("ct-focus flex h-[44px] min-w-[40px] items-center justify-center rounded-sm text-label-m uppercase", active ? "text-primary underline underline-offset-4" : "text-tertiary")}>
            {lng}
          </button>
        );
      })}
    </div>
  );
}

/** Figma : gabarit des écrans C1 à C5. Panneau de marque à gauche, formulaire à droite. */
export function AuthLayout({ title, text, children }: { title: string; text?: ReactNode; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="hidden flex-col justify-between bg-ink p-48 text-on-ink lg:flex">
        <Logo onDark />
        <div className="flex max-w-md flex-col items-start gap-24">
          <Eyebrow tone="dark">{t("brand.eyebrow")}</Eyebrow>
          <p className="font-display text-heading-h1">{t("brand.title")}</p>
          <p className="text-body-l text-on-dark-secondary">{t("brand.text")}</p>
          <ul className="flex flex-col gap-12">
            {(["b1", "b2", "b3"] as const).map((key) => (
              <li key={key} className="flex items-center gap-12 text-body-m">
                <span className="flex size-24 shrink-0 items-center justify-center rounded-full bg-on-dark-subtle text-on-ink-highlight" aria-hidden="true"><Check size={16} /></span>
                {t(`brand.${key}`)}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-caption text-on-dark-tertiary">{t("brand.rights")}</p>
      </aside>
      <div className="flex flex-col bg-canvas">
        <div className="flex items-center justify-between px-24 py-16 lg:justify-end">
          <span className="lg:hidden"><Logo /></span>
          <LanguageSwitcher />
        </div>
        <main className="flex flex-1 items-center justify-center px-24 pb-64">
          <div className="flex w-full max-w-[420px] flex-col gap-24">
            <div className="flex flex-col gap-8">
              <h1 className="font-display text-heading-h2 text-primary">{title}</h1>
              {text ? <p className="text-body-m text-secondary">{text}</p> : null}
            </div>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export function FormError({ children }: { children?: ReactNode }) {
  return children ? <p role="alert" className="rounded-md bg-danger-subtle p-16 text-body-s text-danger">{children}</p> : null;
}
