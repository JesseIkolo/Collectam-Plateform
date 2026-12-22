import { useState, type FormEvent } from "react";
import { LocateFixed } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Navigate, useNavigate } from "react-router-dom";
import { locate, nearestQuartier, QUARTIER_COORDS, type Position } from "@collectam/geo";
import { Button, TextField } from "@collectam/ui";
import { Screen, ScreenTitle } from "../components/Screen";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { useSignup } from "../lib/signup";

type Field = "name" | "quartier" | "landmark";

/** Figma : A5 · Informations du profil. */
export default function Details() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const { draft, update } = useSignup();
  const [values, setValues] = useState({ name: "", quartier: "", landmark: "" });
  const [location, setLocation] = useState<Position | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Field | "form" | "geo", string>>>({});
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [located, setLocated] = useState("");

  if (!draft.registrationToken) return <Navigate to="/inscription/telephone" replace />;
  if (!draft.profile) return <Navigate to="/inscription/profil" replace />;

  const set = (field: Field, value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const useLocation = async () => {
    setLocating(true);
    setErrors((e) => ({ ...e, geo: undefined }));
    try {
      const found = await locate();
      const near = nearestQuartier(found);
      setLocation(found);
      if (near) set("quartier", near);
      setLocated(near ? t("details.located", { quartier: near }) : t("details.locatedOnly"));
    } catch (reason) {
      setErrors((e) => ({ ...e, geo: t(reason === "denied" || reason === "blocked" ? "errors.geoDenied" : "errors.geoFailed") }));
    } finally {
      setLocating(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const found: typeof errors = {};
    if (values.name.trim().length < 2) found.name = t("errors.name");
    if (values.quartier.trim().length < 2) found.quartier = t("errors.quartier");
    if (values.landmark.trim().length < 3) found.landmark = t("errors.landmark");
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      const result = await api.register({
        registrationToken: draft.registrationToken!,
        profile: draft.profile!,
        name: values.name.trim(),
        quartier: values.quartier.trim(),
        landmark: values.landmark.trim(),
        lang: i18n.language,
        location,
      });
      // Le jeton d'inscription est effacé en quittant l'écran de bienvenue : le retirer ici
      // ferait repartir cet écran vers la saisie du numéro avant la navigation.
      update({ fromWaitlist: result.fromWaitlist });
      setUser(result.user);
      navigate("/inscription/bienvenue", { replace: true });
    } catch (err) {
      const reason = err instanceof ApiError ? err.reason : "generic";
      if (reason === "expired") {
        update({ registrationToken: null });
        setErrors({ form: t("errors.registrationExpired") });
      } else if (err instanceof ApiError && err.status === 400 && err.data.errors) {
        const fields = err.data.errors as Record<string, unknown>;
        setErrors({ name: fields.name ? t("errors.name") : undefined, quartier: fields.quartier ? t("errors.quartier") : undefined, landmark: fields.landmark ? t("errors.landmark") : undefined });
      } else {
        setErrors({ form: t(`errors.${["exists", "network"].includes(reason) ? reason : "generic"}`) });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <Screen step={4} footer={<Button type="submit" size="l" fullWidth loading={busy}>{t("details.create")}</Button>}>
        <ScreenTitle title={t("details.title")} text={t("details.text")} />
        <TextField label={t("details.name")} name="name" autoComplete="name" value={values.name} onChange={(e) => set("name", e.target.value)} error={errors.name} autoFocus />
        <TextField label={t("details.quartier")} name="quartier" list="quartiers" value={values.quartier} onChange={(e) => set("quartier", e.target.value)} error={errors.quartier} />
        <datalist id="quartiers">{QUARTIER_COORDS.map((q) => <option key={q.name} value={q.name} />)}</datalist>
        <TextField label={t("details.landmark")} name="landmark" placeholder={t("details.landmarkPlaceholder")} value={values.landmark} onChange={(e) => set("landmark", e.target.value)} error={errors.landmark} hint={t("details.landmarkHint")} />
        <div className="flex flex-col gap-8">
          <Button variant="secondary" size="m" fullWidth onClick={useLocation} loading={locating} icon={<LocateFixed size={20} />}>{t("details.useLocation")}</Button>
          {located ? <p role="status" className="text-caption text-success">{located}</p> : <p className="text-caption text-secondary">{t("details.locationExplain")}</p>}
          {errors.geo ? <p role="alert" className="text-caption text-danger">{errors.geo}</p> : null}
        </div>
        {errors.form ? <p role="alert" className="rounded-md bg-danger-subtle p-16 text-body-s text-danger">{errors.form}</p> : null}
      </Screen>
    </form>
  );
}
