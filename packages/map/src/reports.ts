// Repères de la carte Instawaste : familles, couleurs et filtre, communs au site et à l'application.
// Ce fichier n'importe pas Leaflet : il peut être chargé sans la carte.

export const WASTE_TYPES = ["menagers", "plastiques", "encombrants", "gravats", "vegetaux", "electroniques", "dangereux"] as const;
export type WasteType = (typeof WASTE_TYPES)[number];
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

export type MarkerKind = "reported" | "assigned" | "cleaned" | "danger";
export const MARKER_KINDS: MarkerKind[] = ["reported", "assigned", "cleaned", "danger"];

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

export const filterByType = <T extends { types: WasteType[] }>(reports: T[], type: WasteType | "all"): T[] =>
  type === "all" ? reports : reports.filter((r) => r.types.includes(type));
