import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Camera, Info } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation } from "react-router-dom";
import { locate } from "@collectam/geo";
import { Badge, BottomSheet, Button, EmptyState, Skeleton } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import { api, ApiError, fileUrl, type Mission, type MissionCard } from "../lib/api";
import { useAuth } from "../lib/auth";
import { lowerFirst } from "../lib/text";

interface Data { current: Mission[]; available: MissionCard[]; max: number }

const cta = "ct-state ct-focus inline-flex h-[48px] w-full items-center justify-center gap-8 rounded-full bg-brand px-20 text-label-l text-on-brand";

/** Figma : S9 · Collecteur · mission Instawaste. Sans le compte à rebours ni le montant, qui viendront avec l'attribution en direct. */
export default function Missions() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.role !== "collector") return <Navigate to="/accueil" replace />;
  return <MissionList verified={user.collectorVerified !== false} />;
}

function MissionList({ verified }: { verified: boolean }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  // undefined : chargement ; null : l'API n'a pas répondu.
  const [data, setData] = useState<Data | null | undefined>(undefined);
  const [unverified, setUnverified] = useState(!verified);
  const [located, setLocated] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState(() => ((location.state as { proofSent?: boolean } | null)?.proofSent ? t("missions.proofSent") : ""));
  const [error, setError] = useState("");
  const [releasing, setReleasing] = useState<Mission | null>(null);

  const load = useCallback(async () => {
    setData(undefined);
    // La position ne sert qu'à classer : sans elle, la liste s'affiche quand même.
    const position = await locate().catch(() => null);
    setLocated(Boolean(position));
    try {
      setData(await api.missions(position));
    } catch (err) {
      if (err instanceof ApiError && err.reason === "unverified") setUnverified(true);
      else setData(null);
    }
  }, []);
  useEffect(() => { if (verified) void load(); }, [verified, load]);

  const names = (types: MissionCard["types"]) => types.map((x) => lowerFirst(t(`report.type.${x}`))).join(", ");
  const what = (m: MissionCard) => t("missions.what", { types: names(m.types), volume: lowerFirst(t(`report.volumes.${m.volume}`)) });
  const where = (m: MissionCard) => [m.quartier ?? t("reports.unknownPlace"), m.place ? t(`report.places.${m.place}`) : null].filter(Boolean).join(" · ");
  const distance = (m: MissionCard) => {
    if (m.distance === undefined) return null;
    // La position envoyée est arrondie : on n'affiche pas une précision qu'on n'a pas.
    if (m.distance < 1000) return t("missions.distanceM", { value: Math.max(100, Math.round(m.distance / 100) * 100) });
    return t("missions.distanceKm", { value: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(m.distance / 1000) });
  };

  const act = async (id: string, action: () => Promise<void>) => {
    setBusy(id);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      if (reason === "taken") {
        setData((d) => (d ? { ...d, available: d.available.filter((m) => m.id !== id) } : d));
        setError(t("missions.taken"));
      } else if (reason === "full") setError(t("missions.full", { count: data?.max ?? 3 }));
      else setError(t(reason === "network" ? "errors.network" : "errors.generic"));
    } finally {
      setBusy(null);
    }
  };

  const accept = (card: MissionCard) => act(card.id, async () => {
    const { mission } = await api.acceptMission(card.id);
    setData((d) => (d ? { ...d, current: [...d.current, { ...mission, distance: card.distance }], available: d.available.filter((m) => m.id !== card.id) } : d));
    setNotice(t("missions.accepted"));
  });
  const decline = (card: MissionCard) => act(card.id, async () => {
    await api.declineMission(card.id);
    setData((d) => (d ? { ...d, available: d.available.filter((m) => m.id !== card.id) } : d));
  });
  const release = (mission: Mission) => act(mission.id, async () => {
    await api.releaseMission(mission.id);
    setReleasing(null);
    setData((d) => (d ? { ...d, current: d.current.filter((m) => m.id !== mission.id) } : d));
    setNotice(t("missions.released"));
  });

  if (unverified) {
    return (
      <Screen back="/accueil">
        <ScreenTitle title={t("missions.title")} />
        <EmptyState title={t("missions.unverifiedTitle")} text={t("missions.unverifiedText")} action={<Link to="/dossier" className={cta}>{t("missions.unverifiedCta")}</Link>} />
      </Screen>
    );
  }

  return (
    <Screen back="/accueil">
      <div className="flex items-start justify-between gap-12">
        <ScreenTitle title={t("missions.title")} />
        <Badge tone="info" className="mt-4 shrink-0">{t("missions.badge")}</Badge>
      </div>
      {notice ? <p role="status" className="rounded-md bg-eco-subtle p-12 text-body-s text-primary">{notice}</p> : null}
      {error ? <p role="alert" className="rounded-md bg-danger-subtle p-12 text-body-s text-danger">{error}</p> : null}

      {data === undefined ? (
        <div className="flex flex-col gap-12" role="status" aria-label={t("missions.loading")}>
          <Skeleton className="h-[168px] w-full rounded-lg" />
          <Skeleton className="h-[168px] w-full rounded-lg" />
        </div>
      ) : data === null ? (
        <div className="flex flex-col items-start gap-12">
          <p role="alert" className="text-body-s text-danger">{t("missions.error")}</p>
          <Button variant="secondary" onClick={() => void load()}>{t("missions.retry")}</Button>
        </div>
      ) : (
        <>
          {data.current.length ? (
            <section aria-labelledby="missions-current" className="flex flex-col gap-12">
              <h2 id="missions-current" className="text-label-l text-primary">{t("missions.current")}</h2>
              <ul className="flex flex-col gap-12">
                {data.current.map((m) => (
                  <li key={m.id} className="flex flex-col gap-12 rounded-lg border border-default bg-surface p-16">
                    <div className="flex gap-12">
                      {m.photos[0] ? <img src={fileUrl(m.photos[0])} alt={t("missions.photoAlt")} loading="lazy" className="size-[72px] shrink-0 rounded-md bg-subtle object-cover" /> : null}
                      <div className="flex min-w-0 flex-1 flex-col gap-4">
                        <h3 className="text-label-l text-primary">{m.landmark || where(m)}</h3>
                        {m.landmark ? <span className="text-caption text-secondary">{where(m)}</span> : null}
                        <span className="text-body-s text-secondary">{what(m)}</span>
                        {distance(m) ? <span className="text-caption text-secondary">{distance(m)}</span> : null}
                      </div>
                    </div>
                    {m.proof?.status === "pending" ? (
                      <p className="rounded-md bg-info-subtle p-12 text-body-s text-primary">{t("missions.proofPending")}</p>
                    ) : (
                      <>
                        {m.proof?.status === "refused" ? <p className="rounded-md bg-danger-subtle p-12 text-body-s text-danger">{t("missions.proofRefused", { reason: m.proof.reason })}</p> : null}
                        <Link to={`/missions/${m.id}/preuve`} className={cta}>
                          <Camera size={20} aria-hidden="true" />
                          {t(m.proof?.status === "refused" ? "missions.proofRetry" : "missions.proofCta")}
                        </Link>
                        <Button variant="ghost" fullWidth disabled={busy === m.id} onClick={() => setReleasing(m)}>{t("missions.release")}</Button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section aria-labelledby="missions-available" className="flex flex-col gap-12">
            <h2 id="missions-available" className="text-label-l text-primary">{t("missions.available")}</h2>
            {located === false ? (
              <p className="flex flex-wrap items-center gap-8 text-caption text-secondary">
                {t("missions.noPosition")}
                <button type="button" onClick={() => void load()} className="ct-focus rounded-sm text-label-m text-brand underline">{t("missions.locate")}</button>
              </p>
            ) : null}
            {data.available.length ? (
              <ul className="flex flex-col gap-12">
                {data.available.map((m) => (
                  <li key={m.id} className="flex flex-col gap-12 rounded-lg border border-default bg-surface p-16 shadow-elevation-1">
                    {distance(m) ? <Badge tone="info" className="self-start">{distance(m)}</Badge> : null}
                    <div className="flex flex-col gap-4">
                      <h3 className="text-label-l text-primary">{where(m)}</h3>
                      <span className="text-body-s text-secondary">{what(m)}</span>
                    </div>
                    <ul className="flex flex-wrap gap-8" aria-hidden="true">
                      {m.types.map((x) => <li key={x}><Badge>{t(`report.type.${x}`)}</Badge></li>)}
                    </ul>
                    <div className="grid grid-cols-2 gap-12">
                      <Button variant="secondary" size="l" disabled={busy === m.id} onClick={() => void decline(m)} aria-label={t("missions.declineLabel", { place: where(m) })}>{t("missions.decline")}</Button>
                      <Button variant="eco" size="l" loading={busy === m.id} onClick={() => void accept(m)} aria-label={t("missions.acceptLabel", { place: where(m) })} icon={<ArrowRight size={20} />}>{t("missions.accept")}</Button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={t("missions.emptyTitle")} text={t("missions.emptyText")} />
            )}
          </section>

          <div className="flex gap-12 rounded-lg bg-info-subtle p-16">
            <Info size={20} className="mt-2 shrink-0 text-info" aria-hidden="true" />
            <div className="flex flex-col gap-4">
              <span className="text-label-m text-primary">{t("missions.ruleTitle")}</span>
              <span className="text-caption text-secondary">{t("missions.ruleText")}</span>
              <span className="text-caption text-secondary">{t("missions.pay")}</span>
            </div>
          </div>
        </>
      )}

      <BottomSheet
        open={releasing !== null}
        onOpenChange={(open) => { if (!open) setReleasing(null); }}
        title={t("missions.releaseTitle")}
        description={t("missions.releaseText")}
        actions={releasing ? (
          <>
            <Button variant="danger" size="l" fullWidth loading={busy === releasing.id} onClick={() => void release(releasing)}>{t("missions.releaseConfirm")}</Button>
            <Button variant="ghost" size="l" fullWidth onClick={() => setReleasing(null)}>{t("missions.releaseCancel")}</Button>
          </>
        ) : null}
      />
    </Screen>
  );
}
