import { useTranslation } from "react-i18next";
import { Button, EmptyState } from "@collectam/ui";
import { roleKey, Shell } from "../components/Shell";
import { isProfessional } from "../lib/api";
import { useAuth } from "../lib/auth";

/** Tableau de bord provisoire : les rubriques métier arrivent aux sprints suivants. */
export default function Dashboard() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  if (!user) return null;

  if (!isProfessional(user)) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-canvas p-24">
        <EmptyState title={t("shell.denied")} text={t("shell.deniedText")} action={<Button variant="secondary" onClick={logout}>{t("shell.logout")}</Button>} />
      </div>
    );
  }

  return (
    <Shell user={user}>
      <div className="flex flex-col gap-4">
        <h1 className="font-display text-heading-h2 text-primary">{t("shell.hello", { name: user.firstName ?? user.name })}</h1>
        <p className="text-body-s text-secondary">{t(`shell.${roleKey(user)}`)}</p>
      </div>
      <div className="rounded-lg border border-default bg-surface">
        <EmptyState title={t("shell.soonTitle")} text={t("shell.soonText")} />
      </div>
    </Shell>
  );
}
