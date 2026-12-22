import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Avatar, Button, Eyebrow, Faq, Logo } from "@collectam/ui";
import { PhonePreview } from "./PhonePreview";
import { LanguageSwitcher } from "./SiteHeader";
import type { Profile } from "../lib/waitlist";

const container = "mx-auto w-full max-w-content px-16 md:px-32";

// En dessous de ce seuil, le nombre d'inscrits n'est pas affiché : un petit chiffre dessert la page.
const MIN_COUNT_SHOWN = 20;

/** Figma : Hero · Accueil. */
export function Hero({ count, onJoin }: { count: number | null; onJoin: (profile: Profile) => void }) {
  const { t, i18n } = useTranslation();
  return (
    <section className={`${container} grid items-center gap-48 pb-64 pt-32 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] lg:pb-96 lg:pt-48`}>
      <div className="flex flex-col items-start gap-24">
        <Eyebrow>{t("common.pilot")}</Eyebrow>
        <h1 className="font-display text-heading-h1 text-primary sm:text-display-l lg:text-display-xl">{t("hero.title")}</h1>
        <p className="max-w-xl text-body-l text-secondary">{t("hero.text")}</p>
        <div className="flex w-full flex-col gap-12 sm:w-auto sm:flex-row">
          <Button size="l" onClick={() => onJoin("menage")} icon={<ArrowRight size={20} />}>{t("common.join")}</Button>
          <Button size="l" variant="secondary" onClick={() => onJoin("collecteur")}>{t("hero.collector")}</Button>
        </div>
        <div className="flex items-center gap-12">
          <div className="flex" aria-hidden="true">
            {["MN", "IT", "CE", "JB"].map((i, index) => <Avatar key={i} initials={i} size="s" className={index ? "-ml-4 ring-2 ring-[var(--color-bg-canvas)]" : "ring-2 ring-[var(--color-bg-canvas)]"} />)}
          </div>
          <div className="flex flex-col">
            <span className="text-label-m text-primary">
              {count !== null && count >= MIN_COUNT_SHOWN ? t("hero.count", { count: count.toLocaleString(i18n.language) as unknown as number }) : t("hero.open")}
            </span>
            <span className="text-caption text-secondary">{t("hero.payment")}</span>
          </div>
        </div>
      </div>
      <PhonePreview />
    </section>
  );
}

