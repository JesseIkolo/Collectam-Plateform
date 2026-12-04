import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { Check, Copy, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge, Button, cn, Dialog, EmptyState, FilterBar, FilterChip, RadioCardGroup, Skeleton, Textarea, type BadgeTone } from "@collectam/ui";
import { Shell } from "../components/Shell";
import { api, DUPLICATE_SEARCH_M, fileUrl, type Decision, type ModerationReport, type NearbyReport, type Queue, type ReportStatus, type WasteType } from "../lib/api";
import { useAuth } from "../lib/auth";
import { ago } from "../lib/time";

const MapView = lazy(() => import("@collectam/map"));

// Les deux files où l'équipe a quelque chose à décider viennent en premier.
const QUEUES: Queue[] = ["en_verification", "preuves", "valide", "assigne", "nettoye", "rejete", "doublon"];
const STATUS_TONE: Record<ReportStatus, BadgeTone> = { en_verification: "warning", valide: "info", assigne: "brand", nettoye: "success", rejete: "danger", doublon: "neutral" };
// Une décision reste corrigeable tant qu'aucun collecteur n'est en route.
const DECIDABLE: ReportStatus[] = ["en_verification", "valide"];

// Motif lu par l'auteur du signalement dans l'application : rédigé pour lui, en français (langue du pilote),
// quelle que soit la langue dans laquelle l'équipe utilise la console.
const REASON_TEXT = {
  blurry: "La photo est trop floue pour reconnaître le dépôt.",
  notDump: "Ce n’est pas un dépôt sauvage.",
  outside: "Le lieu est hors de la zone couverte par le pilote.",
  cleaned: "Le dépôt a déjà été enlevé.",
  abuse: "Ce signalement ne respecte pas les règles d’utilisation.",
} as const;
type Preset = keyof typeof REASON_TEXT;
const REASONS: (Preset | "other")[] = ["blurry", "notDump", "outside", "cleaned", "abuse", "other"];

// Motif lu par le collecteur quand sa photo « après » est refusée.
const PROOF_REASON_TEXT = {
  remains: "Il reste des déchets sur la photo.",
  otherPlace: "La photo ne montre pas le même endroit que la photo d’origine.",
  blurry: "La photo est trop floue pour vérifier le nettoyage.",
} as const;
type ProofPreset = keyof typeof PROOF_REASON_TEXT;
const PROOF_REASONS: (ProofPreset | "other")[] = ["remains", "otherPlace", "blurry", "other"];

const contested = (r: ModerationReport) => r.status === "nettoye" && r.feedback?.complete === false;

const shortId = (id: string) => `#${id.slice(-6).toUpperCase()}`;

