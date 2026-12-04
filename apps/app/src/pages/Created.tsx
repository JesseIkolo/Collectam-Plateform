import { Check, Gift } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import { Badge, Button } from "@collectam/ui";
import { Screen } from "../components/Screen";
import { useAuth } from "../lib/auth";
import { useSignup } from "../lib/signup";

/** Figma : A6 · Compte créé. */
export default function Created() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { draft, reset } = useSignup();

  if (!user) return <Navigate to="/" replace />;

  const go = (to: string) => {
    reset();
    navigate(to, { replace: true });
  };
  // Flow 1 : un collecteur enchaîne sur ses documents (A7) ; il peut aussi y revenir plus tard.
  const collector = user.profile === "collecteur";

  return (
    <Screen
      className="items-center justify-center text-center"
      footer={collector ? (
        <>
          <Button size="l" fullWidth onClick={() => go("/dossier")}>{t("created.completeDossier")}</Button>
          <Button variant="ghost" size="l" fullWidth onClick={() => go("/accueil")}>{t("created.later")}</Button>
        </>
      ) : <Button size="l" fullWidth onClick={() => go("/accueil")}>{t("created.discover")}</Button>}
    >
      <span className="flex size-[64px] items-center justify-center rounded-full bg-eco text-on-brand" aria-hidden="true"><Check size={32} /></span>
      <div className="flex flex-col gap-8">
        <h1 className="font-display text-heading-h3 text-primary">{t("created.title", { name: user.firstName ?? user.name })}</h1>
        <p className="text-body-m text-secondary">{t(collector ? "created.collectorText" : "created.text")}</p>
      </div>
      {draft.fromWaitlist ? (
        <div className="flex w-full items-center gap-12 rounded-lg bg-surface p-16 text-left">
          <span className="flex size-40 shrink-0 items-center justify-center rounded-sm bg-brand-subtle text-brand" aria-hidden="true"><Gift size={20} /></span>
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <span className="text-label-l text-primary">{t("created.bonusTitle")}</span>
            <span className="text-caption text-secondary">{t("created.bonusText")}</span>
          </div>
          <Badge tone="info">{t("created.bonusStatus")}</Badge>
        </div>
      ) : null}
    </Screen>
  );
}
