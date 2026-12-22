const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

/** Adresse complète d'un fichier servi par l'API (photo d'un signalement). */
export const fileUrl = (path: string) => `${base}${path}`;

export interface User {
  id: string;
  name: string;
  firstName?: string;
  phone: string;
  role: string;
  profile?: string;
}

/** Erreur d'API : code HTTP, raison donnée par le serveur et données utiles à l'écran. */
export class ApiError extends Error {
  constructor(public status: number, public reason: string, public data: Record<string, unknown> = {}) {
    super(reason);
  }
}

async function call<T>(path: string, { method = "GET", body, renew = false }: { method?: "GET" | "POST" | "PATCH"; body?: unknown; renew?: boolean } = {}): Promise<T> {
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
  if (!res.ok) throw new ApiError(res.status, typeof data.reason === "string" ? data.reason : "generic", data);
  return data as T;
}

/** Lecture d'un fichier privé (pièce d'un dossier collecteur) : il ne se lit qu'avec la session. */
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

export type LoginResult =
  | { twoFactor: false; user: User }
  | { twoFactor: true; challengeToken: string; maskedPhone: string; resendIn: number };

export type WasteType = "menagers" | "plastiques" | "encombrants" | "gravats" | "vegetaux" | "electroniques" | "dangereux";
export type Volume = "sacs" | "brouette" | "camion";
export type Place = "voie_publique" | "caniveau" | "ecole";
export type Hazard = "medical" | "chimique" | "piles" | "inconnu";
export type ReportStatus = "en_verification" | "valide" | "assigne" | "nettoye" | "rejete" | "doublon";

/** Signalement tel que le voit l'équipe : avec ses photos, son auteur et l'historique de celui-ci. */
export interface ModerationReport {
  id: string;
  lat: number;
  lng: number;
  /** Précision annoncée par l'appareil, en mètres ; 0 quand le repère a été placé à la main. */
  accuracy: number;
  quartier?: string;
  landmark?: string;
  photos: string[];
  types: WasteType[];
  volume: Volume;
  place?: Place;
  hazard?: Hazard;
  comment?: string;
  status: ReportStatus;
  rejectionReason?: string;
  confirmations: number;
  createdAt: string;
  reporter: { name: string; profile?: string; total: number; validated: number } | null;
  /** Collecteur qui a accepté la mission. */
  collector?: { name: string } | null;
  /** Photo « après » qui attend la vérification de l'équipe, avec la distance au dépôt à l'envoi. */
  proof?: { photo: string; distance: number; accuracy: number; at: string } | null;
  /** Nettoyage vérifié : la photo « après », son heure et le collecteur. */
  cleaned?: { photo: string; at: string; by?: string };
  /** Réponse de l'auteur à « Le nettoyage est-il complet ? ». */
  feedback?: { complete: boolean };
}
/** Files de la modération : une par statut, plus celle des photos « après » à vérifier. */
export type Queue = ReportStatus | "preuves";
export type ProofDecision = { decision: "accept" } | { decision: "refuse"; reason: string };
export interface ReportList { reports: ModerationReport[]; counts: Record<ReportStatus, number>; proofs?: number; contested?: number }
export interface NearbyReport { id: string; quartier?: string; types: WasteType[]; status: ReportStatus; confirmations: number; createdAt: string; distance: number }
export type Decision = { status: "valide" } | { status: "rejete"; reason: string } | { status: "doublon"; duplicateOf: string };

/** Dossier collecteur tel que le voit l'équipe (flow 13, écran R2). Les photos se lisent une à une, avec la session. */
export type DocumentKind = "idFront" | "idBack" | "portrait" | "vehicle";
export type VehicleType = "pousse_pousse" | "tricycle" | "camion";
/** Files de l'équipe : un brouillon n'a pas été envoyé, il n'y figure pas. */
export type DossierStatus = "envoye" | "a_completer" | "valide" | "rejete";
export interface CollectorDossier {
  id: string;
  status: DossierStatus;
  /** `redo` : l'équipe a demandé de refaire cette photo. */
  documents: Record<DocumentKind, { at: string; redo?: boolean } | null>;
  vehicleType: VehicleType | null;
  momo: { operator: "mtn" | "orange"; number: string; holder: string } | null;
  submittedAt?: string;
  reviewedAt?: string;
  /** Message lu par le collecteur : la correction demandée, ou le motif du rejet. */
  message?: string;
  collector: { name: string; phone: string; phoneVerified: boolean; quartier?: string; createdAt: string } | null;
}
export type DossierDecision =
  | { decision: "approve" }
  | { decision: "request"; message: string; documents: DocumentKind[] }
  | { decision: "reject"; message: string };
export interface DossierList { dossiers: CollectorDossier[]; counts: Record<DossierStatus, number> }

/** Rayon de recherche de l'original d'un doublon, en mètres. */
export const DUPLICATE_SEARCH_M = 150;

export const api = {
  login: (phone: string, password: string, remember: boolean, lang: string) => call<LoginResult>("/auth/web/login", { method: "POST", body: { phone, password, remember, lang } }),
  verify: (challengeToken: string, code: string, trustDevice: boolean) => call<{ user: User }>("/auth/web/verify", { method: "POST", body: { challengeToken, code, trustDevice } }),
  resend: (challengeToken: string, lang: string) => call<{ resendIn: number }>("/auth/web/resend", { method: "POST", body: { challengeToken, lang } }),
  requestReset: (phone: string, lang: string) => call<{ maskedPhone: string; resendIn: number }>("/auth/web/password/request", { method: "POST", body: { phone, lang } }),
  resetPassword: (phone: string, code: string, password: string) => call<{ user: User }>("/auth/web/password/reset", { method: "POST", body: { phone, code, password } }),
  me: () => call<{ user: User }>("/auth/me", { renew: true }),
  logout: () => call<{ message: string }>("/auth/logout", { method: "POST" }),
  reports: (queue: Queue) => call<ReportList>(queue === "preuves" ? "/reports?queue=preuves" : `/reports?status=${queue}`, { renew: true }),
  reviewProof: (id: string, decision: ProofDecision) => call<{ report: { id: string; status: ReportStatus } }>(`/reports/${id}/proof`, { method: "PATCH", body: decision, renew: true }),
  review: (id: string, decision: Decision) => call<{ report: { id: string; status: ReportStatus } }>(`/reports/${id}/status`, { method: "PATCH", body: decision, renew: true }),
  dossiers: (status: DossierStatus) => call<DossierList>(`/dossiers?status=${status}`, { renew: true }),
  dossierDocument: (id: string, kind: DocumentKind) => callBlob(`/dossiers/${id}/documents/${kind}`),
  reviewDossier: (id: string, decision: DossierDecision) => call<{ dossier: { id: string; status: DossierStatus } }>(`/dossiers/${id}`, { method: "PATCH", body: decision, renew: true }),
  nearbyReports: (lat: number, lng: number) => call<{ reports: NearbyReport[] }>(`/reports/nearby?lat=${lat}&lng=${lng}&radius=${DUPLICATE_SEARCH_M}`, { renew: true }),
};

/** Comptes admis dans la console : équipe Collectam et entreprises. */
/** Équipe Collectam : seule à modérer. */
export const isStaff = (user: User) => ["admin", "manager"].includes(user.role);

export const isProfessional = (user: User) => ["admin", "manager"].includes(user.role) || user.profile === "entreprise";
