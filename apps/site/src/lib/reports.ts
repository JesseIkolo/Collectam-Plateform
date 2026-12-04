import type { MapReport, MapStats, PublicStatus } from "@collectam/map/reports";

const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

/** Adresse de l'application mobile, où se fait le signalement. Vide tant qu'elle n'est pas ouverte au public. */
export const APP_URL = (import.meta.env.VITE_APP_URL || (import.meta.env.DEV ? "http://localhost:3100" : "")).replace(/\/$/, "");

// Familles de repères, couleurs et filtre : communs au site et à l'application.
export { filterByType, KIND_COLOR, kindOf, MARKER_KINDS, WASTE_TYPES, type MapReport, type MapStats, type MarkerKind, type PublicStatus, type WasteType } from "@collectam/map/reports";

export type Volume = "sacs" | "brouette" | "camion";
export type Place = "voie_publique" | "caniveau" | "ecole";
export interface MapPoint extends MapReport { volume: Volume; place?: Place; confirmations: number }

/** Carte publique, ou null si l'API ne répond pas. */
export async function getMap(): Promise<{ reports: MapReport[]; stats: MapStats } | null> {
  try {
    const res = await fetch(`${base}/api/reports/map`);
    if (!res.ok) return null;
    const body = await res.json();
    return Array.isArray(body.reports) && body.stats ? body : null;
  } catch {
    return null;
  }
}

/** Fiche d'un point, ou null s'il n'est plus public (ou si l'API ne répond pas). */
export async function getMapPoint(id: string): Promise<MapPoint | null> {
  try {
    const res = await fetch(`${base}/api/reports/map/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    return (await res.json()).report ?? null;
  } catch {
    return null;
  }
}

/** Nombre d'étapes franchies sur quatre : signalé, vérifié, pris en charge, nettoyé. */
export const stepsDone = (status: PublicStatus): number => ({ valide: 2, assigne: 3, nettoye: 4 })[status];

/** « il y a 12 minutes », « il y a 3 jours » : dans la langue de la page. */
export function ago(iso: string, lang: string, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60000));
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "always" });
  if (minutes < 60) return rtf.format(-minutes, "minute");
  if (minutes < 60 * 24) return rtf.format(-Math.round(minutes / 60), "hour");
  return rtf.format(-Math.round(minutes / (60 * 24)), "day");
}
