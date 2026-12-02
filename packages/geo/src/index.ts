export interface Position {
  lat: number;
  lng: number;
  /** Précision annoncée par l'appareil, en mètres. 0 quand le repère a été placé à la main. */
  accuracy: number;
}

/** Pourquoi la position n'a pas pu être utilisée. Clé de message dans la section « geo ». */
export type GeoFailure = "denied" | "blocked" | "unavailable" | "timeout" | "unsupported" | "outside";

/**
 * Centres des quartiers de Douala, pour proposer un quartier à partir d'une position.
 * Source : OpenStreetMap (Nominatim), relevé le 2 décembre 2026. © contributeurs OpenStreetMap, licence ODbL.
 * À confirmer sur le terrain : Kotto est la moyenne de trois lieux nommés « Kotto », et PK14 est
 * très proche de Logbessou dans OpenStreetMap. La personne peut toujours corriger le quartier proposé.
 */
export const QUARTIER_COORDS: { name: string; lat: number; lng: number }[] = [
  { name: "Akwa", lat: 4.0525, lng: 9.6963 },
  { name: "Bali", lat: 4.04, lng: 9.693 },
  { name: "Bassa", lat: 4.0459, lng: 9.729 },
  { name: "Bépanda", lat: 4.0565, lng: 9.7227 },
  { name: "Bonabéri", lat: 4.0822, lng: 9.665 },
  { name: "Bonamoussadi", lat: 4.0944, lng: 9.7394 },
  { name: "Bonanjo", lat: 4.043, lng: 9.6865 },
  { name: "Bonapriso", lat: 4.0256, lng: 9.693 },
  { name: "Cité des Palmiers", lat: 4.0543, lng: 9.7641 },
  { name: "Deïdo", lat: 4.0638, lng: 9.7152 },
  { name: "Kotto", lat: 4.0938, lng: 9.7577 },
  { name: "Logbessou", lat: 4.0811, lng: 9.797 },
  { name: "Logpom", lat: 4.0769, lng: 9.7712 },
  { name: "Makepe", lat: 4.0638, lng: 9.741 },
  { name: "Ndogbong", lat: 4.0645, lng: 9.7521 },
  { name: "Ndokoti", lat: 4.0434, lng: 9.7437 },
  { name: "New Bell", lat: 4.0315, lng: 9.7058 },
  { name: "Nyalla", lat: 4.0334, lng: 9.7744 },
  { name: "PK8", lat: 4.047, lng: 9.7578 },
  { name: "PK14", lat: 4.0788, lng: 9.7937 },
  { name: "Village", lat: 4.0118, lng: 9.7294 },
  { name: "Yassa", lat: 3.9913, lng: 9.8104 },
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
