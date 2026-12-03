import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface LatLng { lat: number; lng: number }
export interface MapMarker extends LatLng {
  id: string;
  /** Couleur du repère : nom d'une variable CSS de jeton, par exemple "--color-bg-eco". */
  colorVar?: string;
  label?: string;
}

export interface MapViewProps {
  /** Point sur lequel centrer la carte. La carte s'y replace quand il change. */
  center: LatLng;
  /** À changer pour recentrer sur le même point, quand la personne a déplacé la carte entre-temps. */
  recenterKey?: number;
  zoom?: number;
  /**
   * "view" : lecture seule. "tap" : un appui place le repère.
   * "center" : un repère fixe au milieu, on déplace la carte dessous.
   */
  mode?: "view" | "tap" | "center";
  /** Repère principal, avec son cercle de précision en mètres (modes "view" et "tap"). */
  position?: (LatLng & { accuracy?: number }) | null;
  markers?: MapMarker[];
  /** Repère mis en avant : plus grand, cerclé de sombre. */
  selectedId?: string | null;
  /** Zoom à la molette. À réserver aux cartes pleine page : ailleurs, il gêne le défilement. */
  wheelZoom?: boolean;
  /** Coin des boutons de zoom, à déplacer quand un panneau recouvre le coin par défaut. */
  zoomPosition?: "topleft" | "topright" | "bottomleft" | "bottomright";
  onPick?: (lat: number, lng: number) => void;
  onMarkerClick?: (id: string) => void;
  label: string;
  className?: string;
}

// Fonds de carte : ceux d'OpenStreetMap conviennent aux essais. En production, renseigner
// VITE_MAP_TILES_URL (et VITE_MAP_ATTRIBUTION) avec ceux du fournisseur retenu.
const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const TILES_URL = env.VITE_MAP_TILES_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = env.VITE_MAP_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const cssVar = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** Carte Leaflet. À charger à la demande (React.lazy) : elle pèse environ 45 Ko compressés. */
export default function MapView({ center, recenterKey, zoom = 15, mode = "view", position, markers, selectedId, wheelZoom = false, zoomPosition = "topleft", onPick, onMarkerClick, label, className }: MapViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const positionLayer = useRef<L.LayerGroup | null>(null);
  const markerLayer = useRef<L.LayerGroup | null>(null);
  const handlers = useRef({ onPick, onMarkerClick, mode });
  handlers.current = { onPick, onMarkerClick, mode };

  // La carte est créée une seule fois.
  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, { scrollWheelZoom: wheelZoom, zoomControl: false }).setView([center.lat, center.lng], zoom);
    L.control.zoom({ position: zoomPosition }).addTo(map);
    L.tileLayer(TILES_URL, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map);
    positionLayer.current = L.layerGroup().addTo(map);
    markerLayer.current = L.layerGroup().addTo(map);
    map.on("click", (e) => { if (handlers.current.mode === "tap") handlers.current.onPick?.(e.latlng.lat, e.latlng.lng); });
    map.on("moveend", () => { if (handlers.current.mode === "center") { const c = map.getCenter(); handlers.current.onPick?.(c.lat, c.lng); } });
    mapRef.current = map;
    // Leaflet ne suit que la taille de la fenêtre : on le prévient quand un panneau voisin change celle de la carte.
    const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => map.invalidateSize());
    resize?.observe(ref.current);
    return () => { resize?.disconnect(); map.remove(); mapRef.current = null; };
  }, []);

  // Recentrage demandé par l'écran (position GPS trouvée, par exemple).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const current = map.getCenter();
    if (Math.abs(current.lat - center.lat) > 1e-6 || Math.abs(current.lng - center.lng) > 1e-6) map.setView([center.lat, center.lng], Math.max(map.getZoom(), zoom));
  }, [center.lat, center.lng, zoom, recenterKey]);

  useEffect(() => {
    const layer = positionLayer.current;
    if (!layer) return;
    layer.clearLayers();
    if (!position) return;
    const at: L.LatLngTuple = [position.lat, position.lng];
    const brand = cssVar("--color-bg-brand", "#024ccf");
    if (position.accuracy && position.accuracy > 0) L.circle(at, { radius: Math.min(position.accuracy, 1000), color: brand, weight: 1, fillOpacity: 0.12, interactive: false }).addTo(layer);
    L.circleMarker(at, { radius: 8, color: "#ffffff", weight: 3, fillColor: brand, fillOpacity: 1, interactive: false }).addTo(layer);
  }, [position?.lat, position?.lng, position?.accuracy]);

  useEffect(() => {
    const layer = markerLayer.current;
    if (!layer) return;
    layer.clearLayers();
    const ink = cssVar("--color-bg-ink", "#031a26");
    for (const m of markers ?? []) {
      const selected = m.id === selectedId;
      const marker = L.circleMarker([m.lat, m.lng], { radius: selected ? 13 : 9, color: selected ? ink : "#ffffff", weight: 3, fillColor: cssVar(m.colorVar ?? "--color-bg-brand", "#024ccf"), fillOpacity: 1 }).addTo(layer);
      if (m.label) marker.bindTooltip(m.label);
      marker.on("click", () => handlers.current.onMarkerClick?.(m.id));
      if (selected) marker.bringToFront();
    }
  }, [markers, selectedId]);

  return (
    <div className={`relative isolate overflow-hidden ${className ?? ""}`}>
      <div ref={ref} role={mode === "view" ? "group" : "application"} aria-label={label} className={`size-full ${mode === "tap" ? "cursor-crosshair" : ""}`} style={{ width: "100%", height: "100%" }} />
      {mode === "center" ? (
        // Repère fixe : sa pointe marque le centre de la carte.
        <svg aria-hidden="true" width="36" height="44" viewBox="0 0 36 44" style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -100%)", zIndex: 500, pointerEvents: "none" }}>
          <path d="M18 43C18 43 34 27.5 34 17A16 16 0 1 0 2 17C2 27.5 18 43 18 43Z" fill="var(--color-bg-danger, #d02b31)" stroke="#fff" strokeWidth="3" />
          <circle cx="18" cy="17" r="5.5" fill="#fff" />
        </svg>
      ) : null}
    </div>
  );
}
