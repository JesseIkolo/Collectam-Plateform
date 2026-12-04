import i18n from "../i18n";
import { nationalDigits, type ErrorKey, type WaitlistErrors, type WaitlistValues } from "./waitlist";

const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export interface JoinResult {
  firstName: string;
  quartier: string;
  position: number;
  referralCode: string;
  sponsored: boolean;
}

/** Erreur d'API, exprimée en clés de message pour être affichée dans la langue de la page. */
export class ApiError extends Error {
  constructor(public key: ErrorKey, public status: number, public errors: WaitlistErrors = {}) {
    super(key);
  }
}

const FIELD_KEYS: ErrorKey[] = ["name", "phone", "quartier", "email", "consent"];

// L'API répond en français ; on ne garde que le champ en cause et le code HTTP.
function fieldErrors(status: number, errors: Record<string, unknown> | undefined): WaitlistErrors {
  const out: WaitlistErrors = {};
  for (const field of Object.keys(errors ?? {})) {
    if (status === 409 && field === "phone") out.phone = "phoneTaken";
    else if (status === 409 && field === "email") out.email = "emailTaken";
    else if (FIELD_KEYS.includes(field as ErrorKey)) out[field as "name"] = field as ErrorKey;
  }
  return out;
}

export async function joinWaitlist(values: WaitlistValues): Promise<JoinResult> {
  let res: Response;
  try {
    res = await fetch(`${base}/api/waiting-list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profile: values.profile,
        name: values.name.trim(),
        phone: `+237${nationalDigits(values.phone)}`,
        quartier: values.quartier.trim(),
        email: values.email.trim() || undefined,
        referralCode: values.referralCode.trim() || undefined,
        consent: values.consent,
        location: values.location ?? undefined,
        lang: i18n.language,
      }),
    });
  } catch {
    throw new ApiError("network", 0);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status === 429 ? "tooMany" : "generic", res.status, fieldErrors(res.status, body.errors));
  }
  return body as JoinResult;
}

/** Nombre d'inscrits, ou null si l'API ne répond pas (la page s'affiche quand même). */
export async function getWaitlistCount(): Promise<number | null> {
  try {
    const res = await fetch(`${base}/api/waiting-list/count`);
    if (!res.ok) return null;
    const body = await res.json();
    return typeof body.count === "number" ? body.count : null;
  } catch {
    return null;
  }
}

export async function getInvite(code: string): Promise<{ firstName: string; referralCode: string } | null> {
  try {
    const res = await fetch(`${base}/api/waiting-list/invite/${encodeURIComponent(code)}`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
