import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button, Checkbox, OtpInput } from "@collectam/ui";
import { AuthLayout } from "../components/AuthLayout";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { mmss, remainingSeconds, useChallenge } from "../lib/challenge";

/** Figma : C2 · Vérification en deux étapes. */
export default function TwoFactor() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const { challenge, setChallenge } = useChallenge();
  const [code, setCode] = useState("");
  const [trust, setTrust] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const remaining = challenge ? remainingSeconds(challenge.resendIn, challenge.sentAt, now) : 0;
  useEffect(() => {
    if (remaining <= 0) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [remaining > 0]);

  if (!challenge) return <Navigate to="/connexion" replace />;

  const verify = async (value: string) => {
    if (busy) return;
    if (value.length !== 6) return setError(t("errors.codeRequired"));
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api.verify(challenge.challengeToken, value, trust);
      setChallenge(null);
      setUser(result.user);
      navigate("/", { replace: true });
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      if (reason === "invalid") setError(t("errors.invalid", { count: Number((err as ApiError).data.attemptsLeft) || 0 }));
      else if (err instanceof ApiError && err.status === 401) { setChallenge(null); navigate("/connexion", { replace: true, state: { expired: true } }); }
      else setError(t(`errors.${["locked", "expired", "network"].includes(reason) ? reason : "generic"}`));
      if (reason !== "network") setCode("");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError("");
    setNotice("");
    try {
      const sent = await api.resend(challenge.challengeToken, i18n.language);
      setChallenge({ ...challenge, resendIn: sent.resendIn, sentAt: Date.now() });
      setNow(Date.now());
      setCode("");
      setNotice(t("twoFactor.resent"));
    } catch (err) {
      if (err instanceof ApiError && err.reason === "cooldown") {
        const seconds = Number(err.data.retryAfter) || 45;
        setChallenge({ ...challenge, resendIn: seconds, sentAt: Date.now() });
        setNow(Date.now());
        setError(t("errors.cooldown", { seconds }));
      } else if (err instanceof ApiError && err.status === 401) {
        setChallenge(null);
        navigate("/connexion", { replace: true });
      } else {
        setError(t(`errors.${err instanceof ApiError && ["limit", "rate", "network"].includes(err.reason) ? err.reason : "generic"}`));
      }
    }
  };

  return (
    <AuthLayout title={t("twoFactor.title")} text={t("twoFactor.text", { phone: challenge.maskedPhone })}>
      <form onSubmit={(e) => { e.preventDefault(); void verify(code); }} noValidate className="flex flex-col gap-20">
        <div className="flex flex-col gap-8">
          <span className="text-label-m text-primary">{t("twoFactor.label")}</span>
          <OtpInput label={t("twoFactor.label")} digitLabel={(position) => t("twoFactor.digit", { position })} value={code} onChange={(v) => { setCode(v); setError(""); }} onComplete={verify} error={Boolean(error)} disabled={busy} autoFocus />
          {error ? <p role="alert" className="text-caption text-danger">{error}</p> : null}
          {notice ? <p role="status" className="text-caption text-success">{notice}</p> : null}
          {remaining > 0 ? (
            <p className="text-caption text-secondary">{t("twoFactor.resendIn", { time: mmss(remaining) })}</p>
          ) : (
            <Button variant="ghost" size="m" className="self-start" onClick={resend}>{t("twoFactor.resend")}</Button>
          )}
        </div>
        <Checkbox label={t("twoFactor.trust")} checked={trust} onCheckedChange={setTrust} />
        <Button type="submit" size="l" fullWidth loading={busy}>{t("twoFactor.verify")}</Button>
      </form>
      <Link to="/connexion" onClick={() => setChallenge(null)} className="ct-focus self-start rounded-xs text-label-m text-brand underline-offset-4 hover:underline">{t("common.back")}</Link>
    </AuthLayout>
  );
}
