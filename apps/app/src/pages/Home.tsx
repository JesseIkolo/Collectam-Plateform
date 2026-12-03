import { ChevronRight, Megaphone, Truck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Avatar } from "@collectam/ui";
import { Screen } from "../components/Screen";
import { useAuth } from "../lib/auth";

export const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

/** Accueil provisoire : les collectes, signalements et points arrivent aux sprints suivants. */
export default function Home() {
  const { t } = useTranslation();
  const { user } = useAuth();
  if (!user) return null;
  return (
    <Screen>
      <div className="flex items-center gap-12">
        <Avatar initials={initialsOf(user.name)} />
        <div className="flex min-w-0 flex-col">
          <h1 className="font-display text-heading-h4 text-primary">{t("home.hello", { name: user.firstName ?? user.name })}</h1>
          {user.quartier ? <span className="text-caption text-secondary">{user.quartier}</span> : null}
        </div>
      </div>
      <div className="flex flex-col gap-12 rounded-lg bg-brand p-20 text-on-brand">
        <span className="flex size-40 items-center justify-center rounded-full bg-on-dark-subtle" aria-hidden="true"><Truck size={20} /></span>
        <h2 className="font-display text-heading-h4">{t("home.soonTitle")}</h2>
        <p className="text-body-s text-on-dark-secondary">{user.quartier ? t("home.soonText", { quartier: user.quartier }) : t("home.soonTextNoQuartier")}</p>
      </div>
      <Link to="/signaler" className="ct-state ct-focus flex items-center gap-16 rounded-lg border border-default bg-surface p-16">
        <span className="flex size-48 shrink-0 items-center justify-center rounded-full bg-warning-subtle text-warning" aria-hidden="true"><Megaphone size={24} /></span>
        <span className="flex min-w-0 flex-1 flex-col gap-4">
          <span className="text-label-l text-primary">{t("home.report")}</span>
          <span className="text-caption text-secondary">{t("home.reportText")}</span>
        </span>
        <ChevronRight size={20} className="shrink-0 text-icon-secondary" aria-hidden="true" />
      </Link>
      <Link to="/signalements" className="ct-state ct-focus flex min-h-[56px] items-center justify-between rounded-lg border border-default bg-surface px-16 text-label-l text-primary">
        {t("home.myReports")} <ChevronRight size={20} className="text-icon-secondary" aria-hidden="true" />
      </Link>
      <Link to="/profil" className="ct-state ct-focus flex min-h-[56px] items-center justify-between rounded-lg border border-default bg-surface px-16 text-label-l text-primary">
        {t("home.account")} <ChevronRight size={20} className="text-icon-secondary" aria-hidden="true" />
      </Link>
    </Screen>
  );
}
