import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { Button, Checkbox, PhoneField, TextField } from "@collectam/ui";
import { AuthLayout, FormError } from "../components/AuthLayout";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useChallenge } from "../lib/challenge";
import { formatPhone, isValidPhone, toE164 } from "../lib/phone";

/** Figma : C1 · Connexion web. */
export default function Login() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const { setChallenge } = useChallenge();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [errors, setErrors] = useState<{ phone?: string; password?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const found: typeof errors = {};
    if (!isValidPhone(phone)) found.phone = t("errors.phone");
    if (!password) found.password = t("errors.passwordRequired");
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      const result = await api.login(toE164(phone), password, remember, i18n.language);
      if (result.twoFactor) {
        setChallenge({ challengeToken: result.challengeToken, maskedPhone: result.maskedPhone, resendIn: result.resendIn, sentAt: Date.now() });
        navigate("/verification");
      } else {
        setUser(result.user);
        navigate("/", { replace: true });
      }
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      if (reason === "locked") setErrors({ form: t("errors.accountLocked", { minutes: Math.ceil((Number((err as ApiError).data.retryAfter) || 900) / 60) }) });
      else setErrors({ form: t(`errors.${["credentials", "suspended", "limit", "rate", "network"].includes(reason) ? reason : "generic"}`) });
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={t("login.title")} text={t("login.text")}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-20">
        <PhoneField label={t("login.phone")} name="phone" placeholder="6 99 12 34 56" value={phone} onChange={(e) => { setPhone(formatPhone(e.target.value)); setErrors((x) => ({ ...x, phone: undefined })); }} error={errors.phone} hint={t("login.phoneHint")} autoFocus />
        <TextField label={t("login.password")} name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setErrors((x) => ({ ...x, password: undefined })); }} error={errors.password} />
        <div className="flex flex-wrap items-center justify-between gap-8">
          <Checkbox label={t("login.remember")} checked={remember} onCheckedChange={setRemember} />
          <Link to="/mot-de-passe-oublie" className="ct-focus rounded-xs text-label-m text-brand underline-offset-4 hover:underline">{t("login.forgot")}</Link>
        </div>
        <FormError>{errors.form}</FormError>
        <Button type="submit" size="l" fullWidth loading={busy}>{t("login.submit")}</Button>
      </form>
      <p className="text-body-s text-secondary">{t("login.mobile")}</p>
    </AuthLayout>
  );
}
