import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import { Button, Checkbox, Logo, PhoneField } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import { api, ApiError } from "../lib/api";
import { formatPhone, isValidPhone, toE164 } from "../lib/phone";
import { useSignup } from "../lib/signup";

/** Figma : A3 · Numéro de téléphone (inscription) et B1 · Connexion. */
export default function PhoneEntry({ mode }: { mode: "signup" | "login" }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { draft, update } = useSignup();
  const [phone, setPhone] = useState(draft.phone);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<{ phone?: string; consent?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  const codePath = signup ? "/inscription/code" : "/connexion/code";

  if (signup && !draft.profile) return <Navigate to="/inscription/profil" replace />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const found: typeof errors = {};
    if (!isValidPhone(phone)) found.phone = t("errors.phone");
    if (signup && !consent) found.consent = t("errors.consent");
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      const sent = await api.requestCode(toE164(phone), i18n.language);
      update({ phone, resendIn: sent.resendIn, sentAt: Date.now() });
      navigate(codePath);
    } catch (err) {
      if (err instanceof ApiError && err.reason === "cooldown") {
        // Un code vient déjà de partir pour ce numéro : on passe à la saisie.
        update({ phone, resendIn: Number(err.data.retryAfter) || 45, sentAt: Date.now() });
        navigate(codePath);
      } else if (err instanceof ApiError && err.status === 400) {
        setErrors({ phone: t("errors.phone") });
      } else {
        setErrors({ form: t(`errors.${err instanceof ApiError && ["limit", "rate", "network"].includes(err.reason) ? err.reason : "generic"}`) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <Screen
        step={signup ? 2 : undefined}
        back={signup ? "/inscription/profil" : "/"}
        footer={
          <>
            <Button type="submit" size="l" fullWidth loading={busy}>{t("phone.send")}</Button>
            {signup ? null : <Button size="l" variant="ghost" fullWidth onClick={() => navigate("/inscription/profil")}>{t("phone.create")}</Button>}
          </>
        }
      >
        {signup ? null : <Logo />}
        <ScreenTitle title={t(signup ? "phone.title" : "phone.loginTitle")} text={t(signup ? "phone.text" : "phone.loginText")} />
        <PhoneField
          label={t("phone.label")}
          name="phone"
          placeholder="6 99 12 34 56"
          value={phone}
          onChange={(e) => { setPhone(formatPhone(e.target.value)); setErrors((x) => ({ ...x, phone: undefined })); }}
          error={errors.phone}
          hint={t(signup ? "phone.hint" : "phone.loginHint")}
          autoFocus
        />
        {signup ? (
          <Checkbox label={t("phone.consent")} checked={consent} onCheckedChange={(c) => { setConsent(c); setErrors((x) => ({ ...x, consent: undefined })); }} error={errors.consent} />
        ) : null}
        {errors.form ? <p role="alert" className="rounded-md bg-danger-subtle p-16 text-body-s text-danger">{errors.form}</p> : null}
      </Screen>
    </form>
  );
}
