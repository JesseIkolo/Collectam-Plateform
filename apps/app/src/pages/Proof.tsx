import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Check, TriangleAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { distanceKm, locate, type Position } from "@collectam/geo";
import { Button, Skeleton, Spinner } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import { api, ApiError, fileUrl, PROOF_RADIUS_M, type Mission } from "../lib/api";
import { compressPhoto } from "../lib/image";

type Check =
  | { state: "locating" }
  | { state: "ok" | "far"; meters: number; position: Position }
  | { state: "denied" | "failed" };

/** Figma : S10 · Collecteur · preuve de nettoyage. La photo d'origine est affichée à côté, pas superposée. */
export default function Proof() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id = "" } = useParams();
  // undefined : chargement ; null : mission introuvable ou déjà traitée.
  const [mission, setMission] = useState<Mission | null | undefined>(undefined);
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [check, setCheck] = useState<Check>({ state: "locating" });
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const camera = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    api.missions(null)
      .then((r) => { if (active) setMission(r.current.find((m) => m.id === id && m.proof?.status !== "pending") ?? null); })
      .catch(() => { if (active) setMission(null); });
    return () => { active = false; };
  }, [id]);

  const verify = useCallback(async (target: { lat: number; lng: number }) => {
    setCheck({ state: "locating" });
    try {
      const position = await locate();
      const meters = Math.round(distanceKm(position, target) * 1000);
      setCheck({ state: meters <= PROOF_RADIUS_M ? "ok" : "far", meters, position });
    } catch (reason) {
      setCheck({ state: reason === "denied" || reason === "blocked" ? "denied" : "failed" });
    }
  }, []);
  const lat = mission?.lat;
  const lng = mission?.lng;
  useEffect(() => { if (lat !== undefined && lng !== undefined) void verify({ lat, lng }); }, [lat, lng, verify]);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);

  if (mission === null) return <Navigate to="/missions" replace />;

  const take = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setError("");
    try {
      const blob = await compressPhoto(file);
      setPhoto({ blob, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(t(err instanceof Error && err.message === "tooBig" ? "errors.photoTooBig" : "errors.photoFailed"));
    }
  };

  const send = async () => {
    if (!mission) return;
    if (!photo) return setError(t("proof.needPhoto"));
    if (check.state !== "ok") return setError(t("proof.needPosition"));
    setSending(true);
    setError("");
    try {
      await api.sendProof(mission.id, check.position, photo.blob);
      navigate("/missions", { replace: true, state: { proofSent: true } });
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      // Le serveur recalcule la distance : c'est sa mesure qui fait foi.
      if (reason === "too_far" && err instanceof ApiError && typeof err.data.distance === "number") setCheck({ state: "far", meters: err.data.distance, position: check.position });
      else if (reason === "pending") navigate("/missions", { replace: true });
      else setError(t(reason === "network" ? "errors.network" : reason === "photo" ? "errors.photoFailed" : "errors.generic"));
      setSending(false);
    }
  };

  const line = "flex items-start gap-12 text-body-s text-primary";
  return (
    <Screen back="/missions" footer={<Button variant="eco" size="l" fullWidth loading={sending} disabled={!mission} onClick={() => void send()} icon={<Check size={20} />}>{t("proof.send")}</Button>}>
      <ScreenTitle title={t("proof.title")} text={t("proof.text")} />
      {mission === undefined ? (
        <Skeleton className="h-[200px] w-full rounded-lg" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-12">
            <figure className="flex flex-col gap-8">
              <img src={fileUrl(mission.photos[0] ?? "")} alt={t("proof.beforeAlt")} className="aspect-square w-full rounded-lg bg-subtle object-cover" />
              <figcaption className="text-caption text-secondary">{t("proof.before")}</figcaption>
            </figure>
            <figure className="flex flex-col gap-8">
              {photo ? (
                <img src={photo.url} alt={t("proof.afterAlt")} className="aspect-square w-full rounded-lg bg-subtle object-cover" />
              ) : (
                <button type="button" onClick={() => camera.current?.click()} className="ct-state ct-focus flex aspect-square w-full flex-col items-center justify-center gap-8 rounded-lg border border-dashed border-strong bg-subtle p-12 text-center text-label-m text-secondary">
                  <Camera size={28} aria-hidden="true" />
                  {t("proof.take")}
                </button>
              )}
              <figcaption className="text-caption text-secondary">{t("proof.after")}</figcaption>
            </figure>
          </div>
          {photo ? <Button variant="secondary" fullWidth onClick={() => camera.current?.click()} icon={<Camera size={20} />}>{t("proof.retake")}</Button> : null}
          {/* Appareil photo seulement : la preuve se prend sur place. */}
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden data-testid="proof-camera" onChange={(e) => { void take(e.target.files); e.target.value = ""; }} />

          <ul className="flex flex-col gap-12">
            <li className={line} role="status">
              {check.state === "locating" ? <Spinner size={20} /> : check.state === "ok" ? <Check size={20} className="shrink-0 text-success" aria-hidden="true" /> : <TriangleAlert size={20} className="shrink-0 text-warning" aria-hidden="true" />}
              <span className="flex flex-col items-start gap-4">
                {check.state === "locating" ? t("proof.locating")
                  : check.state === "ok" ? t("proof.positionOk", { meters: check.meters })
                  : check.state === "far" ? t("proof.positionFar", { meters: check.meters.toLocaleString(), max: PROOF_RADIUS_M })
                  : t(check.state === "denied" ? "proof.positionDenied" : "proof.positionFailed")}
                {check.state !== "locating" && check.state !== "ok" ? (
                  <button type="button" onClick={() => void verify(mission)} className="ct-focus rounded-sm text-label-m text-brand underline">{t("proof.recheck")}</button>
                ) : null}
              </span>
            </li>
            <li className={line}>
              <Check size={20} className="shrink-0 text-success" aria-hidden="true" />
              {t("proof.time")}
            </li>
          </ul>
          {error ? <p role="alert" className="text-caption text-danger">{error}</p> : null}
        </>
      )}
    </Screen>
  );
}
