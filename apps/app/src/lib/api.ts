import type { Position } from "@collectam/geo";
import type { MapReport, MapStats } from "@collectam/map/reports";

const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

/** Adresse complète d'un fichier servi par l'API (photo de signalement). */
export const fileUrl = (path: string) => `${base}${path}`;

export type Profile = "menage" | "entreprise" | "collecteur";

export interface User {
  id: string;
  name: string;
  firstName?: string;
  phone: string;
  role: string;
  profile?: Profile;
  /** Collecteur : dossier validé par l'équipe. Sans validation, aucune mission. */
  collectorVerified?: boolean;
  quartier?: string;
  landmark?: string;
  lang?: string;
}

/** Erreur d'API : code HTTP, raison donnée par le serveur et données utiles à l'écran. */
export class ApiError extends Error {
  constructor(public status: number, public reason: string, public data: Record<string, unknown> = {}) {
    super(reason);
  }
}

interface CallOptions {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  /** Tente un renouvellement de session sur un 401, puis rejoue l'appel une fois. */
  renew?: boolean;
}

async function call<T>(path: string, { method = "GET", body, renew = false }: CallOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}/api${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network");
  }
  if (res.status === 401 && renew) {
    await call("/auth/refresh", { method: "POST" });
    return call<T>(path, { method, body });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof data.reason === "string" ? data.reason : res.status === 429 ? "limit" : "generic", data);
  return data as T;
}

