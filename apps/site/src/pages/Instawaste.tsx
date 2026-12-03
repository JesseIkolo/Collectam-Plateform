import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Camera, Check, Share2, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { Badge, Button, cn, Eyebrow, FilterBar, IconButton, Skeleton, type BadgeTone } from "@collectam/ui";
import { DOUALA } from "@collectam/geo";
import { SiteFooter } from "../components/Sections";
import { SiteHeader } from "../components/SiteHeader";
import { WaitlistDialog } from "../components/WaitlistDialog";
import { ago, APP_URL, filterByType, getMap, getMapPoint, KIND_COLOR, kindOf, stepsDone, WASTE_TYPES, type MapPoint, type MapReport, type MapStats, type MarkerKind, type PublicStatus, type WasteType } from "../lib/reports";

const MapView = lazy(() => import("@collectam/map"));

const STATUS_TONE: Record<PublicStatus, BadgeTone> = { valide: "warning", assigne: "info", nettoye: "success" };
// Mêmes couleurs que les repères de la carte.
const KIND_DOT: Record<MarkerKind, string> = {
  reported: "bg-[var(--color-text-warning)]",
  assigned: "bg-brand",
  cleaned: "bg-eco",
  danger: "bg-danger",
};
const KINDS: MarkerKind[] = ["reported", "assigned", "cleaned", "danger"];
const card = "rounded-xl border border-default bg-surface p-24";
const RECENT_SHOWN = 8;

