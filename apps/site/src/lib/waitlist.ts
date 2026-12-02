import { QUARTIER_COORDS, type Position } from "@collectam/geo";

export type Profile = "menage" | "entreprise" | "collecteur";

export interface WaitlistValues {
  profile: Profile;
  name: string;
  phone: string;
  quartier: string;
  email: string;
  referralCode: string;
  consent: boolean;
  /** Position de l'appareil, seulement si la personne a choisi de la partager. */
  location: Position | null;
}

/** Clé de message dans la section « errors » des traductions. */
export type ErrorKey = "name" | "phone" | "quartier" | "email" | "consent" | "phoneTaken" | "emailTaken" | "network" | "tooMany" | "generic";

export type WaitlistErrors = Partial<Record<keyof WaitlistValues, ErrorKey>>;

export const emptyWaitlistValues: WaitlistValues = {
  profile: "menage",
  name: "",
  phone: "",
  quartier: "",
  email: "",
  referralCode: "",
  consent: false,
  location: null,
};

/** Garde les 9 chiffres du numéro national, quel que soit le format saisi. */
export function nationalDigits(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00237")) digits = digits.slice(5);
  else if (digits.startsWith("237") && digits.length === 12) digits = digits.slice(3);
  return digits;
}

/** « 699123456 » → « 6 99 12 34 56 ». */
export function formatPhone(raw: string): string {
  const d = nationalDigits(raw).slice(0, 9);
  return [d.slice(0, 1), d.slice(1, 3), d.slice(3, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");
}

/** Mêmes règles que l'API (server/controllers/waitingUserController.js). Renvoie des clés de message. */
export function validateWaitlist(values: WaitlistValues): WaitlistErrors {
  const errors: WaitlistErrors = {};
  if (values.name.trim().length < 2) errors.name = "name";
  if (!/^6\d{8}$/.test(nationalDigits(values.phone))) errors.phone = "phone";
  if (values.quartier.trim().length < 2) errors.quartier = "quartier";
  if (values.email.trim() && !/^\S+@\S+\.\S+$/.test(values.email.trim())) errors.email = "email";
  if (!values.consent) errors.consent = "consent";
  return errors;
}

export const QUARTIERS = QUARTIER_COORDS.map((q) => q.name);
