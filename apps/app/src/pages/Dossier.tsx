import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, Check, CreditCard, Map as MapIcon, ShieldCheck, Smartphone, Truck, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Badge, BottomSheet, Button, PhoneField, RadioCardGroup, Skeleton, Spinner, TextField, type BadgeTone } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import { api, ApiError, type DocumentKind, type Dossier, type MomoOperator, type VehicleType } from "../lib/api";
import { useAuth } from "../lib/auth";
import { compressPhoto, DOCUMENT_PHOTO } from "../lib/image";
import { formatPhone, isValidPhone, toE164 } from "../lib/phone";

type Item = "identity" | "portrait" | "vehicle" | "momo";
type ItemState = "done" | "todo" | "redo";

const ITEMS: { key: Item; icon: typeof Camera; photos: DocumentKind[] }[] = [
  { key: "identity", icon: CreditCard, photos: ["idFront", "idBack"] },
  { key: "portrait", icon: Camera, photos: ["portrait"] },
  { key: "vehicle", icon: Truck, photos: ["vehicle"] },
  { key: "momo", icon: Smartphone, photos: [] },
];
const VEHICLES: VehicleType[] = ["pousse_pousse", "tricycle", "camion"];
const OPERATORS: MomoOperator[] = ["mtn", "orange"];
const TONE: Record<ItemState, BadgeTone> = { done: "success", todo: "warning", redo: "danger" };

const cta = "ct-state ct-focus inline-flex h-[48px] w-full items-center justify-center gap-8 rounded-full bg-brand px-20 text-label-l text-on-brand";

/** Où en est chacun des quatre éléments du dossier. Une photo à refaire l'emporte sur le reste. */
function stateOf(dossier: Dossier, { key, photos }: (typeof ITEMS)[number]): ItemState {
  if (photos.some((kind) => dossier.documents[kind]?.redo)) return "redo";
  const complete = photos.every((kind) => dossier.documents[kind]);
  if (key === "vehicle") return complete && dossier.vehicleType ? "done" : "todo";
  if (key === "momo") return dossier.momo ? "done" : "todo";
  return complete ? "done" : "todo";
}

/** Figma : A7 · Documents collecteur et A8 · Dossier en vérification. */
export default function DossierPage() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role !== "collector") return <Navigate to="/accueil" replace />;
  return <DossierFlow />;
}

function DossierFlow() {
  const { t } = useTranslation();
  const { user, setUser } = useAuth();
  // undefined : chargement ; null : l'API n'a pas répondu.
  const [dossier, setDossier] = useState<Dossier | null | undefined>(undefined);

  const load = useCallback(() => {
    let active = true;
    setDossier(undefined);
    api.dossier().then((r) => { if (active) setDossier(r.dossier); }).catch(() => { if (active) setDossier(null); });
    return () => { active = false; };
  }, []);
  useEffect(load, [load]);

  // Dossier validé depuis la dernière visite : la session l'apprend, et les missions s'ouvrent.
  const status = dossier?.status;
  const verified = user?.collectorVerified;
  useEffect(() => {
    if (status === "valide" && verified === false) void api.me().then((r) => setUser(r.user)).catch(() => {});
  }, [status, verified, setUser]);

  if (dossier === undefined) {
    return (
      <Screen back="/accueil">
        <div className="flex flex-col gap-12" role="status" aria-label={t("dossier.loading")}>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[80px] w-full rounded-lg" />)}
        </div>
      </Screen>
    );
  }
  if (dossier === null) {
    return (
      <Screen back="/accueil">
        <ScreenTitle title={t("dossier.title")} />
        <div className="flex flex-col items-start gap-12">
          <p role="alert" className="text-body-s text-danger">{t("dossier.error")}</p>
          <Button variant="secondary" onClick={() => { load(); }}>{t("dossier.retry")}</Button>
        </div>
      </Screen>
    );
  }
  if (dossier.status === "envoye") return <Sent dossier={dossier} />;
  if (dossier.status === "valide") return <Outcome approved />;
  if (dossier.status === "rejete") return <Outcome approved={false} message={dossier.message} />;
  return <Documents dossier={dossier} onChange={setDossier} />;
}

