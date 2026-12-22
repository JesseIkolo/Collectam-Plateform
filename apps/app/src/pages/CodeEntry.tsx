import { useCallback, useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button, OtpInput } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { toE164 } from "../lib/phone";
import { useSignup } from "../lib/signup";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Figma : A4 · Code de vérification, A4e · Code incorrect / hors-ligne, B2 · Code de connexion. */
export default function CodeEntry({ mode }: { mode: "signup" | "login" }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const { draft, update, reset } = useSignup();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [now, setNow] = useState(() => Date.now());
  const pending = useRef(false);
  const signup = mode === "signup";
  const phonePath = signup ? "/inscription/telephone" : "/connexion";

  const remaining = Math.max(0, Math.ceil(draft.resendIn - (now - draft.sentAt) / 1000));

  useEffect(() => {
    if (remaining <= 0) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [remaining > 0]);

  const verify = useCallback(async (value: string) => {
    if (busy || value.length !== 6) return;
    if (!navigator.onLine) {
      // Hors connexion : la saisie est gardée et vérifiée au retour du réseau.
      pending.current = true;
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api.verifyCode(toE164(draft.phone), value);
      if (result.registered) {
        reset();
        setUser(result.user);
        navigate("/accueil", { replace: true });
      } else {
        update({ registrationToken: result.registrationToken });
        navigate(draft.profile ? "/inscription/informations" : "/inscription/profil", { replace: true });
      }
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      if (reason === "invalid") setError(t("errors.invalid", { count: Number((err as ApiError).data.attemptsLeft) || 0 }));
      else setError(t(`errors.${["locked", "expired", "suspended", "network"].includes(reason) ? reason : "generic"}`));
      if (reason !== "network") setCode("");
    } finally {
      setBusy(false);
    }
  }, [busy, draft.phone, draft.profile, navigate, reset, setUser, t, update]);

  useEffect(() => {
    const on = () => { setOnline(true); if (pending.current) { pending.current = false; void verify(code); } };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [code, verify]);

  if (!draft.phone) return <Navigate to={phonePath} replace />;

  const resend = async () => {
    setError("");
    setNotice("");
    try {
      const sent = await api.requestCode(toE164(draft.phone), i18n.language);
      update({ resendIn: sent.resendIn, sentAt: Date.now() });
      setNow(Date.now());
      setCode("");
      setNotice(t("code.resent"));
    } catch (err) {
      if (err instanceof ApiError && err.reason === "cooldown") {
        const seconds = Number(err.data.retryAfter) || 45;
        update({ resendIn: seconds, sentAt: Date.now() });
        setNow(Date.now());
        setError(t("errors.cooldown", { seconds }));
      } else {
        setError(t(`errors.${err instanceof ApiError && ["limit", "rate", "network"].includes(err.reason) ? err.reason : "generic"}`));
      }
    }
  };

  return (
    <Screen
      step={signup ? 3 : undefined}
      back={phonePath}
      footer={<Button size="l" fullWidth loading={busy} disabled={code.length !== 6} onClick={() => verify(code)}>{t("code.verify")}</Button>}
    >
      <ScreenTitle
        title={t(signup ? "code.title" : "code.loginTitle")}
        text={<>{t("code.sent", { phone: draft.phone })} <Link to={phonePath} className="text-brand underline-offset-4 hover:underline">{t("code.change")}</Link></>}
      />
      <div className="flex flex-col gap-8">
        <span className="text-label-m text-primary" id="code-label">{t("code.label")}</span>
        <OtpInput label={t("code.label")} digitLabel={(position) => t("code.digit", { position })} value={code} onChange={(v) => { setCode(v); setError(""); }} onComplete={verify} error={Boolean(error)} disabled={busy} autoFocus />
        {error ? <p role="alert" className="text-caption text-danger">{error}</p> : null}
        {notice ? <p role="status" className="text-caption text-success">{notice}</p> : null}
      </div>
      {online ? null : (
        <div role="status" className="flex gap-12 rounded-md bg-warning-subtle p-16">
          <WifiOff size={20} className="shrink-0 text-warning" aria-hidden="true" />
          <div className="flex flex-col gap-4">
            <p className="text-label-m text-primary">{t("code.offlineTitle")}</p>
            <p className="text-body-s text-secondary">{t("code.offlineText")}</p>
          </div>
        </div>
      )}
      {remaining > 0 ? (
        <p className="text-caption text-secondary" aria-live="off">{t("code.resendIn", { time: mmss(remaining) })}</p>
      ) : (
        <Button variant="ghost" size="m" className="self-start" onClick={resend}>{t("code.resend")}</Button>
      )}
    </Screen>
  );
}