/** Figma : BO1 · Modération des signalements (flow 3). */
export default function Moderation() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { user } = useAuth();
  const [status, setStatus] = useState<Queue>("en_verification");
  // undefined : chargement ; null : l'API n'a pas répondu.
  const [reports, setReports] = useState<ModerationReport[] | null | undefined>(undefined);
  const [counts, setCounts] = useState<Record<ReportStatus, number> | null>(null);
  const [proofCount, setProofCount] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    let active = true;
    setReports(undefined);
    api.reports(status)
      .then((r) => {
        if (!active) return;
        setReports(r.reports);
        setCounts(r.counts);
        setProofCount(r.proofs ?? 0);
        setSelectedId(r.reports[0]?.id ?? null);
      })
      .catch(() => { if (active) setReports(null); });
    return () => { active = false; };
  }, [status]);
  useEffect(load, [load]);

  const typeNames = useCallback((types: WasteType[]) => types.map((x) => t(`moderation.type.${x}`)).join(" · "), [t]);
  const placeName = (quartier?: string) => quartier || t("moderation.unknownPlace");

  // Le signalement quitte la file affichée, et on passe au suivant.
  const leave = (report: ModerationReport) => {
    const index = reports?.findIndex((r) => r.id === report.id) ?? -1;
    const rest = (reports ?? []).filter((r) => r.id !== report.id);
    setReports(rest);
    setSelectedId(rest[Math.min(Math.max(index, 0), rest.length - 1)]?.id ?? null);
  };
  const move = (from: ReportStatus, to: ReportStatus) => setCounts((c) => (c ? { ...c, [from]: Math.max(0, c[from] - 1), [to]: c[to] + 1 } : c));

  // La décision est enregistrée. Un nettoyage contesté qui repasse à « validé » est une réouverture.
  const decided = (report: ModerationReport, next: Decision["status"]) => {
    leave(report);
    move(report.status, next);
    setNotice(t(report.status === "nettoye" ? "moderation.reopened" : `moderation.done.${next}`));
  };

  // Photo « après » acceptée : le dépôt est nettoyé. Refusée : la mission reste au collecteur, sans photo.
  const proofDecided = (report: ModerationReport, accepted: boolean) => {
    setProofCount((n) => (n === null ? n : Math.max(0, n - 1)));
    if (accepted) move("assigne", "nettoye");
    if (accepted || status === "preuves") leave(report);
    else setReports((list) => list?.map((r) => (r.id === report.id ? { ...r, proof: null } : r)));
    setNotice(t(accepted ? "moderation.proofAccepted" : "moderation.proofRefusedDone"));
  };

  if (!user) return null;
  const selected = reports?.find((r) => r.id === selectedId) ?? null;
  const filters = QUEUES.map((q) => {
    const count = q === "preuves" ? proofCount : counts?.[q] ?? null;
    return { value: q, label: count === null ? t(`moderation.queueName.${q}`) : `${t(`moderation.queueName.${q}`)} · ${count.toLocaleString(lang)}` };
  });

  return (
    <Shell user={user}>
      <div className="flex flex-col gap-4">
        <p className="text-caption text-secondary">{t("moderation.crumb")}</p>
        <h1 className="font-display text-heading-h2 text-primary">{t("moderation.title")}</h1>
      </div>
      <FilterBar label={t("moderation.filter")} options={filters} value={status} onValueChange={(s) => { setNotice(""); setStatus(s); }} />
      <p role="status" className={cn("text-body-s text-success", !notice && "sr-only")}>{notice}</p>

      <div className="grid items-start gap-24 xl:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
        <section aria-label={t("moderation.queue")} className="overflow-hidden rounded-lg border border-default bg-surface">
          {reports === undefined ? (
            <div className="flex flex-col gap-16 p-16" role="status" aria-label={t("moderation.loading")}>
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[56px] w-full" />)}
            </div>
          ) : reports === null ? (
            <EmptyState title={t("moderation.error")} action={<Button variant="secondary" onClick={load}>{t("moderation.retry")}</Button>} />
          ) : reports.length === 0 ? (
            <EmptyState title={t("moderation.emptyTitle")} text={t(status === "en_verification" ? "moderation.emptyQueue" : status === "preuves" ? "moderation.emptyProofs" : "moderation.emptyOther")} />
          ) : (
            <ul className="flex flex-col">
              {reports.map((r) => {
                const current = r.id === selectedId;
                return (
                  <li key={r.id} className="border-b border-default last:border-b-0">
                    <button type="button" onClick={() => { setNotice(""); setSelectedId(r.id); }} aria-current={current ? "true" : undefined} className={cn("ct-state ct-focus flex w-full items-center gap-16 p-16 text-left", current && "bg-brand-subtle")}>
                      <img src={fileUrl(r.photos[0] ?? "")} alt="" loading="lazy" className="size-48 shrink-0 rounded-md bg-subtle object-cover" />
                      <span className="flex min-w-0 flex-1 flex-col gap-4">
                        <span className="truncate text-label-l text-primary">{placeName(r.quartier)} · {typeNames(r.types)}</span>
                        <span className="truncate text-caption text-secondary">{r.reporter?.name ?? t("moderation.deleted")} · {ago(r.createdAt, lang)}</span>
                      </span>
                      {r.types.includes("dangereux") ? <Badge tone="danger">{t("moderation.danger")}</Badge> : null}
                      {r.proof ? <Badge tone="warning">{t("moderation.proofBadge")}</Badge> : null}
                      {contested(r) ? <Badge tone="danger">{t("moderation.contested")}</Badge> : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {selected ? (
          <ReportDetail key={selected.id} report={selected} title={`${placeName(selected.quartier)} · ${shortId(selected.id)}`} typeNames={typeNames} onDecided={decided} onProofDecided={proofDecided} />
        ) : reports && reports.length > 0 ? (
          <p className="rounded-lg border border-default bg-surface p-24 text-body-s text-secondary">{t("moderation.select")}</p>
        ) : null}
      </div>
    </Shell>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-24">
      <dt className="shrink-0 text-body-s text-secondary">{label}</dt>
      <dd className="min-w-0 break-words text-right text-body-s text-primary">{children}</dd>
    </div>
  );
}

interface DetailProps {
  report: ModerationReport;
  title: string;
  typeNames: (types: WasteType[]) => string;
  onDecided: (report: ModerationReport, status: Decision["status"]) => void;
  onProofDecided: (report: ModerationReport, accepted: boolean) => void;
}

interface Zoom { src: string; title: string; alt: string }

function ReportDetail({ report, title, typeNames, onDecided, onProofDecided }: DetailProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [zoomed, setZoomed] = useState<Zoom | null>(null);
  const [mode, setMode] = useState<"reject" | "duplicate" | null>(null);
  const [reason, setReason] = useState<Preset | "other" | null>(null);
  const [other, setOther] = useState("");
  const [reasonError, setReasonError] = useState<"reasonRequired" | "reasonTooShort" | null>(null);
  // undefined : recherche en cours.
  const [candidates, setCandidates] = useState<NearbyReport[] | undefined>(undefined);
  const [original, setOriginal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const send = async (decision: Decision) => {
    setBusy(true);
    setFailed(false);
    try {
      await api.review(report.id, decision);
      onDecided(report, decision.status);
    } catch {
      // Réseau coupé, session expirée ou signalement déjà traité : rien n'a été enregistré, on le dit.
      setFailed(true);
      setBusy(false);
    }
  };

  const reject = () => {
    if (!reason) return setReasonError("reasonRequired");
    const text = reason === "other" ? other.trim() : REASON_TEXT[reason];
    if (text.length < 5) return setReasonError("reasonTooShort");
    setReasonError(null);
    return send({ status: "rejete", reason: text });
  };

  const searchOriginal = () => {
    setMode("duplicate");
    setCandidates(undefined);
    setOriginal(null);
    api.nearbyReports(report.lat, report.lng)
      .then((r) => setCandidates(r.reports.filter((c) => c.id !== report.id)))
      .catch(() => setCandidates([]));
  };

  const decidable = DECIDABLE.includes(report.status);
  // Photo « après » : à vérifier (preuve en attente) ou déjà acceptée (dépôt nettoyé).
  const after = report.proof?.photo ?? report.cleaned?.photo ?? null;
  const profile = report.reporter?.profile && ["menage", "entreprise", "collecteur"].includes(report.reporter.profile) ? report.reporter.profile : "autre";

  return (
    <section aria-label={t("moderation.detail")} className="flex flex-col gap-24 rounded-lg border border-default bg-surface p-24">
      <div className="flex items-center justify-between gap-16">
        <h2 className="font-display text-heading-h4 text-primary">{title}</h2>
        <Badge tone={STATUS_TONE[report.status]}>{t(`moderation.status.${report.status}`)}</Badge>
      </div>

      {after ? (
        <div className="flex flex-col gap-16 rounded-md bg-subtle p-16">
          <h3 className="text-label-l text-primary">{t(report.proof ? "moderation.proofTitle" : "moderation.cleanedTitle")}</h3>
          <div className="grid grid-cols-2 gap-8">
            {([["before", report.photos[0] ?? ""], ["after", after]] as const).map(([which, src]) => (
              <figure key={which} className="flex flex-col gap-4">
                <button type="button" onClick={() => setZoomed({ src, title: t(`moderation.${which}`), alt: t(`moderation.${which}Alt`) })} aria-label={t("moderation.zoom", { which: t(`moderation.${which}`) })} className="ct-focus block w-full overflow-hidden rounded-md bg-surface">
                  <img src={fileUrl(src)} alt={t(`moderation.${which}Alt`)} className="h-[180px] w-full object-cover" />
                </button>
                <figcaption className="text-caption text-secondary">{t(`moderation.${which}`)}</figcaption>
              </figure>
            ))}
          </div>
          <dl className="flex flex-col gap-12">
            {report.collector ? <Row label={t("moderation.field.collector")}>{report.collector.name}</Row> : null}
            {report.proof ? (
              <>
                <Row label={t("moderation.field.proofPosition")}>{t("moderation.proofDistance", { distance: report.proof.distance, accuracy: report.proof.accuracy })}</Row>
                <Row label={t("moderation.field.proofSent")}>{ago(report.proof.at, lang)}</Row>
              </>
            ) : null}
            {report.cleaned ? <Row label={t("moderation.field.cleanedAt")}>{ago(report.cleaned.at, lang)}</Row> : null}
            {report.feedback ? <Row label={t("moderation.field.feedback")}>{t(report.feedback.complete ? "moderation.feedbackComplete" : "moderation.feedbackIncomplete")}</Row> : null}
          </dl>
          {report.proof ? <ProofReview report={report} onDone={(accepted) => onProofDecided(report, accepted)} /> : null}
          {contested(report) ? (
            <div className="flex flex-col items-start gap-8">
              <Button variant="secondary" loading={busy} onClick={() => send({ status: "valide" })}>{t("moderation.reopen")}</Button>
              <p className="text-caption text-secondary">{t("moderation.reopenHint")}</p>
              {failed ? <p role="alert" className="text-caption text-danger">{t("moderation.failed")}</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <ul aria-label={t("moderation.photos")} className={cn("grid gap-8", report.photos.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
        {report.photos.map((photo, i) => (
          <li key={photo}>
            <button type="button" onClick={() => setZoomed({ src: photo, title: t("moderation.photoTitle", { n: i + 1, total: report.photos.length }), alt: t("moderation.photoAlt", { n: i + 1, total: report.photos.length }) })} aria-label={t("moderation.photoOpen", { n: i + 1, total: report.photos.length })} className="ct-focus block w-full overflow-hidden rounded-md bg-subtle">
              <img src={fileUrl(photo)} alt={t("moderation.photoAlt", { n: i + 1, total: report.photos.length })} className="h-[160px] w-full object-cover" />
            </button>
          </li>
        ))}
      </ul>

      <dl className="flex flex-col gap-12">
        <Row label={t("moderation.field.position")}>
          {[report.accuracy > 0 ? t("moderation.gps", { accuracy: report.accuracy }) : t("moderation.manual"), report.landmark].filter(Boolean).join(" · ")}
        </Row>
        <Row label={t("moderation.field.types")}>{typeNames(report.types)} · {t(`moderation.volume.${report.volume}`)}</Row>
        {report.place ? <Row label={t("moderation.field.place")}>{t(`moderation.place.${report.place}`)}</Row> : null}
        {report.hazard ? <Row label={t("moderation.field.hazard")}>{t(`moderation.hazard.${report.hazard}`)}</Row> : null}
        {report.comment ? <Row label={t("moderation.field.comment")}>{report.comment}</Row> : null}
        <Row label={t("moderation.field.reporter")}>
          {report.reporter ? (
            <>
              {t(`moderation.profile.${profile}`)} · {report.reporter.name}
              <span className="block text-caption text-secondary">{t("moderation.history", { total: report.reporter.total, validated: report.reporter.validated })}</span>
            </>
          ) : t("moderation.deleted")}
        </Row>
        <Row label={t("moderation.field.confirmations")}>{report.confirmations > 0 ? t("moderation.confirmations", { count: report.confirmations }) : t("moderation.noConfirmation")}</Row>
        <Row label={t("moderation.field.sent")}>{ago(report.createdAt, lang)}</Row>
        {report.rejectionReason ? <Row label={t("moderation.field.reason")}>{report.rejectionReason}</Row> : null}
      </dl>

      {decidable ? (
        <div className="flex flex-col gap-16">
          <h3 className="text-label-l text-primary">{t(report.status === "valide" ? "moderation.correct" : "moderation.decision")}</h3>
          {mode === null ? (
            <>
              <div className="flex flex-wrap gap-8">
                {report.status === "en_verification" ? <Button variant="eco" loading={busy} onClick={() => send({ status: "valide" })} icon={<Check size={20} />}>{t("moderation.approve")}</Button> : null}
                <Button variant="secondary" disabled={busy} onClick={searchOriginal} icon={<Copy size={20} />}>{t("moderation.duplicate")}</Button>
                <Button variant="danger" disabled={busy} onClick={() => setMode("reject")} icon={<X size={20} />}>{t("moderation.reject")}</Button>
              </div>
              {report.status === "en_verification" ? <p className="text-caption text-secondary">{t("moderation.approveHint")}</p> : null}
            </>
          ) : mode === "reject" ? (
            <>
              <div role="radiogroup" aria-label={t("moderation.reasonLabel")} className="flex flex-wrap gap-8">
                {REASONS.map((r) => (
                  <FilterChip key={r} role="radio" selected={reason === r} onSelectedChange={() => { setReason(r); setReasonError(null); }}>{t(`moderation.reason.${r}`)}</FilterChip>
                ))}
              </div>
              {reason && reason !== "other" ? <p className="rounded-md bg-subtle p-12 text-body-s text-primary"><span className="block text-caption text-secondary">{t("moderation.reasonPreview")}</span>{REASON_TEXT[reason]}</p> : null}
              {reason === "other" ? <Textarea label={t("moderation.reasonOther")} hint={t("moderation.reasonOtherHint")} maxLength={200} value={other} onChange={(e) => { setOther(e.target.value); setReasonError(null); }} /> : null}
              {reasonError ? <p role="alert" className="text-caption text-danger">{t(`moderation.${reasonError}`)}</p> : null}
              <div className="flex flex-wrap gap-8">
                <Button variant="danger" loading={busy} onClick={reject}>{t("moderation.confirmReject")}</Button>
                <Button variant="ghost" disabled={busy} onClick={() => setMode(null)}>{t("moderation.cancel")}</Button>
              </div>
            </>
          ) : (
            <>
              {candidates === undefined ? (
                <p role="status" className="text-body-s text-secondary">{t("moderation.duplicateLoading")}</p>
              ) : candidates.length === 0 ? (
                <p role="status" className="text-body-s text-secondary">{t("moderation.duplicateNone", { radius: DUPLICATE_SEARCH_M })}</p>
              ) : (
                <RadioCardGroup
                  label={t("moderation.duplicateLabel")}
                  value={original}
                  onValueChange={setOriginal}
                  options={candidates.map((c) => ({
                    value: c.id,
                    title: `${c.quartier || t("moderation.unknownPlace")} · ${typeNames(c.types)} · ${shortId(c.id)}`,
                    description: t("moderation.duplicateItem", { distance: c.distance, ago: ago(c.createdAt, lang), status: t(`moderation.status.${c.status}`) }),
                  }))}
                />
              )}
              <div className="flex flex-wrap gap-8">
                {candidates && candidates.length > 0 ? <Button loading={busy} disabled={!original} onClick={() => original && send({ status: "doublon", duplicateOf: original })}>{t("moderation.confirmDuplicate")}</Button> : null}
                <Button variant="ghost" disabled={busy} onClick={() => setMode(null)}>{t("moderation.cancel")}</Button>
              </div>
            </>
          )}
          {failed ? <p role="alert" className="text-caption text-danger">{t("moderation.failed")}</p> : null}
        </div>
      ) : null}

      {/* Après la décision : les boutons restent visibles sans défiler sur un écran de portable. */}
      <Suspense fallback={<Skeleton className="h-[200px] w-full rounded-md" />}>
        <MapView center={report} zoom={16} position={report} label={t("moderation.mapLabel")} className="h-[200px] w-full rounded-md border border-default" />
      </Suspense>

      <Dialog open={zoomed !== null} onOpenChange={(open) => { if (!open) setZoomed(null); }} title={zoomed?.title ?? ""} closeLabel={t("moderation.close")}>
        {zoomed ? <img src={fileUrl(zoomed.src)} alt={zoomed.alt} className="max-h-[70dvh] w-full rounded-md object-contain" /> : null}
      </Dialog>
    </section>
  );
}

/** Vérification de la photo « après » : accepter, ou refuser avec un motif que le collecteur lira. */
function ProofReview({ report, onDone }: { report: ModerationReport; onDone: (accepted: boolean) => void }) {
  const { t } = useTranslation();
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState<ProofPreset | "other" | null>(null);
  const [other, setOther] = useState("");
  const [reasonError, setReasonError] = useState<"reasonRequired" | "reasonTooShort" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const send = async (accepted: boolean, text = "") => {
    setBusy(true);
    setFailed(false);
    try {
      await api.reviewProof(report.id, accepted ? { decision: "accept" } : { decision: "refuse", reason: text });
      onDone(accepted);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const refuse = () => {
    if (!reason) return setReasonError("reasonRequired");
    const text = reason === "other" ? other.trim() : PROOF_REASON_TEXT[reason];
    if (text.length < 5) return setReasonError("reasonTooShort");
    setReasonError(null);
    return send(false, text);
  };

  return (
    <div className="flex flex-col gap-16">
      <h4 className="text-label-l text-primary">{t("moderation.proofDecision")}</h4>
      {refusing ? (
        <>
          <div role="radiogroup" aria-label={t("moderation.proofReasonLabel")} className="flex flex-wrap gap-8">
            {PROOF_REASONS.map((r) => (
              <FilterChip key={r} role="radio" selected={reason === r} onSelectedChange={() => { setReason(r); setReasonError(null); }}>{t(`moderation.proofReason.${r}`)}</FilterChip>
            ))}
          </div>
          {reason && reason !== "other" ? <p className="rounded-md bg-surface p-12 text-body-s text-primary"><span className="block text-caption text-secondary">{t("moderation.proofReasonPreview")}</span>{PROOF_REASON_TEXT[reason]}</p> : null}
          {reason === "other" ? <Textarea label={t("moderation.reasonOther")} hint={t("moderation.proofReasonOtherHint")} maxLength={200} value={other} onChange={(e) => { setOther(e.target.value); setReasonError(null); }} /> : null}
          {reasonError ? <p role="alert" className="text-caption text-danger">{t(`moderation.${reasonError}`)}</p> : null}
          <div className="flex flex-wrap gap-8">
            <Button variant="danger" loading={busy} onClick={refuse}>{t("moderation.confirmProofRefuse")}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => setRefusing(false)}>{t("moderation.cancel")}</Button>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-8">
            <Button variant="eco" loading={busy} onClick={() => send(true)} icon={<Check size={20} />}>{t("moderation.proofAccept")}</Button>
            <Button variant="danger" disabled={busy} onClick={() => setRefusing(true)} icon={<X size={20} />}>{t("moderation.proofRefuse")}</Button>
          </div>
          <p className="text-caption text-secondary">{t("moderation.proofAcceptHint")}</p>
        </>
      )}
      {failed ? <p role="alert" className="text-caption text-danger">{t("moderation.failed")}</p> : null}
    </div>
  );
}
