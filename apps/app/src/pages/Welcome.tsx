import { Gift, MapPin, Truck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Button, Logo, SegmentedControl } from "@collectam/ui";
import { Screen } from "../components/Screen";
import { type Language } from "../i18n";
import { useSignup } from "../lib/signup";

const LANGS: { value: Language; label: string; lang: string }[] = [
  { value: "fr", label: "Français", lang: "fr" },
  { value: "en", label: "English", lang: "en" },
  { value: "es", label: "Español", lang: "es" },
];

/** Figma : A1 · Bienvenue & langue. */
export default function Welcome() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { reset } = useSignup();

  const start = (path: string) => {
    reset();
    navigate(path);
  };

  return (
    <Screen
      footer={
        <>
          <Button size="l" fullWidth onClick={() => start("/inscription/profil")}>{t("welcome.create")}</Button>
          <Button size="l" variant="ghost" fullWidth onClick={() => start("/connexion")}>{t("welcome.login")}</Button>
        </>
      }
    >
      <Logo />
      <div className="flex flex-col items-center gap-16 rounded-xl bg-brand-subtle px-20 py-32" aria-hidden="true">
        <div className="flex gap-12">
          <span className="flex size-[56px] items-center justify-center rounded-full bg-brand text-on-brand"><Truck size={24} /></span>
          <span className="flex size-[56px] items-center justify-center rounded-full bg-eco text-on-brand"><MapPin size={24} /></span>
          <span className="flex size-[56px] items-center justify-center rounded-full bg-accent text-on-accent"><Gift size={24} /></span>
        </div>
        <span className="text-label-m text-brand">{t("welcome.pillars")}</span>
      </div>
      <div className="flex flex-col gap-8">
        <h1 className="font-display text-heading-h3 text-primary">{t("welcome.title")}</h1>
        <p className="text-body-m text-secondary">{t("welcome.text")}</p>
      </div>
      <div className="flex flex-col gap-8">
        <span className="text-label-m text-primary">{t("common.language")}</span>
        <SegmentedControl label={t("common.language")} options={LANGS} value={i18n.language as Language} onValueChange={(lng) => i18n.changeLanguage(lng)} />
      </div>
    </Screen>
  );
}
