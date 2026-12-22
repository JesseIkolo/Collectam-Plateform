import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { Button, PhoneField } from "@collectam/ui";
import { AuthLayout, FormError } from "../components/AuthLayout";
import { api, ApiError } from "../lib/api";
import { formatPhone, isValidPhone, toE164 } from "../lib/phone";

/** Figma : C4 · Mot de passe oublié. */
export default function Forgot() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<{ phone?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!isValidPhone(phone)) return setErrors({ phone: t("errors.phone") });
    setBusy(true);
    setErrors({});
    try {
      const sent = await api.requestReset(toE164(phone), i18n.language);
      navigate("/nouveau-mot-de-passe", { state: { phone: toE164(phone), maskedPhone: sent.maskedPhone } });
    } catch (err) {
      setErrors({ form: t(`errors.${err instanceof ApiError && ["rate", "network"].includes(err.reason) ? err.reason : "generic"}`) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title={t("forgot.title")} text={t("forgot.text")}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-20">
        <PhoneField label={t("login.phone")} name="phone" placeholder="6 99 12 34 56" value={phone} onChange={(e) => { setPhone(formatPhone(e.target.value)); setErrors({}); }} error={errors.phone} autoFocus />
        <FormError>{errors.form}</FormError>
        <Button type="submit" size="l" fullWidth loading={busy}>{t("forgot.submit")}</Button>
      </form>
      <Link to="/connexion" className="ct-focus self-start rounded-xs text-label-m text-brand underline-offset-4 hover:underline">{t("common.back")}</Link>
    </AuthLayout>
  );
}
