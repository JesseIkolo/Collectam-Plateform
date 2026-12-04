import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Avatar, Badge, Button, Checkbox, cn, Dialog, EmptyState, FilterBar, FilterChip, RadioGroup, Skeleton, Textarea, type BadgeTone } from "@collectam/ui";
import { Shell } from "../components/Shell";
import { api, type CollectorDossier, type DocumentKind, type DossierDecision, type DossierStatus } from "../lib/api";
import { useAuth } from "../lib/auth";
import { formatPhone } from "../lib/phone";
import { ago } from "../lib/time";

// La file où l'équipe a quelque chose à décider vient en premier.
const QUEUES: DossierStatus[] = ["envoye", "a_completer", "valide", "rejete"];
const STATUS_TONE: Record<DossierStatus, BadgeTone> = { envoye: "warning", a_completer: "info", valide: "success", rejete: "danger" };
const KINDS: DocumentKind[] = ["idFront", "idBack", "portrait", "vehicle"];

// Motif lu par le collecteur dans l'application : rédigé pour lui, en français (langue du pilote),
// quelle que soit la langue dans laquelle l'équipe utilise la console.
const REJECT_TEXT = {
  identity: "La pièce d’identité ne correspond pas au titulaire du compte.",
  missing: "Les documents demandés n’ont pas été fournis ou restent illisibles.",
  zone: "Votre zone d’activité est hors de la zone couverte par le pilote.",
} as const;
type RejectPreset = keyof typeof REJECT_TEXT;
const REJECT_REASONS: (RejectPreset | "other")[] = ["identity", "missing", "zone", "other"];

type Choice = DossierDecision["decision"];
/** Statut d'un dossier une fois la décision prise. */
type Outcome = Exclude<DossierStatus, "envoye">;
const CHOICES: Choice[] = ["approve", "request", "reject"];

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
// « Hervé  NKOTTO » et « herve nkotto » désignent la même personne.
const sameName = (a: string, b: string) => {
  const flat = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  return flat(a) === flat(b);
};

