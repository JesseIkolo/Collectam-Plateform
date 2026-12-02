export interface Position {
  lat: number;
  lng: number;
  /** Précision annoncée par l'appareil, en mètres. 0 quand le repère a été placé à la main. */
  accuracy: number;
}

/** Pourquoi la position n'a pas pu être utilisée. Clé de message dans la section « geo ». */
export type GeoFailure = "denied" | "blocked" | "unavailable" | "timeout" | "unsupported" | "outside";

/**
 * Centres approximatifs des quartiers de Douala, pour proposer un quartier à partir d'une position.
 * Valeurs indicatives, à vérifier sur le terrain avant le lancement : la personne peut toujours corriger.
 */
export const QUARTIER_COORDS: { name: string; lat: number; lng: number }[] = [
  { name: "Akwa", lat: 4.05, lng: 9.7 },
  { name: "Bali", lat: 4.035, lng: 9.705 },
  { name: "Bassa", lat: 4.03, lng: 9.75 },
  { name: "Bépanda", lat: 4.065, lng: 9.73 },
  { name: "Bonabéri", lat: 4.075, lng: 9.67 },
  { name: "Bonamoussadi", lat: 4.09, lng: 9.74 },
  { name: "Bonanjo", lat: 4.04, lng: 9.69 },
  { name: "Bonapriso", lat: 4.025, lng: 9.7 },
  { name: "Cité des Palmiers", lat: 4.07, lng: 9.76 },
  { name: "Deïdo", lat: 4.065, lng: 9.71 },
  { name: "Kotto", lat: 4.095, lng: 9.76 },
  { name: "Logbessou", lat: 4.1, lng: 9.79 },
  { name: "Logpom", lat: 4.095, lng: 9.775 },
  { name: "Makepe", lat: 4.08, lng: 9.755 },
  { name: "Ndogbong", lat: 4.05, lng: 9.755 },
  { name: "Ndokoti", lat: 4.045, lng: 9.74 },
  { name: "New Bell", lat: 4.03, lng: 9.715 },
  { name: "Nyalla", lat: 4.03, lng: 9.79 },
  { name: "PK8", lat: 4.06, lng: 9.77 },
  { name: "PK14", lat: 4.085, lng: 9.83 },
  { name: "Village", lat: 4.02, lng: 9.77 },
  { name: "Yassa", lat: 4.0, lng: 9.81 },
];

/** Centre de Douala, vue par défaut de la carte. */
export const DOUALA = { lat: 4.05, lng: 9.74 };
/** Au-delà de cette distance du centre, on ne propose pas de quartier. */
const MAX_KM_FROM_DOUALA = 30;

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Quartier le plus proche, ou null si la position est hors de Douala. */
export function nearestQuartier(position: { lat: number; lng: number }): string | null {
  if (distanceKm(position, DOUALA) > MAX_KM_FROM_DOUALA) return null;
  let best = QUARTIER_COORDS[0];
  for (const q of QUARTIER_COORDS) if (distanceKm(position, q) < distanceKm(position, best)) best = q;
  return best.name;
}

/** Message brut du navigateur pour le dernier échec. Affiché en développement seulement, pour le diagnostic. */
export let lastGeoErrorDetail = "";

function request(options: PositionOptions): Promise<Position> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      (err) => {
        lastGeoErrorDetail = `code ${err.code} · ${err.message}`;
        // Codes en chiffres (1 = refus, 3 = délai dépassé) : certaines extensions renvoient
        // un simple objet { code, message }, sans les constantes PERMISSION_DENIED et TIMEOUT.
        reject((err.code === 1 ? "denied" : err.code === 3 ? "timeout" : "unavailable") satisfies GeoFailure);
      },
      options,
    );
  });
}

/** Le site est-il autorisé à lire la position ? null si le navigateur ne sait pas le dire. */
async function sitePermission(): Promise<PermissionState | null> {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state;
  } catch {
    return null;
  }
}

/**
 * Demande la position à l'appareil. Le navigateur affiche sa propre demande d'autorisation.
 * Premier essai précis (GPS) ; s'il échoue sans refus, second essai par Wi-Fi ou réseau,
 * seul mode disponible sur la plupart des ordinateurs.
 * Un refus alors que le site est autorisé vient d'ailleurs (extension, réglages de l'appareil) : « blocked ».
 */
export async function locate(): Promise<Position> {
  if (typeof navigator === "undefined" || !navigator.geolocation) throw "unsupported" satisfies GeoFailure;
  try {
    return await request({ enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
  } catch (reason) {
    if (reason === "denied") throw ((await sitePermission()) === "granted" ? "blocked" : "denied") satisfies GeoFailure;
    return request({ enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
  }
}
