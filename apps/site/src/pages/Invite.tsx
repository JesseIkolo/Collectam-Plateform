import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { Avatar, Badge, Eyebrow, Skeleton } from "@collectam/ui";
import { SiteHeader } from "../components/SiteHeader";
import { SiteFooter } from "../components/Sections";
import { WaitlistForm } from "../components/WaitlistForm";
import { WaitlistSuccess } from "../components/WaitlistSuccess";
import { getInvite, type JoinResult } from "../lib/api";

type Sponsor = { firstName: string; referralCode: string };

/** Figma : L4 · Page d'invitation. Un lien inconnu mène quand même à l'inscription, sans parrain. */
export default function Invite() {
  const { t } = useTranslation();
  const { code = "" } = useParams();
  const [sponsor, setSponsor] = useState<Sponsor | null | undefined>(undefined);
  const [done, setDone] = useState<{ result: JoinResult; phone: string } | null>(null);

  useEffect(() => {
    let active = true;
    setSponsor(undefined);
    getInvite(code).then((s) => { if (active) setSponsor(s); });
    return () => { active = false; };
  }, [code]);

  const loading = sponsor === undefined;

  return (
    <>
      <SiteHeader />
      <main className="mx-auto grid w-full max-w-content gap-48 px-16 pb-96 pt-32 md:px-32 lg:grid-cols-2 lg:gap-96 lg:pt-64">
        <div className="flex flex-col items-start gap-24">
          {loading ? (
            <Skeleton className="h-[56px] w-[240px]" />
          ) : sponsor ? (
            <div className="flex items-center gap-12">
              <Avatar initials={sponsor.firstName.slice(0, 2).toUpperCase()} size="l" />
              <Badge tone="brand">{t("invite.badge", { name: sponsor.firstName })}</Badge>
            </div>
          ) : (
            <Badge tone="warning">{t("invite.missing")}</Badge>
          )}
          <h1 className="font-display text-heading-h1 text-primary lg:text-display-l">
            {sponsor ? t("invite.title", { name: sponsor.firstName }) : t("invite.titleAlone")}
          </h1>
          <p className="text-body-l text-secondary">{t("invite.text")}</p>
          {!loading && !sponsor ? (
            <p className="text-body-s text-secondary">{t("invite.missingText")} <Link to="/" className="text-brand underline-offset-4 hover:underline">{t("invite.home")}</Link></p>
          ) : null}
          {sponsor ? (
            <ul className="flex flex-col gap-12">
              {[t("invite.b1", { name: sponsor.firstName }), t("invite.b2"), t("invite.b3")].map((b) => (
                <li key={b} className="flex items-center gap-12 text-body-m text-primary">
                  <span className="flex size-24 shrink-0 items-center justify-center rounded-full bg-eco-subtle text-eco" aria-hidden="true"><Check size={16} /></span>
                  {b}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="flex flex-col gap-24 rounded-xl bg-surface p-24 shadow-elevation-2 md:p-40">
          {done ? (
            <WaitlistSuccess result={done.result} phone={done.phone} />
          ) : loading ? (
            <div className="flex flex-col gap-20"><Skeleton className="h-32 w-[200px]" /><Skeleton className="h-48 w-full" /><Skeleton className="h-48 w-full" /><Skeleton className="h-48 w-full" /></div>
          ) : (
            <>
              <div className="flex flex-col items-start gap-16">
                <Eyebrow tone="brand">{sponsor ? t("invite.eyebrow") : t("common.pilot")}</Eyebrow>
                <h2 className="font-display text-heading-h3 text-primary">{t("invite.formTitle")}</h2>
              </div>
              <WaitlistForm referralCode={sponsor?.referralCode} sponsorFirstName={sponsor?.firstName} onSuccess={(result, values) => setDone({ result, phone: values.phone })} />
            </>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
