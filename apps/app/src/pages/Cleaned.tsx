import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useParams } from "react-router-dom";
import { Badge, FilterChip, Skeleton } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import { api, fileUrl, type Report } from "../lib/api";
import { lowerFirst } from "../lib/text";

/** Figma : S8 · Dépôt nettoyé. Sans les points ni le partage, qui demandent des photos floutées. */
export default function Cleaned() {
  const { t, i18n } = useTranslation();
  const { id = "" } = useParams();
  // undefined : chargement ; null : introuvable.
  const [report, setReport] = useState<Report | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api.report(id).then((r) => { if (active) setReport(r.report); }).catch(() => { if (active) setReport(null); });
    return () => { active = false; };
  }, [id]);

  if (report === null || (report && !report.cleaned)) return <Navigate to="/signalements" replace />;

  const answer = async (complete: boolean) => {
    if (!report || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      setReport((await api.reportFeedback(report.id, complete)).report);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const cleaned = report?.cleaned;
  const date = cleaned ? new Intl.DateTimeFormat(i18n.language, { dateStyle: "long", timeStyle: "short" }).format(new Date(cleaned.at)) : "";
  const title = report ? `${report.quartier ?? t("reports.unknownPlace")} · ${report.types.map((x) => lowerFirst(t(`report.type.${x}`))).join(", ")}` : t("cleaned.badge");
  const picture = "aspect-[4/5] w-full rounded-lg bg-subtle object-cover";

  return (
    <Screen back="/signalements">
      <ScreenTitle title={title} />
      {!report || !cleaned ? (
        <Skeleton className="h-[240px] w-full rounded-lg" />
      ) : (
        <>
          <Badge tone="success" className="self-start">{t("cleaned.badge")}</Badge>
          <div className="grid grid-cols-2 gap-12">
            <figure className="flex flex-col gap-8">
              <img src={fileUrl(report.photos[0] ?? "")} alt={t("cleaned.beforeAlt")} className={picture} />
              <figcaption className="text-label-m text-secondary">{t("cleaned.before")}</figcaption>
            </figure>
            <figure className="flex flex-col gap-8">
              <img src={fileUrl(cleaned.photo)} alt={t("cleaned.afterAlt")} className={picture} />
              <figcaption className="text-label-m text-secondary">{t("cleaned.after")}</figcaption>
            </figure>
          </div>
          <p className="text-body-l text-primary">{cleaned.by ? t("cleaned.by", { name: cleaned.by, date }) : t("cleaned.anonymous", { date })}</p>

          <div className="flex flex-col gap-12">
            <h2 id="cleaned-question" className="text-label-l text-primary">{t("cleaned.question")}</h2>
            <div role="radiogroup" aria-labelledby="cleaned-question" className="flex flex-wrap gap-8">
              <FilterChip role="radio" selected={report.feedback?.complete === true} onSelectedChange={() => void answer(true)}>{t("cleaned.yes")}</FilterChip>
              <FilterChip role="radio" selected={report.feedback?.complete === false} onSelectedChange={() => void answer(false)}>{t("cleaned.no")}</FilterChip>
            </div>
            {report.feedback ? <p role="status" className="text-body-s text-secondary">{t(report.feedback.complete ? "cleaned.thanksYes" : "cleaned.thanksNo")}</p> : null}
            {failed ? <p role="alert" className="text-caption text-danger">{t("errors.network")}</p> : null}
          </div>
        </>
      )}
    </Screen>
  );
}
