import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, NavLink } from "react-router-dom";
import { Button, cn, Logo } from "@collectam/ui";
import { LANGUAGES } from "../i18n";

/** Choix de la langue : FR · EN · ES. Le choix est mémorisé sur l'appareil. */
export function LanguageSwitcher({ onDark = false }: { onDark?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <div role="group" aria-label={t("common.language")} className="flex items-center">
      {LANGUAGES.map((lng) => {
        const active = i18n.language === lng;
        return (
          <button
            key={lng}
            type="button"
            lang={lng}
            aria-pressed={active}
            onClick={() => i18n.changeLanguage(lng)}
            className={cn(
              "ct-focus flex h-[44px] min-w-[36px] items-center justify-center rounded-sm px-4 text-label-m uppercase",
              onDark ? (active ? "text-on-ink" : "text-on-dark-tertiary") : active ? "text-primary" : "text-tertiary",
              active && "underline underline-offset-4",
            )}
          >
            {lng}
          </button>
        );
      })}
    </div>
  );
}

/** Figma : En-tête site public (Fond Clair). Le site public garde son menu en haut. */
export function SiteHeader({ onJoin }: { onJoin?: () => void }) {
  const { t } = useTranslation();
  const nav = [
    { href: "/#impact", label: t("nav.impact") },
    { href: "/#questions", label: t("nav.questions") },
  ];
  return (
    <header className="mx-auto flex w-full max-w-content items-center justify-between gap-12 px-16 py-16 md:px-32 md:py-20">
      <Link to="/" className="ct-focus rounded-sm" aria-label={t("nav.home")}>
        <span className="sm:hidden"><Logo type="symbol" /></span>
        <span className="hidden sm:inline-flex"><Logo /></span>
      </Link>
      <nav aria-label={t("nav.main")} className="hidden items-center gap-4 rounded-full border border-default bg-surface p-4 lg:flex">
        {nav.map((item) => (
          <a key={item.href} href={item.href} className="ct-state ct-focus rounded-full px-16 py-8 text-label-m text-primary">
            {item.label}
          </a>
        ))}
        <NavLink to="/instawaste" className={({ isActive }) => cn("ct-state ct-focus rounded-full px-16 py-8 text-label-m", isActive ? "bg-inverse text-inverse" : "text-primary")}>
          {t("nav.instawaste")}
        </NavLink>
      </nav>
      <div className="flex items-center gap-8">
        <LanguageSwitcher />
        {onJoin ? (
          <Button size="m" onClick={onJoin} icon={<ArrowRight size={20} />}>
            <span className="sm:hidden">{t("common.joinShort")}</span>
            <span className="hidden sm:inline">{t("common.join")}</span>
          </Button>
        ) : null}
      </div>
    </header>
  );
}