/** Figma : W1 · Bloc Instawaste. Les points et le classement arrivent avec les récompenses. */
export function InstawasteTeaser() {
  const { t } = useTranslation();
  return (
    <section id="instawaste" className={`${container} scroll-mt-24 pb-64 lg:pb-96`}>
      <div className="grid gap-32 rounded-2xl border border-default bg-surface p-24 md:p-48 lg:grid-cols-2 lg:gap-64">
        <div className="flex flex-col items-start gap-24">
          <Eyebrow tone="brand">{t("teaser.eyebrow")}</Eyebrow>
          <h2 className="font-display text-heading-h2 text-primary">{t("teaser.title")}</h2>
          <p className="text-body-l text-secondary">{t("teaser.text")}</p>
          <Link to="/instawaste" className="ct-state ct-focus inline-flex h-[56px] items-center gap-12 rounded-full bg-brand px-24 text-label-l text-on-brand hover:bg-brand-hover">
            {t("teaser.cta")} <ArrowRight size={20} aria-hidden="true" />
          </Link>
        </div>
        <ol className="flex flex-col gap-24 self-center">
          {(["1", "2", "3"] as const).map((n) => (
            <li key={n} className="flex gap-16">
              <span aria-hidden="true" className="flex size-40 shrink-0 items-center justify-center rounded-full bg-brand-subtle font-display text-label-l text-brand">{n}</span>
              <div className="flex flex-col gap-4">
                <p className="text-label-l text-primary">{t(`teaser.s${n}Title`)}</p>
                <p className="text-body-s text-secondary">{t(`teaser.s${n}Text`)}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const FIGURES = [
  { value: "6", key: "f1" },
  { value: "5 000", key: "f2" },
  { value: "150", key: "f3" },
  { value: "−40 %", key: "f4" },
] as const;

/** Figma : Bloc chiffres clés. Ce sont des objectifs, présentés comme tels. */
export function Impact() {
  const { t } = useTranslation();
  return (
    <section id="impact" className={`${container} scroll-mt-24`}>
      <div className="flex flex-col gap-48 rounded-2xl bg-ink px-24 py-48 text-on-ink md:p-64">
        <div className="grid gap-24 lg:grid-cols-2 lg:gap-96">
          <div className="flex flex-col items-start gap-24">
            <Eyebrow tone="dark">{t("impact.eyebrow")}</Eyebrow>
            <h2 className="font-display text-heading-h2">{t("impact.title")}</h2>
          </div>
          <p className="self-end text-body-l text-on-dark-secondary">{t("impact.text")}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-24 gap-y-32 lg:grid-cols-4">
          {FIGURES.map((f) => (
            <div key={f.key} className="flex flex-col-reverse gap-8 border-t border-on-dark-subtle pt-24">
              <dt className="text-body-s text-on-dark-secondary">{t(`impact.${f.key}`)}</dt>
              <dd className="font-display text-heading-h1 text-on-ink-highlight lg:text-stat-l">{f.value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-caption text-on-dark-tertiary">{t("impact.note")}</p>
      </div>
    </section>
  );
}

const QUESTIONS = ["1", "2", "3", "4"] as const;

/** Figma : FAQ. */
export function FaqSection() {
  const { t } = useTranslation();
  const items = QUESTIONS.map((n) => ({ id: `q${n}`, question: t(`faq.q${n}`), answer: t(`faq.a${n}`) }));
  return (
    <section id="questions" className={`${container} grid scroll-mt-24 gap-32 py-64 lg:grid-cols-2 lg:gap-96 lg:py-96`}>
      <div className="flex flex-col items-start gap-24">
        <Eyebrow>{t("faq.eyebrow")}</Eyebrow>
        <h2 className="font-display text-heading-h1 text-primary lg:text-display-l">{t("faq.title")}</h2>
      </div>
      <Faq items={items} defaultOpen="q1" />
    </section>
  );
}

/** Figma : Pied de page. Seuls les liens qui mènent quelque part sont affichés. */
export function SiteFooter({ onJoin }: { onJoin?: () => void }) {
  const { t } = useTranslation();
  return (
    <footer className="bg-ink text-on-ink">
      <div className={`${container} flex flex-col gap-48 py-64`}>
        <div className="flex flex-col gap-32 md:flex-row md:items-end md:justify-between">
          <div className="flex max-w-md flex-col gap-16">
            <Logo onDark />
            <p className="text-body-s text-on-dark-secondary">{t("footer.tagline")}</p>
          </div>
          {onJoin ? <Button variant="eco" onClick={onJoin} icon={<ArrowRight size={20} />}>{t("common.join")}</Button> : null}
        </div>
        <div className="flex flex-col gap-16 border-t border-on-dark-subtle pt-24 text-caption text-on-dark-tertiary sm:flex-row sm:items-center sm:justify-between">
          <span>{t("footer.rights")}</span>
          <nav aria-label={t("nav.footer")} className="flex flex-wrap items-center gap-x-24 gap-y-8">
            <a href="/#impact" className="ct-focus rounded-xs hover:text-on-ink">{t("nav.impact")}</a>
            <a href="/#questions" className="ct-focus rounded-xs hover:text-on-ink">{t("nav.questions")}</a>
            <Link to="/instawaste" className="ct-focus rounded-xs hover:text-on-ink">{t("nav.instawaste")}</Link>
            <LanguageSwitcher onDark />
          </nav>
        </div>
      </div>
    </footer>
  );
}
