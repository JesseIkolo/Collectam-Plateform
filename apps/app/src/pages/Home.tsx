import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, ChevronRight, LocateFixed, MapPin, Menu, Truck, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { Badge, BottomSheet, Button, cn, FilterBar, IconButton, Skeleton, Spinner, type BadgeTone } from "@collectam/ui";
import { DOUALA, locate, nearestQuartier, QUARTIER_COORDS, type Position } from "@collectam/geo";
import { filterByType, KIND_COLOR, kindOf, MARKER_KINDS, WASTE_TYPES, type MapReport, type MapStats, type MarkerKind, type WasteType } from "@collectam/map/reports";
import { api, ApiError, type Report, type User } from "../lib/api";
import { useAuth } from "../lib/auth";
import { relative } from "./ReportWizard";

const MapView = lazy(() => import("@collectam/map"));

/** Famille d'un repère dans l'application : celles de la carte publique, et « en vérification » pour mes signalements. */
export type PointKind = MarkerKind | "pending";

/** Où en est le dépôt. Le danger n'est pas une étape : il s'ajoute à celle en cours. */
export type PointStage = Exclude<PointKind, "danger">;

/** Point affiché sur la carte d'accueil. */
export interface HomePoint {
  id: string;
  lat: number;
  lng: number;
  types: WasteType[];
  quartier?: string;
  createdAt: string;
  /** Famille du repère : sa couleur sur la carte. */
  kind: PointKind;
  stage: PointStage;
  mine: boolean;
}

/**
 * Points de la carte : les signalements publics, plus les miens encore en vérification.
 * Ces derniers ne sont visibles que par leur auteur, le temps que l'équipe les contrôle.
 */
export function pointsOf(publicReports: MapReport[], mine: Report[]): HomePoint[] {
  const mineIds = new Set(mine.map((r) => r.id));
  const pending = mine
    .filter((r) => r.status === "en_verification")
    .map((r): HomePoint => ({ id: r.id, lat: r.lat, lng: r.lng, types: r.types, quartier: r.quartier, createdAt: r.createdAt, kind: "pending", stage: "pending", mine: true }));
  const visible = publicReports.map((r): HomePoint => ({
    id: r.id, lat: r.lat, lng: r.lng, types: r.types, quartier: r.quartier, createdAt: r.createdAt,
    kind: kindOf(r),
    stage: r.status === "nettoye" ? "cleaned" : r.status === "assigne" ? "assigned" : "reported",
    mine: mineIds.has(r.id),
  }));
  return [...pending, ...visible];
}

const COLOR: Record<PointKind, string> = { ...KIND_COLOR, pending: "--color-icon-secondary" };
const TONE: Record<PointStage, BadgeTone> = { reported: "warning", assigned: "info", cleaned: "success", pending: "neutral" };
// Mêmes couleurs que les repères de la carte.
const DOT: Record<PointKind, string> = {
  reported: "bg-[var(--color-text-warning)]",
  assigned: "bg-brand",
  cleaned: "bg-eco",
  danger: "bg-danger",
  pending: "bg-[var(--color-icon-secondary)]",
};

const row = "ct-state ct-focus flex min-h-[56px] items-center justify-between rounded-lg border border-default bg-surface px-16 text-label-l text-primary";

/**
 * Vue de départ : le quartier du compte quand on le connaît, sinon la ville.
 * `zoom` est un minimum (0 garde le zoom en cours) et `key` change à chaque recentrage demandé.
 */
function startView(quartier?: string) {
  const known = quartier ? QUARTIER_COORDS.find((q) => q.name.toLowerCase() === quartier.trim().toLowerCase()) : undefined;
  return known ? { lat: known.lat, lng: known.lng, zoom: 14, key: 0 } : { ...DOUALA, zoom: 13, key: 0 };
}

/** Figma : S0 · Instawaste · carte mobile. Accueil de l'application. */
export default function Home() {
  const { user } = useAuth();
  // La vue de départ dépend du quartier du compte : la carte attend de le connaître.
  return user ? <HomeMap user={user} /> : null;
}

