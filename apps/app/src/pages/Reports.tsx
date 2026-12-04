import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { Badge, Button, EmptyState, Skeleton, type BadgeTone } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import { api, fileUrl, type Report, type ReportStatus } from "../lib/api";
import { lowerFirst } from "../lib/text";
import { relative } from "./ReportWizard";

const TONES: Record<ReportStatus, BadgeTone> = { en_verification: "warning", valide: "info", assigne: "brand", nettoye: "success", rejete: "danger", doublon: "neutral" };

/** Figma : S7 · Mes signalements. */
export default function Reports() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api.myReports().then((r) => { if (active) setReports(r.reports); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  const when = (iso: string) => new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" }).format(...relative(iso));

  return (
    <Screen back="/accueil" footer={<Button size="l" fullWidth onClick={() => navigate("/signaler")}>{t("home.report")}</Button>}>
      <ScreenTitle title={t("reports.title")} />
      {failed ? <p role="alert" className="rounded-md bg-danger-subtle p-16 text-body-s text-danger">{t("errors.network")}</p> : null}
      {!reports && !failed ? <div className="flex flex-col gap-12"><Skeleton className="h-[88px] w-full rounded-lg" /><Skeleton className="h-[88px] w-full rounded-lg" /></div> : null}
      {reports && !reports.length ? <EmptyState title={t("reports.empty")} text={t("reports.emptyText")} /> : null}
      {reports?.length ? (
        <ul className="flex flex-col gap-12">
          {reports.map((r) => (
            <li key={r.id} className="flex gap-12 rounded-lg border border-default bg-surface p-12">
              {r.photos[0] ? <img src={fileUrl(r.photos[0])} alt="" loading="lazy" className="size-[64px] shrink-0 rounded-sm bg-subtle object-cover" /> : null}
              <div className="flex min-w-0 flex-1 flex-col gap-4">
                <span className="text-label-l text-primary">{r.quartier ?? t("reports.unknownPlace")} · {r.types.map((x) => lowerFirst(t(`report.type.${x}`))).join(", ")}</span>
                <span className="text-caption text-secondary">{when(r.createdAt)}</span>
                {r.status === "rejete" && r.rejectionReason ? <span className="text-caption text-danger">{r.rejectionReason}</span> : null}
                {r.status === "doublon" ? <span className="text-caption text-secondary">{t("reports.duplicateNote")}</span> : null}
                <Badge tone={TONES[r.status]} className="self-start">{t(`report.status.${r.status}`)}</Badge>
                {r.cleaned ? <Link to={`/signalements/${r.id}`} className="ct-focus self-start rounded-sm text-label-m text-brand underline">{t("reports.seeCleaned")}</Link> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </Screen>
  );
}
