import { lazy, Suspense, useState } from "react";
import { LocateFixed, MapPin } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Skeleton } from "@collectam/ui";
import { DOUALA, lastGeoErrorDetail, locate, nearestQuartier, type GeoFailure, type Position } from "@collectam/geo";

const MapView = lazy(() => import("@collectam/map"));

export interface LocationPickerProps {
  position: Position | null;
  /** Appelé avec la position et le quartier proposé (null hors de Douala). */
  onLocated: (position: Position, quartier: string | null) => void;
  onCleared: () => void;
}

/**
 * Position de la personne, sur demande explicite : rien n'est lu avant le clic,
 * et le navigateur affiche ensuite sa propre demande d'autorisation.
 * Si l'appareil ne trouve pas la position, on peut placer le repère à la main sur la carte.
 */
export function LocationPicker({ position, onLocated, onCleared }: LocationPickerProps) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<GeoFailure | null>(null);
  const [quartier, setQuartier] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);

  const apply = (found: Position) => {
    const near = nearestQuartier(found);
    setQuartier(near);
    setFailure(near ? null : "outside");
    onLocated(found, near);
  };

  const ask = async () => {
    setBusy(true);
    setFailure(null);
    try {
      apply(await locate());
      setMapOpen(true);
    } catch (reason) {
      setFailure(reason as GeoFailure);
    } finally {
      setBusy(false);
    }
  };

  // Repère posé à la main : précision 0, par convention.
  const pick = (lat: number, lng: number) => apply({ lat, lng, accuracy: 0 });

  const clear = () => {
    setQuartier(null);
    setFailure(null);
    setMapOpen(false);
    onCleared();
  };

  const showMap = mapOpen || position !== null;
  const manual = position !== null && position.accuracy === 0;

  return (
    <div className="flex flex-col gap-12 rounded-md bg-subtle p-16">
      <div className="flex flex-col gap-4">
        <p className="text-label-m text-primary">{t("geo.title")}</p>
        <p className="text-caption text-secondary">{t("geo.explain")}</p>
      </div>

      {showMap ? (
        <>
          <Suspense fallback={<Skeleton className="h-[220px] w-full rounded-md" />}>
            <MapView center={position ?? DOUALA} zoom={position ? 15 : 12} mode="tap" position={position} onPick={pick} label={t("geo.mapLabel")} className="h-[220px] w-full rounded-md border border-default" />
          </Suspense>
          <p className="text-body-s text-primary" role="status">
            {!position ? t("geo.pickHint") : !quartier ? t("geo.pickHint") : manual ? t("geo.foundManual", { quartier }) : t("geo.found", { quartier, accuracy: position.accuracy })}
          </p>
        </>
      ) : null}

      {failure ? <p role="alert" className="text-caption text-danger">{t(`geo.${failure}`)}</p> : null}
      {failure && import.meta.env.DEV && lastGeoErrorDetail ? <p className="text-caption text-tertiary">Diagnostic (développement) : {lastGeoErrorDetail}</p> : null}

      <div className="flex flex-wrap gap-8">
        <Button variant="secondary" size="m" onClick={ask} loading={busy} icon={<LocateFixed size={20} />}>
          {position && !manual ? t("geo.retry") : t("geo.use")}
        </Button>
        {!showMap ? (
          <Button variant="ghost" size="m" onClick={() => setMapOpen(true)} icon={<MapPin size={20} />}>{t("geo.pick")}</Button>
        ) : (
          <Button variant="ghost" size="m" onClick={clear}>{t("geo.remove")}</Button>
        )}
      </div>
    </div>
  );
}