function HomeMap({ user }: { user: User }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  // undefined : chargement ; null : l'API n'a pas répondu.
  const [data, setData] = useState<{ reports: MapReport[]; stats: MapStats } | null | undefined>(undefined);
  const [mine, setMine] = useState<Report[]>([]);
  const [type, setType] = useState<WasteType | "all">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState(() => startView(user.quartier));
  const [position, setPosition] = useState<Position | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmed, setConfirmed] = useState<Record<string, "done" | "already">>({});
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const pointTitle = useRef<HTMLHeadingElement>(null);

  const load = useCallback(() => {
    setData(undefined);
    api.publicMap().then(setData).catch(() => setData(null));
    // Sans mes signalements, la carte reste utile : on n'affiche pas d'erreur pour eux.
    api.myReports().then((r) => setMine(r.reports)).catch(() => {});
  }, []);
  useEffect(load, [load]);

  const points = useMemo(() => pointsOf(data?.reports ?? [], mine), [data, mine]);
  const visible = useMemo(() => filterByType(points, type), [points, type]);
  const selected = points.find((p) => p.id === selectedId) ?? null;

  const typeNames = useCallback((types: WasteType[]) => types.map((x) => t(`report.type.${x}`)).join(" · "), [t]);
  const placeName = useCallback((quartier?: string) => quartier || t("home.city"), [t]);
  const markers = useMemo(
    () => visible.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, colorVar: COLOR[p.kind], label: `${placeName(p.quartier)} · ${typeNames(p.types)}` })),
    [visible, placeName, typeNames],
  );

  // La fiche vient de s'afficher : on y amène le lecteur d'écran.
  useEffect(() => {
    if (selectedId) pointTitle.current?.focus();
  }, [selectedId]);

  const filter = (next: WasteType | "all") => {
    setType(next);
    if (selected && next !== "all" && !selected.types.includes(next)) setSelectedId(null);
  };

  const select = (id: string) => {
    const point = points.find((p) => p.id === id);
    if (!point) return;
    setSelectedId(id);
    setConfirmError("");
    // La fiche réduit la carte : on y garde le repère choisi au centre.
    setView((v) => ({ lat: point.lat, lng: point.lng, zoom: 0, key: v.key + 1 }));
  };

  const findMe = async () => {
    setLocating(true);
    setGeoError("");
    try {
      const found = await locate();
      if (!nearestQuartier(found)) return setGeoError(t("home.geoOutside"));
      setPosition(found);
      setView((v) => ({ lat: found.lat, lng: found.lng, zoom: 16, key: v.key + 1 }));
    } catch (reason) {
      setGeoError(t(reason === "denied" || reason === "blocked" ? "home.geoDenied" : "home.geoFailed"));
    } finally {
      setLocating(false);
    }
  };

  const confirm = async (id: string) => {
    setConfirming(true);
    setConfirmError("");
    try {
      const { already } = await api.confirmReport(id);
      setConfirmed((c) => ({ ...c, [id]: already ? "already" : "done" }));
    } catch (err) {
      setConfirmError(t(err instanceof ApiError && err.reason === "network" ? "errors.network" : "errors.generic"));
    } finally {
      setConfirming(false);
    }
  };

  const here = position ? nearestQuartier(position) : user.quartier;
  const when = (iso: string) => new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" }).format(...relative(iso));
  const filters = [{ value: "all" as const, label: t("home.all") }, ...WASTE_TYPES.map((x) => ({ value: x, label: t(`report.type.${x}`) }))];
  const kinds: PointKind[] = points.some((p) => p.kind === "pending") ? [...MARKER_KINDS, "pending"] : MARKER_KINDS;
  // Tant que le dépôt est sur place, on peut confirmer l'avoir vu et le danger reste d'actualité.
  const open = selected ? selected.stage !== "cleaned" : false;
  const dangerous = open && !!selected?.types.includes("dangereux");

  return (
    <main className="mx-auto flex h-[100dvh] w-full max-w-[480px] flex-col overflow-hidden bg-canvas">
      <div className="relative min-h-0 flex-1">
        <Suspense fallback={<Skeleton className="size-full rounded-none" />}>
          <MapView
            center={view}
            zoom={view.zoom}
            recenterKey={view.key}
            position={position}
            markers={markers}
            selectedId={selectedId}
            onMarkerClick={select}
            wheelZoom
            zoomPosition="bottomright"
            label={t("home.mapLabel", { count: visible.length })}
            // Le panneau du bas recouvre 16 px de carte : on remonte d'autant les boutons et la mention des sources.
            className="size-full [&_.leaflet-bottom]:bottom-16"
          />
        </Suspense>

        {/* Le haut de la carte laisse passer les gestes entre ses éléments. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-4 pt-[max(12px,env(safe-area-inset-top))]">
          <header className="pointer-events-auto mx-16 flex h-[56px] items-center gap-12 rounded-full bg-surface pl-16 pr-8 shadow-elevation-2">
            <MapPin size={20} className="shrink-0 text-icon-secondary" aria-hidden="true" />
            <h1 className="min-w-0 flex-1 truncate text-body-l text-primary">
              <span className="sr-only">{t("home.mapTitle")} · </span>
              {here ? t("home.place", { quartier: here }) : t("home.city")}
            </h1>
            <IconButton label={t("home.menu")} icon={<Menu size={20} />} onClick={() => setMenuOpen(true)} />
          </header>
          <FilterBar label={t("home.filter")} options={filters} value={type} onValueChange={filter} className="pointer-events-auto flex-nowrap overflow-x-auto px-16 py-4 [scrollbar-width:none]" />
        </div>

        <IconButton
          label={t("home.locate")}
          icon={locating ? <Spinner size={20} /> : <LocateFixed size={20} />}
          variant="secondary"
          size="l"
          disabled={locating}
          onClick={findMe}
          className="absolute bottom-[32px] left-16 z-10 shadow-elevation-2"
        />
      </div>

      <div className="relative z-10 -mt-16 flex flex-col gap-16 rounded-t-xl bg-surface px-20 pb-[max(24px,env(safe-area-inset-bottom))] pt-20 shadow-elevation-3">
        {selected ? (
          <section aria-label={t("home.point")} className="flex flex-col gap-12">
            <div className="flex items-start justify-between gap-12">
              <div className="flex flex-wrap gap-8 pt-8">
                <Badge tone={TONE[selected.stage]}>{t(`home.kind.${selected.stage}`)}</Badge>
                {dangerous ? <Badge tone="danger">{t("home.kind.danger")}</Badge> : null}
              </div>
              <IconButton label={t("home.close")} icon={<X size={20} />} onClick={() => setSelectedId(null)} className="-mr-8" />
            </div>
            <div className="flex flex-col gap-4">
              <h2 ref={pointTitle} tabIndex={-1} className="font-display text-heading-h4 text-primary outline-none">{typeNames(selected.types)}</h2>
              <p className="text-body-s text-secondary">{placeName(selected.quartier)} · {t("home.reportedAgo", { when: when(selected.createdAt) })}</p>
              {selected.mine ? <p className="text-caption text-secondary">{t(selected.stage === "pending" ? "home.pendingNote" : "home.mine")}</p> : null}
            </div>
            {dangerous ? <p className="rounded-md bg-danger-subtle p-12 text-body-s text-danger">{t("home.dangerNote")}</p> : null}
            {open && !selected.mine ? (
              confirmed[selected.id] ? (
                <p role="status" className="rounded-md bg-eco-subtle p-12 text-body-s text-primary">
                  {confirmed[selected.id] === "already" ? t("home.seenAlready") : <><strong>{t("report.confirmedTitle")}.</strong> {t("report.confirmedText")}</>}
                </p>
              ) : (
                <>
                  <Button variant="secondary" fullWidth loading={confirming} onClick={() => confirm(selected.id)}>{t("home.seen")}</Button>
                  {confirmError ? <p role="alert" className="text-caption text-danger">{confirmError}</p> : null}
                </>
              )
            ) : null}
          </section>
        ) : (
          <section aria-label={t("home.summary")} className="flex flex-col gap-12">
            {data === undefined ? (
              <div className="flex flex-col gap-12" role="status" aria-label={t("home.loading")}>
                <Skeleton className="h-[44px] w-full" />
                <Skeleton className="h-16 w-[220px]" />
              </div>
            ) : data === null ? (
              <div className="flex flex-col items-start gap-8">
                <p role="alert" className="text-body-s text-danger">{t("home.error")}</p>
                <Button variant="secondary" size="m" onClick={load}>{t("home.retry")}</Button>
              </div>
            ) : points.length === 0 ? (
              <div className="flex flex-col gap-4">
                <h2 className="text-label-l text-primary">{t("home.emptyTitle")}</h2>
                <p className="text-body-s text-secondary">{t("home.emptyText")}</p>
              </div>
            ) : (
              <>
                <h2 className="text-label-l text-primary">{t("home.statsTitle")}</h2>
                <dl className="grid grid-cols-3 gap-12">
                  {(["reported", "cleaned", "quartiers"] as const).map((key) => (
                    <div key={key} className="flex flex-col-reverse">
                      <dt className="text-caption text-secondary">{t(`home.stat.${key}`)}</dt>
                      <dd className="font-display text-heading-h4 text-primary">{data.stats[key].toLocaleString(i18n.language)}</dd>
                    </div>
                  ))}
                </dl>
                {visible.length === 0 ? (
                  <p role="status" className="text-body-s text-secondary">{t("home.emptyFilter")}</p>
                ) : (
                  <ul aria-label={t("home.legend")} className="flex flex-wrap gap-x-12 gap-y-4 text-caption text-secondary">
                    {kinds.map((kind) => (
                      <li key={kind} className="flex items-center gap-4">
                        <span aria-hidden="true" className={cn("size-8 rounded-full", DOT[kind])} /> {t(`home.kind.${kind}`)}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        )}
        {geoError ? <p role="alert" className="text-caption text-danger">{geoError}</p> : null}
        {/* Toujours visible, quel que soit le contenu du panneau. */}
        <Button size="l" fullWidth onClick={() => navigate("/signaler")} icon={<Camera size={20} />}>{t("home.report")}</Button>
      </div>

      <BottomSheet open={menuOpen} onOpenChange={setMenuOpen} title={t("home.hello", { name: user.firstName ?? user.name })} description={user.quartier}>
        <div className="flex flex-col gap-12">
          <nav aria-label={t("home.menu")} className="flex flex-col gap-8">
            {user.role === "collector" ? <Link to="/missions" className={row}>{t("home.missions")} <ChevronRight size={20} className="text-icon-secondary" aria-hidden="true" /></Link> : null}
            {user.role === "collector" ? <Link to="/dossier" className={row}>{t("home.dossier")} <ChevronRight size={20} className="text-icon-secondary" aria-hidden="true" /></Link> : null}
            <Link to="/signalements" className={row}>{t("home.myReports")} <ChevronRight size={20} className="text-icon-secondary" aria-hidden="true" /></Link>
            <Link to="/profil" className={row}>{t("home.account")} <ChevronRight size={20} className="text-icon-secondary" aria-hidden="true" /></Link>
          </nav>
          <div className="flex gap-12 rounded-lg bg-brand-subtle p-16">
            <Truck size={20} className="mt-2 shrink-0 text-brand" aria-hidden="true" />
            <div className="flex flex-col gap-4">
              <span className="text-label-m text-primary">{t("home.soonTitle")}</span>
              <span className="text-caption text-secondary">{user.quartier ? t("home.soonText", { quartier: user.quartier }) : t("home.soonTextNoQuartier")}</span>
            </div>
          </div>
        </div>
      </BottomSheet>
    </main>
  );
}
