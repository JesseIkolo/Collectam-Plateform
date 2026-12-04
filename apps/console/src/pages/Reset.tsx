import { useState, type FormEvent } from "react";
import { Check, Circle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Button, cn, OtpInput, TextField } from "@collectam/ui";
import { AuthLayout, FormError } from "../components/AuthLayout";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { hasLength, hasMix } from "../lib/password";

function Rule({ ok, children }: { ok: boolean | null; children: string }) {
  const { t } = useTranslation();
  return (
    <li className={cn("flex items-center gap-8 text-caption", ok ? "text-success" : "text-secondary")}>
      {ok ? <Check size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
      {children}
      {ok === null ? null : <span className="sr-only"> : {t(ok ? "reset.ruleOk" : "reset.ruleTodo")}</span>}
    </li>
  );
}

/** Figma : C5 · Nouveau mot de passe. */
export default function Reset() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const state = useLocation().state as { phone?: string; maskedPhone?: string } | null;
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<{ code?: string; password?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  if (!state?.phone) return <Navigate to="/mot-de-passe-oublie" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const found: typeof errors = {};
    if (code.length !== 6) found.code = t("errors.codeRequired");
    if (!hasLength(password) || !hasMix(password)) found.password = t("errors.passwordRules");
    else if (password !== confirm) found.confirm = t("errors.confirm");
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      const result = await api.resetPassword(state.phone!, code, password);
      setUser(result.user);
      navigate("/", { replace: true });
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      if (reason === "password") {
        const rules = ((err as ApiError).data.rules as string[]) || [];
        setErrors({ password: t(rules.includes("reused") ? "errors.passwordReused" : "errors.passwordRules") });
      } else if (reason === "invalid") {
        setErrors({ code: t("errors.invalid", { count: Number((err as ApiError).data.attemptsLeft) || 0 }) });
        setCode("");
      } else if (reason === "locked" || reason === "expired") {
        setErrors({ code: t(`errors.${reason}`) });
        setCode("");
      } else {
        setErrors({ form: t(`errors.${reason === "network" || reason === "rate" ? reason : "generic"}`) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={t("reset.title")} text={t("reset.text", { phone: state.maskedPhone })}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-20">
        <div className="flex flex-col gap-8">
          <span className="text-label-m text-primary">{t("reset.code")}</span>
          <OtpInput label={t("reset.code")} digitLabel={(position) => t("twoFactor.digit", { position })} value={code} onChange={(v) => { setCode(v); setErrors((x) => ({ ...x, code: undefined })); }} error={Boolean(errors.code)} autoFocus />
          {errors.code ? <p role="alert" className="text-caption text-danger">{errors.code}</p> : null}
        </div>
        <TextField label={t("reset.password")} name="new-password" type="password" autoComplete="new-password" value={password} onChange={(e) => { setPassword(e.target.value); setErrors((x) => ({ ...x, password: undefined })); }} error={errors.password} />
        <ul className="flex flex-col gap-4">
          <Rule ok={hasLength(password)}>{t("reset.ruleLength")}</Rule>
          <Rule ok={hasMix(password)}>{t("reset.ruleMix")}</Rule>
          <Rule ok={null}>{t("reset.ruleReused")}</Rule>
        </ul>
        <TextField label={t("reset.confirm")} name="confirm-password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => { setConfirm(e.target.value); setErrors((x) => ({ ...x, confirm: undefined })); }} error={errors.confirm} />
        <FormError>{errors.form}</FormError>
        <Button type="submit" size="l" fullWidth loading={busy}>{t("reset.submit")}</Button>
      </form>
      <Link to="/connexion" className="ct-focus self-start rounded-xs text-label-m text-brand underline-offset-4 hover:underline">{t("common.back")}</Link>
    </AuthLayout>
  );
}
