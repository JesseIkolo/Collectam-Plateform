import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Check, ImagePlus, LocateFixed, ShieldAlert, WifiOff, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { distanceKm, DOUALA, locate, nearestQuartier, QUARTIER_COORDS } from "@collectam/geo";
import { Badge, Button, FilterChip, Skeleton, Textarea, TextField } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import { api, ApiError, type Hazard, type NearbyReport, type Place, type Volume, type WasteType } from "../lib/api";
import { useAuth } from "../lib/auth";
import { compressPhoto } from "../lib/image";

const MapView = lazy(() => import("@collectam/map"));

const TYPES: WasteType[] = ["menagers", "plastiques", "encombrants", "gravats", "vegetaux", "electroniques", "dangereux"];
const VOLUMES: Volume[] = ["sacs", "brouette", "camion"];
const PLACES: Place[] = ["voie_publique", "caniveau", "ecole"];
const HAZARDS: Hazard[] = ["medical", "chimique", "piles", "inconnu"];
const MAX_PHOTOS = 3;

interface Photo { blob: Blob; url: string }
type Step = 1 | 2 | 3 | 4 | "confirmed" | "done";

function StepCount({ current }: { current: number }) {
  const { t } = useTranslation();
  return <span className="text-label-m text-secondary">{t("report.step", { current })}</span>;
}

