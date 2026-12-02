import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { DOUALA, type Position } from "@collectam/geo";

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export interface LocationMapProps {
  /** Position à afficher. Sans position, la carte montre Douala. */
  position: Position | null;
  label: string;
  /** Si fourni, un appui sur la carte place le repère à cet endroit. */
  onPick?: (lat: number, lng: number) => void;
}

/** Carte de la position (Leaflet, fonds OpenStreetMap). Chargée à la demande. */
export default function LocationMap({ position, label, onPick }: LocationMapProps) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  // La carte est créée une seule fois.
  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, { scrollWheelZoom: false }).setView([DOUALA.lat, DOUALA.lng], 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    map.on("click", (e) => pickRef.current?.(e.latlng.lat, e.latlng.lng));
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // Le repère suit la position.
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!position) return;
    const center: L.LatLngTuple = [position.lat, position.lng];
    const brand = cssVar("--color-bg-brand") || "#024ccf";
    if (position.accuracy > 0) L.circle(center, { radius: Math.min(position.accuracy, 1000), color: brand, weight: 1, fillOpacity: 0.12, interactive: false }).addTo(layer);
    L.circleMarker(center, { radius: 8, color: "#ffffff", weight: 3, fillColor: brand, fillOpacity: 1, interactive: false }).addTo(layer);
    map.setView(center, Math.max(map.getZoom(), 15));
  }, [position?.lat, position?.lng, position?.accuracy]);

  return <div ref={ref} role={onPick ? "application" : "img"} aria-label={label} className={`isolate h-[220px] w-full overflow-hidden rounded-md border border-default ${onPick ? "cursor-crosshair" : ""}`} />;
}