/** Envoi d'un formulaire avec fichiers. Même renouvellement de session que `call`. */
async function callForm<T>(path: string, form: () => FormData, renew = true): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}/api${path}`, { method: "POST", credentials: "include", body: form() });
  } catch {
    throw new ApiError(0, "network");
  }
  if (res.status === 401 && renew) {
    await call("/auth/refresh", { method: "POST" });
    return callForm<T>(path, form, false);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof data.reason === "string" ? data.reason : res.status === 429 ? "limit" : "generic", data);
  return data as T;
}

/** Lecture d'un fichier privé (pièce du dossier collecteur) : il ne se lit qu'avec la session. */
async function callBlob(path: string, renew = true): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(`${base}/api${path}`, { credentials: "include" });
  } catch {
    throw new ApiError(0, "network");
  }
  if (res.status === 401 && renew) {
    await call("/auth/refresh", { method: "POST" });
    return callBlob(path, false);
  }
  if (!res.ok) throw new ApiError(res.status, "generic");
  return res.blob();
}

export type WasteType = "menagers" | "plastiques" | "encombrants" | "gravats" | "vegetaux" | "electroniques" | "dangereux";
export type Volume = "sacs" | "brouette" | "camion";
export type Place = "voie_publique" | "caniveau" | "ecole";
export type Hazard = "medical" | "chimique" | "piles" | "inconnu";
export type ReportStatus = "en_verification" | "valide" | "assigne" | "nettoye" | "rejete" | "doublon";

export interface Report {
  id: string;
  lat: number;
  lng: number;
  quartier?: string;
  landmark?: string;
  photos: string[];
  types: WasteType[];
  volume: Volume;
  status: ReportStatus;
  rejectionReason?: string;
  confirmations: number;
  createdAt: string;
  /** Nettoyage vérifié par l'équipe : la photo « après », l'heure et le collecteur (« Ibrahim T. »). */
  cleaned?: { photo: string; at: string; by?: string };
  /** Réponse de l'auteur à « Le nettoyage est-il complet ? ». */
  feedback?: { complete: boolean };
}

/** Mission Instawaste proposée à un collecteur : la fiche publique du dépôt, et la distance en mètres. */
export interface MissionCard {
  id: string;
  lat: number;
  lng: number;
  types: WasteType[];
  volume: Volume;
  place?: Place;
  quartier?: string;
  createdAt: string;
  distance?: number;
}

/** Photo « après » : en cours de vérification, ou refusée avec le motif de l'équipe. */
export type ProofState = { status: "pending"; at: string } | { status: "refused"; reason: string } | null;

/** Mission acceptée : le repère et les photos d'origine servent à trouver le dépôt. */
export interface Mission extends MissionCard {
  landmark?: string;
  photos: string[];
  assignedAt: string;
  proof: ProofState;
}

/** Distance maximale entre le collecteur et le dépôt pour envoyer la preuve, en mètres. */
export const PROOF_RADIUS_M = 50;

/** Dossier collecteur (écrans A7 et A8) : quatre photos, le véhicule et le compte Mobile Money. */
export type DocumentKind = "idFront" | "idBack" | "portrait" | "vehicle";
export type VehicleType = "pousse_pousse" | "tricycle" | "camion";
export type MomoOperator = "mtn" | "orange";
export type DossierStatus = "brouillon" | "envoye" | "a_completer" | "valide" | "rejete";
export interface Momo { operator: MomoOperator; number: string; holder: string }
export interface Dossier {
  status: DossierStatus;
  /** `redo` : l'équipe demande de refaire cette photo. */
  documents: Record<DocumentKind, { at: string; redo?: boolean } | null>;
  vehicleType: VehicleType | null;
  momo: Momo | null;
  /** Ce qu'il manque avant de pouvoir envoyer le dossier. */
  missing: (DocumentKind | "vehicleType" | "momo")[];
  submittedAt?: string;
  /** Message de l'équipe : la correction demandée, ou le motif du rejet. */
  message?: string;
}

export interface NearbyReport { id: string; types: WasteType[]; confirmations: number; createdAt: string; distance: number; mine: boolean }

export interface ReportDraft {
  lat: number;
  lng: number;
  accuracy: number;
  quartier?: string | null;
  landmark?: string;
  types: WasteType[];
  volume: Volume;
  place?: Place | null;
  hazard?: Hazard | null;
  comment?: string;
}

export interface CodeSent { channel: "whatsapp"; expiresIn: number; resendIn: number }
export type Verified =
  | { registered: true; user: User }
  | { registered: false; registrationToken: string; expiresIn: number };

export interface Registration {
  registrationToken: string;
  name: string;
  profile: Profile;
  quartier: string;
  landmark: string;
  lang: string;
  location?: Position | null;
}

export const api = {
  requestCode: (phone: string, lang: string) => call<CodeSent>("/auth/phone/request", { method: "POST", body: { phone, lang } }),
  verifyCode: (phone: string, code: string) => call<Verified>("/auth/phone/verify", { method: "POST", body: { phone, code } }),
  register: (data: Registration) => call<{ user: User; fromWaitlist: boolean }>("/auth/phone/register", { method: "POST", body: data }),
  me: () => call<{ user: User }>("/auth/me", { renew: true }),
  logout: () => call<{ message: string }>("/auth/logout", { method: "POST" }),
  nearbyReports: (lat: number, lng: number) => call<{ reports: NearbyReport[] }>(`/reports/nearby?lat=${lat}&lng=${lng}`, { renew: true }),
  /** `already` : la personne avait déjà confirmé ce dépôt. */
  confirmReport: (id: string) => call<{ confirmations: number; already?: boolean }>(`/reports/${id}/confirm`, { method: "POST", renew: true }),
  /** Carte publique : les signalements vérifiés par l'équipe, et les chiffres de la ville. */
  publicMap: () => call<{ reports: MapReport[]; stats: MapStats }>("/reports/map"),
  myReports: () => call<{ reports: Report[] }>("/reports/mine", { renew: true }),
  report: (id: string) => call<{ report: Report }>(`/reports/${id}`, { renew: true }),
  reportFeedback: (id: string, complete: boolean) => call<{ report: Report }>(`/reports/${id}/feedback`, { method: "POST", body: { complete }, renew: true }),
  /** Position arrondie à 100 m environ : elle ne sert qu'à classer les missions par distance. */
  missions: (from?: { lat: number; lng: number } | null) =>
    call<{ current: Mission[]; available: MissionCard[]; max: number }>(`/reports/missions${from ? `?lat=${from.lat.toFixed(3)}&lng=${from.lng.toFixed(3)}` : ""}`, { renew: true }),
  acceptMission: (id: string) => call<{ mission: Mission }>(`/reports/${id}/accept`, { method: "POST", renew: true }),
  declineMission: (id: string) => call<{ declined: boolean }>(`/reports/${id}/decline`, { method: "POST", renew: true }),
  releaseMission: (id: string) => call<{ released: boolean }>(`/reports/${id}/release`, { method: "POST", renew: true }),
  sendProof: (id: string, position: Position, photo: Blob) =>
    callForm<{ mission: Mission }>(`/reports/${id}/proof`, () => {
      const form = new FormData();
      form.append("data", JSON.stringify({ lat: position.lat, lng: position.lng, accuracy: position.accuracy }));
      form.append("photo", photo, "apres.jpg");
      return form;
    }),
  dossier: () => call<{ dossier: Dossier }>("/dossiers/mine", { renew: true }),
  dossierUpdate: (changes: { vehicleType?: VehicleType; momo?: Momo }) => call<{ dossier: Dossier }>("/dossiers/mine", { method: "PATCH", body: changes, renew: true }),
  dossierSubmit: () => call<{ dossier: Dossier }>("/dossiers/mine/submit", { method: "POST", renew: true }),
  dossierUpload: (kind: DocumentKind, photo: Blob) =>
    callForm<{ dossier: Dossier }>(`/dossiers/mine/documents/${kind}`, () => {
      const form = new FormData();
      form.append("photo", photo, `${kind}.jpg`);
      return form;
    }),
  dossierDocument: (kind: DocumentKind) => callBlob(`/dossiers/mine/documents/${kind}`),
  createReport: (draft: ReportDraft, photos: Blob[]) =>
    callForm<{ report: Report }>("/reports", () => {
      const form = new FormData();
      form.append("data", JSON.stringify(draft));
      photos.forEach((photo, i) => form.append("photos", photo, `photo-${i + 1}.jpg`));
      return form;
    }),
};
