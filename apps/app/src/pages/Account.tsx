import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button, SegmentedControl } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import type { Language } from "../i18n";
import { useAuth } from "../lib/auth";
import { formatPhone } from "../lib/phone";

const LANGS: { value: Language; label: string; lang: string }[] = [
  { value: "fr", label: "Français", lang: "fr" },
  { value: "en", label: "English", lang: "en" },
  { value: "es", label: "Español", lang: "es" },
];

/** Profil : informations du compte, langue et déconnexion. */
export default function Account() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  const rows: [string, string | undefined][] = [
    [t("account.phone"), `+237 ${formatPhone(user.phone)}`],
    [t("account.profile"), user.profile ? t(`profile.${user.profile}`) : undefined],
    [t("account.quartier"), user.quartier],
    [t("account.landmark"), user.landmark],
  ];

  const out = async () => {
    setBusy(true);
    await logout();
    navigate("/", { replace: true });
  };

  return (
    <Screen back="/accueil" footer={<Button size="l" variant="secondary" fullWidth loading={busy} onClick={out}>{t("account.logout")}</Button>}>
      <ScreenTitle title={t("account.title")} text={user.name} />
      <dl className="flex flex-col rounded-lg border border-default bg-surface">
        {rows.filter(([, value]) => value).map(([label, value]) => (
          <div key={label} className="flex flex-col gap-4 border-b border-default px-16 py-12 last:border-b-0">
            <dt className="text-caption text-secondary">{label}</dt>
            <dd className="text-body-m text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-8">
        <span className="text-label-m text-primary">{t("common.language")}</span>
        <SegmentedControl label={t("common.language")} options={LANGS} value={i18n.language as Language} onValueChange={(lng) => i18n.changeLanguage(lng)} />
      </div>
    </Screen>
  );
}