/** Figma : R1 · Files de modération (file KYC) et R2 · Examen d'un dossier KYC (flow 13). */
export default function Dossiers() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { user } = useAuth();
  const [status, setStatus] = useState<DossierStatus>("envoye");
  // undefined : chargement ; null : l'API n'a pas répondu.
  const [dossiers, setDossiers] = useState<CollectorDossier[] | null | undefined>(undefined);
  const [counts, setCounts] = useState<Record<DossierStatus, number> | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  const load = useCallback(() => {
    let active = true;
    setDossiers(undefined);
    api.dossiers(status)
      .then((r) => {
        if (!active) return;
        setDossiers(r.dossiers);
        setCounts(r.counts);
        setSelectedId(r.dossiers[0]?.id ?? null);
      })
      .catch(() => { if (active) setDossiers(null); });
    return () => { active = false; };
  }, [status]);
  useEffect(load, [load]);

  // La décision est enregistrée : le dossier quitte la file, et on passe au suivant.
  const decided = (dossier: CollectorDossier, next: Outcome) => {
    const index = dossiers?.findIndex((d) => d.id === dossier.id) ?? -1;
    const rest = (dossiers ?? []).filter((d) => d.id !== dossier.id);
    setDossiers(rest);
    setSelectedId(rest[Math.min(Math.max(index, 0), rest.length - 1)]?.id ?? null);
    setCounts((c) => (c ? { ...c, [dossier.status]: Math.max(0, c[dossier.status] - 1), [next]: c[next] + 1 } : c));
    setNotice(t(`dossiers.doneNotice.${next}`));
  };

  if (!user) return null;
  const selected = dossiers?.find((d) => d.id === selectedId) ?? null;
  const filters = QUEUES.map((q) => {
    const count = counts?.[q] ?? null;
    return { value: q, label: count === null ? t(`dossiers.queueName.${q}`) : `${t(`dossiers.queueName.${q}`)} · ${count.toLocaleString(lang)}` };
  });
  const nameOf = (d: CollectorDossier) => d.collector?.name ?? t("dossiers.deleted");

  return (
    <Shell user={user}>
      <div className="flex flex-col gap-4">
        <p className="text-caption text-secondary">{t("dossiers.crumb")}</p>
        <h1 className="font-display text-heading-h2 text-primary">{t("dossiers.title")}</h1>
      </div>
      <FilterBar label={t("dossiers.filter")} options={filters} value={status} onValueChange={(s) => { setNotice(""); setStatus(s); }} />
      <p role="status" className={cn("text-body-s text-success", !notice && "sr-only")}>{notice}</p>

      <div className="grid items-start gap-24 xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
        <section aria-label={t("dossiers.queue")} className="overflow-hidden rounded-lg border border-default bg-surface">
          {dossiers === undefined ? (
            <div className="flex flex-col gap-16 p-16" role="status" aria-label={t("dossiers.loading")}>
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[56px] w-full" />)}
            </div>
          ) : dossiers === null ? (
            <EmptyState title={t("dossiers.error")} action={<Button variant="secondary" onClick={() => { load(); }}>{t("dossiers.retry")}</Button>} />
          ) : dossiers.length === 0 ? (
            <EmptyState title={t("dossiers.emptyTitle")} text={t(status === "envoye" ? "dossiers.emptyQueue" : "dossiers.emptyOther")} />
          ) : (
            <ul className="flex flex-col">
              {dossiers.map((d) => {
                const current = d.id === selectedId;
                return (
                  <li key={d.id} className="border-b border-default last:border-b-0">
                    <button type="button" onClick={() => { setNotice(""); setSelectedId(d.id); }} aria-current={current ? "true" : undefined} className={cn("ct-state ct-focus flex w-full items-center gap-16 p-16 text-left", current && "bg-brand-subtle")}>
                      <Avatar initials={initialsOf(nameOf(d))} />
                      <span className="flex min-w-0 flex-1 flex-col gap-4">
                        <span className="truncate text-label-l text-primary">{nameOf(d)}</span>
                        <span className="truncate text-caption text-secondary">
                          {[d.collector?.quartier, d.vehicleType ? t(`dossiers.vehicle.${d.vehicleType}`) : null, d.submittedAt ? t("dossiers.submitted", { ago: ago(d.submittedAt, lang) }) : null].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {selected ? (
          <DossierDetail key={selected.id} dossier={selected} name={nameOf(selected)} onDecided={decided} />
        ) : dossiers && dossiers.length > 0 ? (
          <p className="rounded-lg border border-default bg-surface p-24 text-body-s text-secondary">{t("dossiers.select")}</p>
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

interface Zoom { src: string; title: string }

/** Une pièce du dossier. La photo est privée : elle se lit avec la session, jamais par une adresse publique. */
function Piece({ id, kind, redo, onZoom }: { id: string; kind: DocumentKind; redo: boolean; onZoom: (zoom: Zoom) => void }) {
  const { t } = useTranslation();
  const label = t(`dossiers.doc.${kind}`);
  // undefined : chargement ; null : la photo n'a pas pu être lue.
  const [src, setSrc] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    let made: string | null = null;
    api.dossierDocument(id, kind)
      .then((blob) => {
        if (!active) return;
        made = URL.createObjectURL(blob);
        setSrc(made);
      })
      .catch(() => { if (active) setSrc(null); });
    return () => {
      active = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id, kind]);

  return (
    <li>
      <figure className="flex flex-col gap-8 rounded-md bg-subtle p-12">
        {src === undefined ? (
          <Skeleton className="h-[140px] w-full rounded-md" />
        ) : src === null ? (
          <p role="alert" className="flex h-[140px] items-center justify-center rounded-md bg-surface p-12 text-center text-caption text-danger">{t("dossiers.pieceError")}</p>
        ) : (
          <button type="button" onClick={() => onZoom({ src, title: label })} aria-label={t("dossiers.zoom", { label })} className="ct-focus block w-full overflow-hidden rounded-md bg-surface">
            <img src={src} alt={label} className="h-[140px] w-full object-cover" />
          </button>
        )}
        <figcaption className="flex items-center justify-between gap-8 text-body-s text-primary">
          {label}
          {redo ? <Badge tone="danger">{t("dossiers.redo")}</Badge> : null}
        </figcaption>
      </figure>
    </li>
  );
}

function DossierDetail({ dossier, name, onDecided }: { dossier: CollectorDossier; name: string; onDecided: (dossier: CollectorDossier, next: Outcome) => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [zoomed, setZoomed] = useState<Zoom | null>(null);
  const { collector, momo } = dossier;

  // Contrôles que la console sait faire seule. Un écart n'est pas un refus : il demande un coup d'œil.
  const checks: { label: string; ok: boolean }[] = collector ? [
    { label: t("dossiers.check.phone"), ok: collector.phoneVerified },
    ...(momo ? [
      { label: t("dossiers.check.holder"), ok: sameName(momo.holder, collector.name) },
      { label: t("dossiers.check.number"), ok: momo.number === collector.phone },
    ] : []),
  ] : [];

  return (
    <section aria-label={t("dossiers.detail")} className="flex flex-col gap-24 rounded-lg border border-default bg-surface p-24">
      <div className="flex items-center justify-between gap-16">
        <h2 className="font-display text-heading-h4 text-primary">{name}</h2>
        <Badge tone={STATUS_TONE[dossier.status]}>{t(`dossiers.status.${dossier.status}`)}</Badge>
      </div>

      <div className="flex flex-col gap-12">
        <h3 className="text-label-l text-primary">{t("dossiers.pieces")}</h3>
        <ul className="grid grid-cols-2 gap-8">
          {KINDS.filter((kind) => dossier.documents[kind]).map((kind) => (
            <Piece key={kind} id={dossier.id} kind={kind} redo={Boolean(dossier.documents[kind]?.redo)} onZoom={setZoomed} />
          ))}
        </ul>
        <p className="text-caption text-secondary">{t("dossiers.piecesHint")}</p>
      </div>

      {checks.length ? (
        <div className="flex flex-col gap-12">
          <h3 className="text-label-l text-primary">{t("dossiers.checks")}</h3>
          <ul className="flex flex-col gap-8">
            {checks.map((c) => (
              <li key={c.label} className="flex items-center gap-12 text-body-s text-primary">
                <Badge tone={c.ok ? "success" : "warning"} className="shrink-0">{t(c.ok ? "dossiers.checkOk" : "dossiers.checkLook")}</Badge>
                {c.label}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <dl className="flex flex-col gap-12">
        {collector ? (
          <>
            <Row label={t("dossiers.field.phone")}>+237 {formatPhone(collector.phone)}</Row>
            <Row label={t("dossiers.field.quartier")}>{collector.quartier || t("dossiers.unknown")}</Row>
            <Row label={t("dossiers.field.created")}>{new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(new Date(collector.createdAt))}</Row>
          </>
        ) : null}
        {dossier.vehicleType ? <Row label={t("dossiers.field.vehicle")}>{t(`dossiers.vehicle.${dossier.vehicleType}`)}</Row> : null}
        {momo ? (
          <>
            <Row label={t("dossiers.field.momo")}>{t(`dossiers.operator.${momo.operator}`)} · +237 {formatPhone(momo.number)}</Row>
            <Row label={t("dossiers.field.holder")}>{momo.holder}</Row>
          </>
        ) : null}
        {dossier.submittedAt ? <Row label={t("dossiers.field.submitted")}>{ago(dossier.submittedAt, lang)}</Row> : null}
        {dossier.status !== "envoye" && dossier.reviewedAt ? <Row label={t("dossiers.field.reviewed")}>{ago(dossier.reviewedAt, lang)}</Row> : null}
        {dossier.status !== "envoye" && dossier.message ? <Row label={t(dossier.status === "rejete" ? "dossiers.field.reason" : "dossiers.field.message")}>{dossier.message}</Row> : null}
      </dl>

      {dossier.status === "envoye" ? <Review dossier={dossier} onDecided={onDecided} /> : null}

      <Dialog open={zoomed !== null} onOpenChange={(open) => { if (!open) setZoomed(null); }} title={zoomed?.title ?? ""} closeLabel={t("dossiers.close")}>
        {zoomed ? <img src={zoomed.src} alt={zoomed.title} className="max-h-[70dvh] w-full rounded-md object-contain" /> : null}
      </Dialog>
    </section>
  );
}

const NEXT: Record<Choice, Outcome> = { approve: "valide", request: "a_completer", reject: "rejete" };

/** Trois décisions : approuver, demander une correction (photos à refaire et message), rejeter avec un motif. */
function Review({ dossier, onDecided }: { dossier: CollectorDossier; onDecided: (dossier: CollectorDossier, next: Outcome) => void }) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [redo, setRedo] = useState<DocumentKind[]>([]);
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState<RejectPreset | "other" | null>(null);
  const [other, setOther] = useState("");
  const [error, setError] = useState<"choiceRequired" | "messageTooShort" | "reasonRequired" | "reasonTooShort" | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const build = (): DossierDecision | null => {
    if (!choice) return (setError("choiceRequired"), null);
    if (choice === "approve") return { decision: "approve" };
    if (choice === "request") {
      const text = message.trim();
      if (text.length < 5) return (setError("messageTooShort"), null);
      return { decision: "request", message: text, documents: redo };
    }
    if (!reason) return (setError("reasonRequired"), null);
    const text = reason === "other" ? other.trim() : REJECT_TEXT[reason];
    if (text.length < 5) return (setError("reasonTooShort"), null);
    return { decision: "reject", message: text };
  };

  const save = async () => {
    const decision = build();
    if (!decision) return;
    setError(null);
    setBusy(true);
    setFailed(false);
    try {
      await api.reviewDossier(dossier.id, decision);
      onDecided(dossier, NEXT[decision.decision]);
    } catch {
      // Réseau coupé, session expirée ou dossier déjà traité : rien n'a été enregistré, on le dit.
      setFailed(true);
      setBusy(false);
    }
  };

  const toggle = (kind: DocumentKind, on: boolean) => setRedo((list) => (on ? [...list.filter((k) => k !== kind), kind] : list.filter((k) => k !== kind)));

  return (
    <div className="flex flex-col gap-16">
      <h3 className="text-label-l text-primary">{t("dossiers.decision")}</h3>
      <RadioGroup label={t("dossiers.decision")} value={choice ?? ""} onValueChange={(v) => { setChoice(v as Choice); setError(null); }} options={CHOICES.map((c) => ({ value: c, label: t(`dossiers.choice.${c}`) }))} />

      {choice === "approve" ? <p className="text-caption text-secondary">{t("dossiers.approveHint")}</p> : null}

      {choice === "request" ? (
        <>
          <fieldset className="flex flex-col gap-4">
            <legend className="text-label-m text-primary">{t("dossiers.redoLabel")}</legend>
            {KINDS.filter((kind) => dossier.documents[kind]).map((kind) => (
              <Checkbox key={kind} label={t(`dossiers.doc.${kind}`)} checked={redo.includes(kind)} onCheckedChange={(on) => toggle(kind, on)} />
            ))}
          </fieldset>
          <Textarea label={t("dossiers.messageLabel")} hint={t("dossiers.messageHint")} maxLength={300} value={message} onChange={(e) => { setMessage(e.target.value); setError(null); }} />
        </>
      ) : null}

      {choice === "reject" ? (
        <>
          <div role="radiogroup" aria-label={t("dossiers.reasonLabel")} className="flex flex-wrap gap-8">
            {REJECT_REASONS.map((r) => (
              <FilterChip key={r} role="radio" selected={reason === r} onSelectedChange={() => { setReason(r); setError(null); }}>{t(`dossiers.reason.${r}`)}</FilterChip>
            ))}
          </div>
          {reason && reason !== "other" ? <p className="rounded-md bg-subtle p-12 text-body-s text-primary"><span className="block text-caption text-secondary">{t("dossiers.reasonPreview")}</span>{REJECT_TEXT[reason]}</p> : null}
          {reason === "other" ? <Textarea label={t("dossiers.reasonOther")} hint={t("dossiers.messageHint")} maxLength={300} value={other} onChange={(e) => { setOther(e.target.value); setError(null); }} /> : null}
        </>
      ) : null}

      {error ? <p role="alert" className="text-caption text-danger">{t(`dossiers.${error}`)}</p> : null}
      <div className="flex flex-wrap gap-8">
        <Button variant={choice === "reject" ? "danger" : "primary"} loading={busy} onClick={() => void save()}>{t("dossiers.save")}</Button>
      </div>
      {failed ? <p role="alert" className="text-caption text-danger">{t("dossiers.failed")}</p> : null}
    </div>
  );
}
