const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

/** Adresse de l'application mobile, où se fait le signalement. Vide tant qu'elle n'est pas ouverte au public. */
export const APP_URL = (import.meta.env.VITE_APP_URL || (import.meta.env.DEV ? "http://localhost:3100" : "")).replace(/\/$/, "");

export const WASTE_TYPES = ["menagers", "plastiques", "encombrants", "gravats", "vegetaux", "electroniques", "dangereux"] as const;
export type WasteType = (typeof WASTE_TYPES)[number];
export type Volume = "sacs" | "brouette" | "camion";
export type Place = "voie_publique" | "caniveau" | "ecole";
/** Seuls les signalements vérifiés par l'équipe sont publics. */
export type PublicStatus = "valide" | "assigne" | "nettoye";

export interface MapReport {
  id: string;
  lat: number;
  lng: number;
  types: WasteType[];
  status: PublicStatus;
  quartier?: string;
  createdAt: string;
}
export interface MapStats { reported: number; cleaned: number; quartiers: number }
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

export type MarkerKind = "reported" | "assigned" | "cleaned" | "danger";

/** Famille du repère, comme dans la légende. Tant que le dépôt est là, le danger prime sur le statut. */
export function kindOf(report: Pick<MapReport, "status" | "types">): MarkerKind {
  if (report.status === "nettoye") return "cleaned";
  if (report.types.includes("dangereux")) return "danger";
  return report.status === "assigne" ? "assigned" : "reported";
}

/** Couleur de chaque famille : une variable de jeton, lue par la carte. */
export const KIND_COLOR: Record<MarkerKind, string> = {
  reported: "--color-text-warning",
  assigned: "--color-bg-brand",
  cleaned: "--color-bg-eco",
  danger: "--color-bg-danger",
};

/** Nombre d'étapes franchies sur quatre : signalé, vérifié, pris en charge, nettoyé. */
export const stepsDone = (status: PublicStatus): number => ({ valide: 2, assigne: 3, nettoye: 4 })[status];

export const filterByType = <T extends Pick<MapReport, "types">>(reports: T[], type: WasteType | "all"): T[] =>
  type === "all" ? reports : reports.filter((r) => r.types.includes(type));

/** « il y a 12 minutes », « il y a 3 jours » : dans la langue de la page. */
export function ago(iso: string, lang: string, now = Date.now()): string {
  const minutes = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60000));
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "always" });
  if (minutes < 60) return rtf.format(-minutes, "minute");
  if (minutes < 60 * 24) return rtf.format(-Math.round(minutes / 60), "hour");
  return rtf.format(-Math.round(minutes / (60 * 24)), "day");
}