/** A7 : les quatre éléments à fournir. Chacun s'ouvre dans une feuille, et s'enregistre dès qu'il est saisi. */
function Documents({ dossier, onChange }: { dossier: Dossier; onChange: (dossier: Dossier) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // L'élément reste connu pendant la fermeture de la feuille, pour que son titre ne disparaisse pas.
  const [item, setItem] = useState<Item>("identity");
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const states = ITEMS.map((entry) => ({ ...entry, state: stateOf(dossier, entry) }));
  const pending = states.filter((s) => s.state !== "done");

  const send = async () => {
    setSending(true);
    setError("");
    try {
      onChange((await api.dossierSubmit()).dossier);
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      // Le serveur n'est plus d'accord avec l'écran : on relit le dossier.
      if (reason === "locked" || reason === "incomplete") await api.dossier().then((r) => onChange(r.dossier)).catch(() => {});
      setError(t(reason === "network" ? "errors.network" : reason === "incomplete" ? "dossier.incomplete" : "errors.generic"));
      setSending(false);
    }
  };

  return (
    <Screen
      back="/accueil"
      footer={(
        <>
          <Button size="l" fullWidth disabled={pending.length > 0} loading={sending} onClick={() => void send()}>{t("dossier.send")}</Button>
          <Button variant="ghost" size="l" fullWidth onClick={() => navigate("/accueil")}>{t("dossier.later")}</Button>
        </>
      )}
    >
      <div className="flex flex-col gap-8">
        <p className="text-label-m text-secondary">{t("dossier.eyebrow")}</p>
        <ScreenTitle title={t("dossier.title")} text={t("dossier.text")} />
      </div>

      {dossier.status === "a_completer" && dossier.message ? (
        <div role="status" className="flex flex-col gap-4 rounded-lg bg-warning-subtle p-16">
          <span className="text-label-m text-primary">{t("dossier.requestTitle")}</span>
          <span className="text-body-s text-primary">{dossier.message}</span>
        </div>
      ) : null}

      <ul className="flex flex-col gap-12">
        {states.map(({ key, icon: Icon, state }) => (
          <li key={key}>
            <button type="button" onClick={() => { setItem(key); setOpen(true); }} className="ct-state ct-focus flex w-full items-center gap-12 rounded-lg border border-default bg-surface p-16 text-left">
              <span className="flex size-48 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-brand" aria-hidden="true"><Icon size={24} /></span>
              <span className="flex min-w-0 flex-1 flex-col gap-4">
                <span className="text-label-l text-primary">{t(`dossier.item.${key}.title`)}</span>
                <span className="text-caption text-secondary">{t(`dossier.item.${key}.hint`)}</span>
              </span>
              <Badge tone={TONE[state]} className="shrink-0">{t(state === "done" ? `dossier.done.${key}` : `dossier.state.${state}`)}</Badge>
            </button>
          </li>
        ))}
      </ul>

      {pending.length ? <p className="text-caption text-secondary">{t("dossier.missing", { list: pending.map((s) => t(`dossier.missingItem.${s.key}`)).join(", ") })}</p> : null}
      {error ? <p role="alert" className="text-caption text-danger">{error}</p> : null}

      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title={t(`dossier.item.${item}.title`)}
        description={t(`dossier.item.${item}.sheet`)}
        actions={item === "momo" ? null : <Button size="l" fullWidth onClick={() => setOpen(false)}>{t("dossier.close")}</Button>}
      >
        {item === "identity" ? (
          <div className="grid grid-cols-2 gap-12">
            <PhotoSlot kind="idFront" doc={dossier.documents.idFront} onUploaded={onChange} />
            <PhotoSlot kind="idBack" doc={dossier.documents.idBack} onUploaded={onChange} />
          </div>
        ) : item === "portrait" ? (
          <PhotoSlot kind="portrait" selfie doc={dossier.documents.portrait} onUploaded={onChange} />
        ) : item === "vehicle" ? (
          <VehicleForm dossier={dossier} onChange={onChange} />
        ) : (
          <MomoForm dossier={dossier} onSaved={(next) => { onChange(next); setOpen(false); }} />
        )}
      </BottomSheet>
    </Screen>
  );
}

interface SlotProps {
  kind: DocumentKind;
  doc: Dossier["documents"][DocumentKind];
  /** Photo du visage : ouvre l'appareil photo frontal. */
  selfie?: boolean;
  onUploaded: (dossier: Dossier) => void;
}

/** Une photo du dossier. Elle part dès qu'elle est prise ; si le réseau manque, elle repart à son retour. */
function PhotoSlot({ kind, doc, selfie = false, onUploaded }: SlotProps) {
  const { t } = useTranslation();
  const label = t(`dossier.doc.${kind}`);
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "failed">("idle");
  const [error, setError] = useState("");
  // Photo qui attend le réseau.
  const [waiting, setWaiting] = useState<Blob | null>(null);
  // Une photo prise sur cet écran remplace celle du serveur : inutile de la relire.
  const taken = useRef(false);
  const fresh = useRef<string | null>(null);

  const at = doc?.at;
  useEffect(() => {
    if (!at || at === fresh.current) return;
    let active = true;
    api.dossierDocument(kind).then((blob) => { if (active && !taken.current) setPreview(URL.createObjectURL(blob)); }).catch(() => {});
    return () => { active = false; };
  }, [at, kind]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const upload = useCallback(async (blob: Blob) => {
    setState("sending");
    setError("");
    try {
      const { dossier } = await api.dossierUpload(kind, blob);
      fresh.current = dossier.documents[kind]?.at ?? null;
      setWaiting(null);
      setState("idle");
      onUploaded(dossier);
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      // Photo refusée par le serveur : la renvoyer telle quelle ne servirait à rien.
      setWaiting(reason === "photo" || reason === "tooBig" || reason === "locked" ? null : blob);
      setError(t(reason === "network" ? "dossier.uploadOffline" : reason === "photo" ? "errors.photoFailed" : reason === "tooBig" ? "errors.photoTooBig" : reason === "locked" ? "dossier.locked" : "errors.generic"));
      setState("failed");
    }
  }, [kind, onUploaded, t]);

  useEffect(() => {
    if (state !== "failed" || !waiting) return;
    const retry = () => { void upload(waiting); };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [state, waiting, upload]);

  const take = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    let blob: Blob;
    try {
      blob = await compressPhoto(file, DOCUMENT_PHOTO);
    } catch (err) {
      setWaiting(null);
      setError(t(err instanceof Error && err.message === "tooBig" ? "errors.photoTooBig" : "errors.photoFailed"));
      setState("failed");
      return;
    }
    taken.current = true;
    setPreview(URL.createObjectURL(blob));
    await upload(blob);
  };

  return (
    <figure className="flex flex-col gap-8">
      <button
        type="button"
        disabled={state === "sending"}
        onClick={() => input.current?.click()}
        aria-label={t(preview ? "dossier.retakeLabel" : "dossier.takeLabel", { label })}
        className="ct-state ct-focus flex aspect-[4/3] w-full flex-col items-center justify-center gap-8 overflow-hidden rounded-lg border border-dashed border-strong bg-subtle p-0 text-center text-label-m text-secondary"
      >
        {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <><Camera size={28} aria-hidden="true" />{t("dossier.take")}</>}
      </button>
      <figcaption className="flex flex-wrap items-center justify-between gap-8">
        <span className="text-label-m text-primary">{label}</span>
        <span role="status" className="text-caption text-secondary">
          {state === "sending" ? <span className="inline-flex items-center gap-4"><Spinner size={16} /> {t("dossier.sending")}</span>
            : state === "idle" && doc && !doc.redo ? <span className="inline-flex items-center gap-4 text-success"><Check size={16} aria-hidden="true" /> {t("dossier.saved")}</span>
            : null}
        </span>
      </figcaption>
      {state === "idle" && doc?.redo ? <p className="text-caption text-danger">{t("dossier.redoHint")}</p> : null}
      {state === "failed" ? (
        <p role="alert" className="flex flex-col items-start gap-4 text-caption text-danger">
          {error}
          {waiting ? <button type="button" onClick={() => void upload(waiting)} className="ct-focus rounded-sm text-label-m text-brand underline">{t("dossier.uploadRetry")}</button> : null}
        </p>
      ) : null}
      <input ref={input} type="file" accept="image/*" capture={selfie ? "user" : undefined} hidden data-testid={`dossier-${kind}`} onChange={(e) => { void take(e.target.files); e.target.value = ""; }} />
    </figure>
  );
}

/** Véhicule : son type, enregistré dès qu'il est choisi, et sa photo. */
function VehicleForm({ dossier, onChange }: { dossier: Dossier; onChange: (dossier: Dossier) => void }) {
  const { t } = useTranslation();
  const [type, setType] = useState<VehicleType | null>(dossier.vehicleType);
  const [error, setError] = useState("");

  const choose = async (next: VehicleType) => {
    const previous = type;
    setType(next);
    setError("");
    try {
      onChange((await api.dossierUpdate({ vehicleType: next })).dossier);
    } catch (err) {
      setType(previous);
      setError(t(err instanceof ApiError && err.reason === "network" ? "errors.network" : err instanceof ApiError && err.reason === "locked" ? "dossier.locked" : "errors.generic"));
    }
  };

  return (
    <div className="flex flex-col gap-16">
      <RadioCardGroup label={t("dossier.vehicleLabel")} value={type} onValueChange={(v) => void choose(v)} options={VEHICLES.map((v) => ({ value: v, title: t(`dossier.vehicle.${v}`) }))} />
      {error ? <p role="alert" className="text-caption text-danger">{error}</p> : null}
      <PhotoSlot kind="vehicle" doc={dossier.documents.vehicle} onUploaded={onChange} />
    </div>
  );
}

/** Compte Mobile Money : le numéro du compte Collectam est proposé, il reste modifiable. */
function MomoForm({ dossier, onSaved }: { dossier: Dossier; onSaved: (dossier: Dossier) => void }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [operator, setOperator] = useState<MomoOperator | null>(dossier.momo?.operator ?? null);
  const [number, setNumber] = useState(formatPhone(dossier.momo?.number ?? user?.phone ?? ""));
  const [holder, setHolder] = useState(dossier.momo?.holder ?? user?.name ?? "");
  const [errors, setErrors] = useState<{ operator?: string; number?: string; holder?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const found = {
      operator: operator ? undefined : t("dossier.operatorError"),
      number: isValidPhone(number) ? undefined : t("errors.phone"),
      holder: holder.trim().length >= 2 ? undefined : t("dossier.holderError"),
    };
    setErrors(found);
    if (!operator || found.number || found.holder) return;
    setBusy(true);
    try {
      onSaved((await api.dossierUpdate({ momo: { operator, number: toE164(number), holder: holder.trim() } })).dossier);
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      if (reason === "number") setErrors({ number: t("errors.phone") });
      else setErrors({ form: t(reason === "network" ? "errors.network" : reason === "locked" ? "dossier.locked" : "errors.generic") });
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={(e) => void save(e)} className="flex flex-col gap-16">
      <div className="flex flex-col gap-4">
        <RadioCardGroup label={t("dossier.operatorLabel")} value={operator} onValueChange={(v) => { setOperator(v); setErrors((x) => ({ ...x, operator: undefined })); }} options={OPERATORS.map((o) => ({ value: o, title: t(`dossier.operator.${o}`) }))} />
        {errors.operator ? <p role="alert" className="text-caption text-danger">{errors.operator}</p> : null}
      </div>
      <PhoneField label={t("dossier.number")} name="momo-number" inputMode="numeric" autoComplete="tel-national" placeholder="6 99 12 34 56" value={number} onChange={(e) => { setNumber(formatPhone(e.target.value)); setErrors((x) => ({ ...x, number: undefined })); }} error={errors.number} />
      <TextField label={t("dossier.holder")} name="momo-holder" autoComplete="name" hint={t("dossier.holderHint")} maxLength={100} value={holder} onChange={(e) => { setHolder(e.target.value); setErrors((x) => ({ ...x, holder: undefined })); }} error={errors.holder} />
      {errors.form ? <p role="alert" className="text-caption text-danger">{errors.form}</p> : null}
      <Button type="submit" size="l" fullWidth loading={busy}>{t("dossier.save")}</Button>
    </form>
  );
}

/** A8 : le dossier est parti. Trois étapes, pour dire où l'on en est. */
function Sent({ dossier }: { dossier: Dossier }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const when = dossier.submittedAt ? new Intl.DateTimeFormat(i18n.language, { dateStyle: "long", timeStyle: "short" }).format(new Date(dossier.submittedAt)) : "";
  const steps: { icon: typeof Camera; title: string; text: string; badge: string; tone: BadgeTone }[] = [
    { icon: Check, title: t("dossier.sent.step1"), text: when, badge: t("dossier.sent.done"), tone: "success" },
    { icon: ShieldCheck, title: t("dossier.sent.step2"), text: t("dossier.sent.step2Text"), badge: t("dossier.sent.ongoing"), tone: "info" },
    { icon: Truck, title: t("dossier.sent.step3"), text: t("dossier.sent.step3Text"), badge: t("dossier.sent.upcoming"), tone: "neutral" },
  ];
  return (
    <Screen back="/accueil" footer={<Button variant="secondary" size="l" fullWidth onClick={() => navigate("/accueil")} icon={<MapIcon size={20} />}>{t("dossier.sent.map")}</Button>}>
      <div className="flex flex-col items-center gap-16 pt-24 text-center">
        <span className="flex size-[64px] items-center justify-center rounded-full bg-brand-subtle text-brand" aria-hidden="true"><ShieldCheck size={32} /></span>
        <div className="flex flex-col gap-8">
          <h1 className="font-display text-heading-h3 text-primary">{t("dossier.sent.title")}</h1>
          <p className="text-body-m text-secondary">{t("dossier.sent.text")}</p>
        </div>
      </div>
      <ol className="flex flex-col gap-12">
        {steps.map(({ icon: Icon, title, text, badge, tone }) => (
          <li key={title} className="flex items-center gap-12 rounded-lg border border-default bg-surface p-16">
            <span className="flex size-48 shrink-0 items-center justify-center rounded-full bg-brand-subtle text-brand" aria-hidden="true"><Icon size={24} /></span>
            <span className="flex min-w-0 flex-1 flex-col gap-4">
              <span className="text-label-l text-primary">{title}</span>
              <span className="text-caption text-secondary">{text}</span>
            </span>
            <Badge tone={tone} className="shrink-0">{badge}</Badge>
          </li>
        ))}
      </ol>
    </Screen>
  );
}

/** Décision de l'équipe : dossier validé (les missions s'ouvrent) ou non retenu, avec le motif. */
function Outcome({ approved, message }: { approved: boolean; message?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const Icon = approved ? Check : X;
  return (
    <Screen
      back="/accueil"
      className="items-center justify-center text-center"
      footer={approved
        ? <Link to="/missions" className={cta}>{t("dossier.approved.cta")}</Link>
        : <Button variant="secondary" size="l" fullWidth onClick={() => navigate("/accueil")}>{t("dossier.rejected.back")}</Button>}
    >
      <span className={approved ? "flex size-[64px] items-center justify-center rounded-full bg-eco text-on-brand" : "flex size-[64px] items-center justify-center rounded-full bg-danger-subtle text-danger"} aria-hidden="true"><Icon size={32} /></span>
      <div className="flex flex-col gap-8">
        <h1 className="font-display text-heading-h3 text-primary">{t(approved ? "dossier.approved.title" : "dossier.rejected.title")}</h1>
        <p className="text-body-m text-secondary">{t(approved ? "dossier.approved.text" : "dossier.rejected.text")}</p>
      </div>
      {!approved && message ? (
        <div className="flex w-full flex-col gap-4 rounded-lg bg-surface p-16 text-left">
          <span className="text-caption text-secondary">{t("dossier.rejected.reason")}</span>
          <span className="text-body-m text-primary">{message}</span>
        </div>
      ) : null}
    </Screen>
  );
}