/** Figma : W2 · Page Instawaste · carte, et W3 · Point sélectionné (flow 3). */
export default function Instawaste() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("point");
  // undefined : chargement ; null : l'API n'a pas répondu.
  const [data, setData] = useState<{ reports: MapReport[]; stats: MapStats } | null | undefined>(undefined);
  const [type, setType] = useState<WasteType | "all">("all");
  // undefined : chargement ; null : le point n'est plus public.
  const [point, setPoint] = useState<MapPoint | null | undefined>(undefined);
  const [view, setView] = useState({ ...DOUALA, zoom: 13 });
  const [joinOpen, setJoinOpen] = useState(false);
  const [shared, setShared] = useState<"copied" | "failed" | null>(null);
  const detailTitle = useRef<HTMLHeadingElement>(null);

  const load = useCallback(() => {
    setData(undefined);
    getMap().then(setData);
  }, []);
  useEffect(load, [load]);

  useEffect(() => {
    document.title = t("instawaste.metaTitle");
    return () => { document.title = t("meta.title"); };
  }, [t, lang]);

  // Le point choisi est dans l'adresse (?point=…) : la fiche se partage et se rouvre telle quelle.
  useEffect(() => {
    setShared(null);
    setPoint(undefined);
    if (!selectedId) return;
    let active = true;
    getMapPoint(selectedId).then((found) => {
      if (!active) return;
      setPoint(found);
      if (found) setView({ lat: found.lat, lng: found.lng, zoom: 16 });
    });
    return () => { active = false; };
  }, [selectedId]);

  // La fiche vient de s'afficher : on y amène le regard, le défilement et le lecteur d'écran.
  useEffect(() => {
    if (point) detailTitle.current?.focus();
  }, [point]);

  const typeNames = useCallback((types: WasteType[]) => types.map((x) => t(`instawaste.type.${x}`)).join(" · "), [t]);
  const placeName = useCallback((quartier?: string) => quartier || t("instawaste.unknownPlace"), [t]);
  const visible = useMemo(() => filterByType(data?.reports ?? [], type), [data, type]);
  const markers = useMemo(
    () => visible.map((r) => ({ id: r.id, lat: r.lat, lng: r.lng, colorVar: KIND_COLOR[kindOf(r)], label: `${placeName(r.quartier)} · ${typeNames(r.types)}` })),
    [visible, placeName, typeNames],
  );

  const select = (id: string) => setParams({ point: id });
  const close = () => setParams({});

  const share = async () => {
    const url = window.location.href;
    const title = t("instawaste.shareText", { quartier: placeName(point?.quartier) });
    if (navigator.share) {
      // Partage annulé par la personne : rien à signaler.
      await navigator.share({ title, url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setShared("copied");
    } catch {
      setShared("failed");
    }
  };

  const filters = [{ value: "all" as const, label: t("instawaste.all") }, ...WASTE_TYPES.map((x) => ({ value: x, label: t(`instawaste.type.${x}`) }))];

  return (
    <>
      <SiteHeader onJoin={() => setJoinOpen(true)} />
      <main className="relative flex flex-col gap-16 pb-48 lg:block lg:h-[calc(100dvh-84px)] lg:min-h-[680px] lg:pb-0">
        {/* Colonne de gauche sur grand écran ; sur mobile, ses deux blocs encadrent la carte. */}
        <div className="contents lg:absolute lg:left-24 lg:top-24 lg:z-10 lg:flex lg:max-h-[calc(100%-128px)] lg:w-[400px] lg:flex-col lg:gap-16 lg:overflow-y-auto">
          <section aria-labelledby="instawaste-title" className={cn(card, "order-1 mx-16 flex flex-col items-start gap-20 lg:mx-0")}>
            <Eyebrow tone="brand">{t("instawaste.eyebrow")}</Eyebrow>
            <div className="flex flex-col gap-8">
              <h1 id="instawaste-title" className="font-display text-heading-h3 text-primary">{t("instawaste.title")}</h1>
              <p className="text-body-s text-secondary">{t("instawaste.text")}</p>
            </div>

            {data === undefined ? (
              <div className="flex w-full flex-col gap-12" role="status" aria-label={t("instawaste.loading")}>
                <Skeleton className="h-[52px] w-full" />
                <Skeleton className="h-[44px] w-full" />
              </div>
            ) : data === null ? (
              <div className="flex flex-col items-start gap-12">
                <p role="alert" className="text-body-s text-danger">{t("instawaste.error")}</p>
                <Button variant="secondary" onClick={load}>{t("instawaste.retry")}</Button>
              </div>
            ) : (
              <>
                <dl className="grid w-full grid-cols-3 gap-12">
                  {(["reported", "cleaned", "quartiers"] as const).map((key) => (
                    <div key={key} className="flex flex-col-reverse">
                      <dt className="text-caption text-secondary">{t(`instawaste.stat.${key}`)}</dt>
                      <dd className="font-display text-heading-h4 text-primary">{data.stats[key].toLocaleString(lang)}</dd>
                    </div>
                  ))}
                </dl>
                {/* Sur mobile, les puces défilent sur une ligne : la carte reste proche du haut de la page. */}
                <FilterBar label={t("instawaste.filter")} options={filters} value={type} onValueChange={setType} className="w-full max-lg:flex-nowrap max-lg:overflow-x-auto max-lg:p-4" />
                {data.reports.length === 0 ? (
                  <p className="text-body-s text-secondary"><strong className="text-primary">{t("instawaste.emptyTitle")}</strong> {t("instawaste.emptyText")}</p>
                ) : visible.length === 0 ? (
                  <p className="text-body-s text-secondary" role="status">{t("instawaste.emptyFilter")}</p>
                ) : null}
              </>
            )}

            <div className="flex w-full flex-col gap-8">
              {APP_URL ? (
                <a href={`${APP_URL}/signaler`} className="ct-state ct-focus inline-flex h-[56px] w-full items-center justify-center gap-12 rounded-full bg-brand px-24 text-label-l text-on-brand hover:bg-brand-hover">
                  {t("instawaste.report")} <Camera size={20} aria-hidden="true" />
                </a>
              ) : (
                <Button size="l" fullWidth onClick={() => setJoinOpen(true)} icon={<ArrowRight size={20} />}>{t("common.join")}</Button>
              )}
              <p className="text-caption text-secondary">{t(APP_URL ? "instawaste.reportHint" : "instawaste.soonHint")}</p>
            </div>
          </section>

          {visible.length > 0 ? (
            <section aria-labelledby="instawaste-recent" className={cn(card, "order-5 mx-16 flex flex-col gap-12 lg:mx-0")}>
              <h2 id="instawaste-recent" className="text-label-l text-primary">{t("instawaste.recent")}</h2>
              <ul className="-mx-12 flex flex-col">
                {visible.slice(0, RECENT_SHOWN).map((r) => {
                  const kind = kindOf(r);
                  const current = r.id === selectedId;
                  return (
                    <li key={r.id}>
                      <button type="button" onClick={() => select(r.id)} aria-current={current ? "true" : undefined} className={cn("ct-state ct-focus flex min-h-[44px] w-full items-center gap-12 rounded-md px-12 py-8 text-left", current && "bg-brand-subtle")}>
                        <span aria-hidden="true" className={cn("size-12 shrink-0 rounded-full", KIND_DOT[kind])} />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-label-m text-primary">{placeName(r.quartier)} · {typeNames(r.types)}</span>
                          <span className="text-caption text-secondary">{t(`instawaste.kind.${kind}`)} · {ago(r.createdAt, lang)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        <div className="order-2 h-[60dvh] min-h-[360px] lg:absolute lg:inset-0 lg:h-auto lg:min-h-0">
          <Suspense fallback={<Skeleton className="size-full rounded-none" />}>
            <MapView
              center={view}
              zoom={view.zoom}
              markers={markers}
              selectedId={selectedId}
              onMarkerClick={select}
              wheelZoom
              zoomPosition="bottomright"
              label={t("instawaste.mapLabel", { count: visible.length })}
              className="size-full"
            />
          </Suspense>
        </div>

        <ul aria-label={t("instawaste.legend")} className="order-3 mx-16 flex flex-wrap gap-x-16 gap-y-8 rounded-lg border border-default bg-surface px-16 py-12 text-caption text-secondary lg:absolute lg:bottom-24 lg:left-24 lg:z-10 lg:mx-0">
          {KINDS.map((kind) => (
            <li key={kind} className="flex items-center gap-8">
              <span aria-hidden="true" className={cn("size-12 rounded-full", KIND_DOT[kind])} /> {t(`instawaste.kind.${kind}`)}
            </li>
          ))}
        </ul>

        {selectedId ? (
          <aside aria-label={t("instawaste.detail")} className={cn(card, "order-4 mx-16 flex flex-col gap-20 lg:absolute lg:right-24 lg:top-24 lg:z-10 lg:mx-0 lg:max-h-[calc(100%-160px)] lg:w-[400px] lg:overflow-y-auto")}>
            {point === undefined ? (
              <div className="flex flex-col gap-12" role="status" aria-label={t("instawaste.loading")}>
                <Skeleton className="h-24 w-[140px] rounded-full" />
                <Skeleton className="h-[28px] w-full" />
                <Skeleton className="h-[120px] w-full" />
              </div>
            ) : point === null ? (
              <div className="flex items-start justify-between gap-12">
                <p role="alert" className="pt-8 text-body-s text-primary">{t("instawaste.gone")}</p>
                <IconButton label={t("instawaste.close")} icon={<X size={20} />} onClick={close} />
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-12">
                  <div className="flex flex-wrap gap-8 pt-8">
                    <Badge tone={STATUS_TONE[point.status]}>{t(`instawaste.status.${point.status}`)}</Badge>
                    {kindOf(point) === "danger" ? <Badge tone="danger">{t("instawaste.kind.danger")}</Badge> : null}
                  </div>
                  <IconButton label={t("instawaste.close")} icon={<X size={20} />} onClick={close} />
                </div>
                <div className="flex flex-col gap-8">
                  <h2 ref={detailTitle} tabIndex={-1} className="font-display text-heading-h4 text-primary outline-none">{typeNames(point.types)}</h2>
                  <p className="text-body-s text-secondary">
                    {[placeName(point.quartier), t(`instawaste.volume.${point.volume}`), point.place ? t(`instawaste.place.${point.place}`) : null].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-caption text-secondary">
                    {t("instawaste.reportedAgo", { ago: ago(point.createdAt, lang) })}
                    {point.confirmations > 0 ? ` · ${t("instawaste.confirmations", { count: point.confirmations })}` : ""}
                  </p>
                </div>
                {kindOf(point) === "danger" ? <p className="rounded-md bg-danger-subtle p-12 text-body-s text-danger">{t("instawaste.danger")}</p> : null}
                <ol aria-label={t("instawaste.steps")} className="flex flex-col gap-12">
                  {[1, 2, 3, 4].map((n) => {
                    const done = n <= stepsDone(point.status);
                    return (
                      <li key={n} className="flex items-center gap-12">
                        <span aria-hidden="true" className={cn("flex size-24 shrink-0 items-center justify-center rounded-full", done ? "bg-eco text-on-brand" : "border border-strong")}>
                          {done ? <Check size={14} /> : null}
                        </span>
                        <span className={cn("text-body-s", done ? "text-primary" : "text-secondary")}>{t(`instawaste.step${n}`)}</span>
                        <span className="sr-only">({t(done ? "instawaste.stepDone" : "instawaste.stepTodo")})</span>
                      </li>
                    );
                  })}
                </ol>
                <Button variant="secondary" onClick={share} icon={<Share2 size={20} />}>{t("instawaste.share")}</Button>
                {shared ? <p role="status" className="text-caption text-secondary">{t(shared === "copied" ? "instawaste.copied" : "instawaste.copyFailed")}</p> : null}
              </>
            )}
          </aside>
        ) : null}
      </main>
      <SiteFooter onJoin={() => setJoinOpen(true)} />
      <WaitlistDialog open={joinOpen} onOpenChange={setJoinOpen} />
    </>
  );
}
