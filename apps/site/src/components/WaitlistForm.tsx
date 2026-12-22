import { useRef, useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button, Checkbox, FilterBar, PhoneField, TextField } from "@collectam/ui";
import { LocationPicker } from "./LocationPicker";
import { ApiError, joinWaitlist, type JoinResult } from "../lib/api";
import { emptyWaitlistValues, formatPhone, QUARTIERS, validateWaitlist, type ErrorKey, type Profile, type WaitlistErrors, type WaitlistValues } from "../lib/waitlist";

const PROFILES: { value: Profile; key: "household" | "business" | "collector" }[] = [
  { value: "menage", key: "household" },
  { value: "entreprise", key: "business" },
  { value: "collecteur", key: "collector" },
];

export interface WaitlistFormProps {
  initialProfile?: Profile;
  /** Code du parrain, pré-rempli depuis un lien d'invitation. */
  referralCode?: string;
  sponsorFirstName?: string;
  onSuccess: (result: JoinResult, values: WaitlistValues) => void;
}

/** Figma : L2 · Formulaire waitlist et L4 · Page d'invitation. */
export function WaitlistForm({ initialProfile = "menage", referralCode = "", sponsorFirstName, onSuccess }: WaitlistFormProps) {
  const [values, setValues] = useState<WaitlistValues>({ ...emptyWaitlistValues, profile: initialProfile, referralCode });
  const [errors, setErrors] = useState<WaitlistErrors>({});
  const { t } = useTranslation();
  const [formError, setFormError] = useState<ErrorKey | null>(null);
  const msg = (key?: ErrorKey) => (key ? t(`errors.${key}`) : undefined);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const set = <K extends keyof WaitlistValues>(key: K, value: WaitlistValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const focusFirstError = () => {
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const found = validateWaitlist(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) return focusFirstError();

    setSubmitting(true);
    try {
      onSuccess(await joinWaitlist(values), values);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.errors).length) {
        setErrors(err.errors);
        focusFirstError();
      } else {
        setFormError(err instanceof ApiError ? err.key : "generic");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-20">
      <div className="flex flex-col gap-8">
        <span className="text-label-m text-primary">{t("form.youAre")}</span>
        <FilterBar label={t("form.youAre")} options={PROFILES.map((p) => ({ value: p.value, label: t(`form.${p.key}`) }))} value={values.profile} onValueChange={(p) => set("profile", p)} />
      </div>

      <TextField label={t("form.name")} name="name" autoComplete="name" placeholder="Mireille Nkotto" value={values.name} onChange={(e) => set("name", e.target.value)} error={msg(errors.name)} />

      <PhoneField label={t("form.phone")} name="phone" placeholder="6 99 12 34 56" value={values.phone} onChange={(e) => set("phone", formatPhone(e.target.value))} error={msg(errors.phone)} hint={t("form.phoneHint")} />

      <div className="grid gap-16 sm:grid-cols-2">
        <TextField label={t("form.quartier")} name="quartier" list="quartiers" autoComplete="address-level3" placeholder="Bonamoussadi" value={values.quartier} onChange={(e) => set("quartier", e.target.value)} error={msg(errors.quartier)} />
        <datalist id="quartiers">{QUARTIERS.map((q) => <option key={q} value={q} />)}</datalist>
        <TextField label={t("form.email")} name="email" type="email" autoComplete="email" inputMode="email" value={values.email} onChange={(e) => set("email", e.target.value)} error={msg(errors.email)} />
      </div>

      <LocationPicker
        position={values.location}
        onLocated={(position, quartier) => {
          set("location", position);
          if (quartier) set("quartier", quartier);
        }}
        onCleared={() => set("location", null)}
      />

      {referralCode ? (
        <TextField label={t("form.referral")} name="referralCode" value={values.referralCode} readOnly hint={sponsorFirstName ? t("form.referralFrom", { name: sponsorFirstName }) : t("form.referralAuto")} />
      ) : null}

      <Checkbox label={t("form.consent")} checked={values.consent} onCheckedChange={(c) => set("consent", c)} error={msg(errors.consent)} />

      {formError ? <p role="alert" className="rounded-md bg-danger-subtle p-16 text-body-s text-danger">{msg(formError)}</p> : null}

      <Button type="submit" size="l" fullWidth loading={submitting} icon={<ArrowRight size={20} />}>
        {t("common.join")}
      </Button>
      <p className="text-caption text-tertiary">{t("form.privacy")}</p>
    </form>
  );
}
