import { useState } from "react";
import { Briefcase, Home, Truck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button, RadioCardGroup } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import type { Profile } from "../lib/api";
import { useSignup } from "../lib/signup";

const ICONS = { menage: Home, entreprise: Briefcase, collecteur: Truck };
const PROFILES: Profile[] = ["menage", "entreprise", "collecteur"];

/** Figma : A2 · Choix du profil. */
export default function ProfileChoice() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { draft, update } = useSignup();
  const [error, setError] = useState(false);
  // Numéro déjà vérifié (arrivée depuis la connexion) : on saute le téléphone et le code.
  const verified = Boolean(draft.registrationToken);

  const next = () => {
    if (!draft.profile) return setError(true);
    navigate(verified ? "/inscription/informations" : "/inscription/telephone");
  };

  return (
    <Screen step={1} back="/" footer={<Button size="l" fullWidth onClick={next}>{t("common.continue")}</Button>}>
      <ScreenTitle title={t("profile.title")} text={t("profile.text")} />
      {verified ? <p className="rounded-md bg-info-subtle p-16 text-body-s text-info" role="status">{t("profile.noAccount")}</p> : null}
      <RadioCardGroup
        label={t("profile.title")}
        value={draft.profile}
        onValueChange={(profile) => { update({ profile }); setError(false); }}
        options={PROFILES.map((p) => {
          const Icon = ICONS[p];
          return { value: p, title: t(`profile.${p}`), description: t(`profile.${p}Text`), icon: <Icon size={20} /> };
        })}
      />
      {error ? <p role="alert" className="text-caption text-danger">{t("errors.profile")}</p> : null}
    </Screen>
  );
}