/** Figma : S1 à S6, S1e et S3d · signalement d'un dépôt sauvage. */
export default function ReportWizard() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [step, setStep] = useState<Step>(1);

  // --- Étape 1 : position ---
  const start = useMemo(() => QUARTIER_COORDS.find((q) => q.name === user?.quartier) ?? DOUALA, [user?.quartier]);
  const [focus, setFocus] = useState<{ lat: number; lng: number }>(start);
  const [position, setPosition] = useState<{ lat: number; lng: number }>(start);
  const [accuracy, setAccuracy] = useState(0);
  const gpsFix = useRef<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [landmark, setLandmark] = useState("");
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [duplicates, setDuplicates] = useState<NearbyReport[] | null>(null);
  const [checking, setChecking] = useState(false);

  // --- Étape 2 : photos ---
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photoError, setPhotoError] = useState("");
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const photosRef = useRef<Photo[]>([]);
  photosRef.current = photos;
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  // --- Étape 3 : description ---
  const [types, setTypes] = useState<WasteType[]>([]);
  const [volume, setVolume] = useState<Volume | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [hazard, setHazard] = useState<Hazard | null>(null);
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<{ types?: string; volume?: string; hazard?: string; form?: string }>({});

  // --- Étape 4 : envoi ---
  const [sending, setSending] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  const quartier = nearestQuartier(position);
  const dangerous = types.includes("dangereux");

  const moved = (lat: number, lng: number) => {
    setPosition({ lat, lng });
    setDuplicates(null);
    // Tant que la carte reste sur la position GPS (à 3 m près), on garde sa précision.
    const fix = gpsFix.current;
    setAccuracy(fix && distanceKm(fix, { lat, lng }) * 1000 < 3 ? fix.accuracy : 0);
  };

  const useGps = async () => {
    setLocating(true);
    setGeoError("");
    try {
      const found = await locate();
      gpsFix.current = found;
      setFocus({ lat: found.lat, lng: found.lng });
      setPosition({ lat: found.lat, lng: found.lng });
      setAccuracy(found.accuracy);
      setDuplicates(null);
    } catch (reason) {
      setGeoError(t(reason === "denied" || reason === "blocked" ? "errors.geoDenied" : "errors.geoFailed"));
    } finally {
      setLocating(false);
    }
  };

  const confirmPosition = async () => {
    setChecking(true);
    try {
      const { reports } = await api.nearbyReports(position.lat, position.lng);
      if (reports.length) return setDuplicates(reports);
    } catch {
      // Sans réseau, la recherche de doublons est faite par l'équipe à la vérification.
    } finally {
      setChecking(false);
    }
    setStep(2);
  };

  const confirmSame = async (id: string) => {
    setChecking(true);
    try {
      await api.confirmReport(id);
      setStep("confirmed");
    } catch {
      setGeoError(t("errors.generic"));
    } finally {
      setChecking(false);
    }
  };

  const addPhotos = async (files: FileList | null) => {
    setPhotoError("");
    for (const file of Array.from(files ?? []).slice(0, MAX_PHOTOS - photos.length)) {
      try {
        const blob = await compressPhoto(file);
        setPhotos((list) => (list.length < MAX_PHOTOS ? [...list, { blob, url: URL.createObjectURL(blob) }] : list));
      } catch (err) {
        setPhotoError(t(err instanceof Error && err.message === "tooBig" ? "errors.photoTooBig" : "errors.photoFailed"));
      }
    }
  };

  const removePhoto = (index: number) => setPhotos((list) => {
    URL.revokeObjectURL(list[index]!.url);
    return list.filter((_, i) => i !== index);
  });

  const toggleType = (type: WasteType) => {
    setTypes((list) => (list.includes(type) ? list.filter((x) => x !== type) : [...list, type]));
    setErrors((e) => ({ ...e, types: undefined }));
  };

  const describe = () => {
    const found: typeof errors = {};
    if (!types.length) found.types = t("errors.types");
    if (!volume) found.volume = t("errors.volume");
    if (dangerous && !hazard) found.hazard = t("errors.hazard");
    setErrors(found);
    if (!Object.keys(found).length) setStep(4);
  };

  const send = async () => {
    if (sending || !volume) return;
    setSending(true);
    setErrors({});
    try {
      await api.createReport(
        { lat: position.lat, lng: position.lng, accuracy, quartier, landmark: landmark.trim(), types, volume, place, hazard: dangerous ? hazard : null, comment: comment.trim() },
        photos.map((p) => p.blob),
      );
      setStep("done");
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      setErrors({ form: t(reason === "limit" ? "errors.reportLimit" : reason === "network" ? "errors.network" : "errors.generic") });
    } finally {
      setSending(false);
    }
  };

  const when = (iso: string) => new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" }).format(...relative(iso));

  if (step === "confirmed" || step === "done") {
    return (
      <Screen
        className="items-center justify-center text-center"
        footer={
          <>
            <Button size="l" fullWidth onClick={() => navigate("/signalements", { replace: true })}>{t("report.seeMine")}</Button>
            <Button size="l" variant="ghost" fullWidth onClick={() => navigate("/accueil", { replace: true })}>{t("common.back")}</Button>
          </>
        }
      >
        <span className="flex size-[64px] items-center justify-center rounded-full bg-eco text-on-brand" aria-hidden="true"><Check size={32} /></span>
        <div className="flex flex-col gap-8" role="status">
          <h1 className="font-display text-heading-h3 text-primary">{step === "done" ? t("report.doneTitle", { name: user?.firstName ?? user?.name ?? "" }) : t("report.confirmedTitle")}</h1>
          <p className="text-body-m text-secondary">{t(step === "done" ? "report.doneText" : "report.confirmedText")}</p>
        </div>
      </Screen>
    );
  }

  if (step === 1) {
    return (
      <Screen back="/accueil" footer={duplicates ? null : <Button size="l" fullWidth loading={checking} onClick={confirmPosition}>{t("report.confirmPosition")}</Button>}>
        <div className="flex items-start justify-between gap-12">
          <ScreenTitle title={t("report.whereTitle")} text={t("report.whereText")} />
          <StepCount current={1} />
        </div>
        <Suspense fallback={<Skeleton className="h-[280px] w-full rounded-lg" />}>
          <MapView center={focus} zoom={16} mode="center" onPick={moved} label={t("report.mapLabel")} className="h-[280px] w-full rounded-lg border border-default" />
        </Suspense>
        <div className="flex flex-wrap items-center gap-8">
          {accuracy > 0 ? <Badge tone="success">{t("report.accuracy", { meters: accuracy })}</Badge> : null}
          {quartier ? <Badge>{t("report.near", { quartier })}</Badge> : null}
        </div>
        {accuracy === 0 ? <p className="text-caption text-secondary">{t("report.manual")}</p> : null}
        <Button variant="secondary" size="m" fullWidth loading={locating} onClick={useGps} icon={<LocateFixed size={20} />}>{t("report.useLocation")}</Button>
        {geoError ? <p role="alert" className="text-caption text-danger">{geoError}</p> : null}
        <TextField label={t("report.landmark")} name="landmark" placeholder={t("report.landmarkPlaceholder")} value={landmark} onChange={(e) => setLandmark(e.target.value)} maxLength={160} />
        {duplicates ? (
          <div className="flex flex-col gap-12 rounded-lg border border-default bg-surface p-16" role="status">
            {duplicates.slice(0, 1).map((d) => (
              <div key={d.id} className="flex flex-col gap-12">
                <div className="flex flex-col gap-4">
                  <span className="text-overline uppercase text-brand">{t("report.duplicateTitle", { meters: d.distance })}</span>
                  <span className="text-label-l text-primary">{d.types.map((x) => t(`report.type.${x}`)).join(", ")}</span>
                  <span className="text-caption text-secondary">{t("report.duplicateMeta", { when: when(d.createdAt), count: d.confirmations })}</span>
                </div>
                {d.mine ? <p className="text-body-s text-secondary">{t("report.duplicateMine")}</p> : <Button size="m" fullWidth loading={checking} onClick={() => confirmSame(d.id)} icon={<Check size={20} />}>{t("report.duplicateSame")}</Button>}
                <Button size="m" variant="ghost" fullWidth onClick={() => { setDuplicates(null); setStep(2); }}>{t("report.duplicateOther")}</Button>
              </div>
            ))}
          </div>
        ) : null}
      </Screen>
    );
  }

  if (step === 2) {
    const next = () => (photos.length ? setStep(3) : setPhotoError(t("errors.photos")));
    return (
      <Screen footer={<Button size="l" fullWidth onClick={next}>{t("common.continue")}</Button>}>
        <StepHeader onBack={() => setStep(1)} current={2} />
        <ScreenTitle title={t("report.photoTitle")} text={t("report.photoText")} />
        {photos.length ? (
          <ul className="grid grid-cols-3 gap-8">
            {photos.map((p, i) => (
              <li key={p.url} className="relative aspect-square overflow-hidden rounded-md border border-default bg-subtle">
                <img src={p.url} alt={t("report.photoAlt", { position: i + 1 })} className="size-full object-cover" />
                <button type="button" onClick={() => removePhoto(i)} aria-label={t("report.removePhoto", { position: i + 1 })} className="ct-focus absolute right-4 top-4 flex size-32 items-center justify-center rounded-full bg-inverse text-inverse">
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {photos.length < MAX_PHOTOS ? (
          <div className="flex flex-col gap-8">
            <Button size="l" variant="secondary" fullWidth onClick={() => cameraInput.current?.click()} icon={<Camera size={20} />}>{t("report.takePhoto")}</Button>
            <Button size="l" variant="ghost" fullWidth onClick={() => galleryInput.current?.click()} icon={<ImagePlus size={20} />}>{t("report.pickPhoto")}</Button>
          </div>
        ) : null}
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden data-testid="camera-input" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
        <input ref={galleryInput} type="file" accept="image/*" multiple hidden data-testid="gallery-input" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
        {photoError ? <p role="alert" className="text-caption text-danger">{photoError}</p> : null}
      </Screen>
    );
  }

  if (step === 3) {
    return (
      <Screen footer={<Button size="l" fullWidth onClick={describe}>{t("common.continue")}</Button>}>
        <StepHeader onBack={() => setStep(2)} current={3} />
        <ScreenTitle title={t("report.whatTitle")} />
        <fieldset className="flex flex-col gap-8">
          <legend className="pb-8 text-label-m text-primary">{t("report.types")}</legend>
          <div className="flex flex-wrap gap-8">
            {TYPES.map((x) => <FilterChip key={x} selected={types.includes(x)} onSelectedChange={() => toggleType(x)}>{t(`report.type.${x}`)}</FilterChip>)}
          </div>
          {errors.types ? <p role="alert" className="text-caption text-danger">{errors.types}</p> : null}
        </fieldset>
        {dangerous ? (
          <div className="flex flex-col gap-12 rounded-lg border border-danger bg-danger-subtle p-16">
            <div className="flex gap-12">
              <ShieldAlert size={24} className="shrink-0 text-danger" aria-hidden="true" />
              <div className="flex flex-col gap-4">
                <p className="text-label-l text-primary">{t("report.safetyTitle")}</p>
                <p className="text-body-s text-secondary">{t("report.safetyText")}</p>
              </div>
            </div>
            <div role="radiogroup" aria-label={t("report.hazard")} className="flex flex-col gap-8">
              <span className="text-label-m text-primary">{t("report.hazard")}</span>
              <div className="flex flex-wrap gap-8">
                {HAZARDS.map((x) => <FilterChip key={x} role="radio" selected={hazard === x} onSelectedChange={() => { setHazard(x); setErrors((e) => ({ ...e, hazard: undefined })); }}>{t(`report.hazards.${x}`)}</FilterChip>)}
              </div>
              {errors.hazard ? <p role="alert" className="text-caption text-danger">{errors.hazard}</p> : null}
            </div>
          </div>
        ) : null}
        <div role="radiogroup" aria-label={t("report.volume")} className="flex flex-col gap-8">
          <span className="text-label-m text-primary">{t("report.volume")}</span>
          <div className="flex flex-wrap gap-8">
            {VOLUMES.map((x) => <FilterChip key={x} role="radio" selected={volume === x} onSelectedChange={() => { setVolume(x); setErrors((e) => ({ ...e, volume: undefined })); }}>{t(`report.volumes.${x}`)}</FilterChip>)}
          </div>
          {errors.volume ? <p role="alert" className="text-caption text-danger">{errors.volume}</p> : null}
        </div>
        <div role="radiogroup" aria-label={t("report.place")} className="flex flex-col gap-8">
          <span className="text-label-m text-primary">{t("report.place")}</span>
          <div className="flex flex-wrap gap-8">
            {PLACES.map((x) => <FilterChip key={x} role="radio" selected={place === x} onSelectedChange={(on) => setPlace(on ? x : null)}>{t(`report.places.${x}`)}</FilterChip>)}
          </div>
        </div>
        <Textarea label={t("report.comment")} name="comment" placeholder={t("report.commentPlaceholder")} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />
      </Screen>
    );
  }

  return (
    <Screen footer={<Button size="l" fullWidth loading={sending} disabled={!online} onClick={send}>{t("report.send")}</Button>}>
      <StepHeader onBack={() => setStep(3)} current={4} />
      <ScreenTitle title={t("report.recapTitle")} />
      <div className="flex flex-col gap-12 rounded-lg border border-default bg-surface p-16">
        <div className="flex gap-12">
          {photos[0] ? <img src={photos[0].url} alt="" className="size-[64px] shrink-0 rounded-sm object-cover" /> : null}
          <div className="flex min-w-0 flex-col gap-4">
            <span className="text-label-l text-primary">{quartier ?? t("reports.unknownPlace")}</span>
            {landmark.trim() ? <span className="text-body-s text-secondary">{landmark.trim()}</span> : null}
            <span className="text-caption text-secondary">
              {[volume ? t(`report.volumes.${volume}`) : "", t("report.recapPhotos", { count: photos.length }), accuracy > 0 ? `± ${accuracy} m` : ""].filter(Boolean).join(" · ")}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-8">
          {types.map((x) => <Badge key={x} tone={x === "dangereux" ? "danger" : "neutral"}>{t(`report.type.${x}`)}</Badge>)}
        </div>
        {comment.trim() ? <p className="text-body-s text-secondary">{comment.trim()}</p> : null}
      </div>
      {online ? null : (
        <div role="status" className="flex gap-12 rounded-md bg-warning-subtle p-16">
          <WifiOff size={20} className="shrink-0 text-warning" aria-hidden="true" />
          <p className="text-body-s text-primary">{t("report.offline")}</p>
        </div>
      )}
      {errors.form ? <p role="alert" className="rounded-md bg-danger-subtle p-16 text-body-s text-danger">{errors.form}</p> : null}
    </Screen>
  );
}

function StepHeader({ onBack, current }: { onBack: () => void; current: number }) {
  const { t } = useTranslation();
  return (
    <div className="-mx-8 -mt-8 flex items-center justify-between">
      <Button variant="ghost" size="m" onClick={onBack}>{t("common.back")}</Button>
      <StepCount current={current} />
    </div>
  );
}

/** Écart entre une date et maintenant, pour Intl.RelativeTimeFormat. */
export function relative(iso: string, now = Date.now()): [number, Intl.RelativeTimeFormatUnit] {
  const minutes = Math.round((new Date(iso).getTime() - now) / 60000);
  if (Math.abs(minutes) < 60) return [minutes, "minute"];
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return [hours, "hour"];
  return [Math.round(hours / 24), "day"];
}
