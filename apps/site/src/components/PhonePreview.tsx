import { Bell, Gift, MapPin, Megaphone, Truck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Avatar } from "@collectam/ui";

const ACTIONS = [
  { icon: Truck, key: "request", tone: "bg-brand-subtle text-brand" },
  { icon: Megaphone, key: "report", tone: "bg-warning-subtle text-warning" },
  { icon: Gift, key: "vouchers", tone: "bg-eco-subtle text-eco" },
] as const;

/** Aperçu de l'accueil usager, purement illustratif (masqué aux lecteurs d'écran). */
export function PhonePreview() {
  const { t } = useTranslation();
  return (
    <div aria-hidden="true" className="relative overflow-hidden rounded-2xl bg-[linear-gradient(135deg,var(--color-blue-600)_0%,var(--color-blue-600)_30%,var(--color-sky-400)_62%,var(--color-lime-300)_100%)] px-24 pt-48 sm:px-64 sm:pt-64">
      <div className="mx-auto flex max-w-[390px] flex-col gap-20 rounded-t-2xl bg-canvas px-20 pb-32 pt-20 shadow-elevation-3">
        <div className="flex items-center justify-between text-label-s text-primary"><span>9:41</span><span className="text-secondary">3G · 62 %</span></div>
        <div className="flex items-center gap-12">
          <Avatar initials="MN" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="font-display text-heading-h5 text-primary">{t("preview.hello")}</span>
            <span className="text-caption text-secondary">{t("preview.place")}</span>
          </div>
          <span className="flex size-40 items-center justify-center rounded-full border border-default bg-surface text-primary"><Bell size={20} /></span>
        </div>
        <div className="flex flex-col gap-12 rounded-lg bg-brand p-20 text-on-brand">
          <span className="text-overline uppercase text-on-dark-secondary">{t("preview.next")}</span>
          <span className="font-display text-heading-h4">{t("preview.slot")}</span>
          <span className="text-body-s text-on-dark-secondary">{t("preview.detail")}</span>
          <span className="inline-flex h-[36px] items-center gap-8 self-start rounded-full bg-static-white px-16 text-label-m text-neutral-950">{t("preview.track")} <MapPin size={16} /></span>
        </div>
        <span className="text-label-l text-primary">{t("preview.act")}</span>
        <div className="grid grid-cols-3 gap-8">
          {ACTIONS.map(({ icon: Icon, key, tone }) => (
            <div key={key} className="flex flex-col gap-12 rounded-md border border-default bg-surface p-12">
              <span className={`flex size-40 items-center justify-center rounded-sm ${tone}`}><Icon size={20} /></span>
              <span className="text-label-s text-primary">{t(`preview.${key}`)}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="absolute bottom-24 right-16 flex flex-col rounded-md bg-surface px-16 py-12 shadow-elevation-2 sm:right-32">
        <span className="font-display text-heading-h4 text-highlight">−40 %</span>
        <span className="text-caption text-secondary">{t("preview.target")}</span>
      </div>
    </div>
  );
}
