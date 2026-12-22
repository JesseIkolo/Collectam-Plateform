import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { Profile } from "./api";

/** Ce que la personne a déjà saisi pendant l'inscription ou la connexion. */
export interface Draft {
  profile: Profile | null;
  /** Numéro tel que saisi, formaté « 6 99 12 34 56 ». */
  phone: string;
  /** Secondes avant de pouvoir redemander un code, et l'heure à laquelle c'était vrai. */
  resendIn: number;
  sentAt: number;
  /** Reçu après vérification du code quand le numéro n'a pas encore de compte. */
  registrationToken: string | null;
  /** Vrai si la personne vient de la waitlist (écran de bienvenue). */
  fromWaitlist: boolean;
}

const EMPTY: Draft = { profile: null, phone: "", resendIn: 0, sentAt: 0, registrationToken: null, fromWaitlist: false };
const KEY = "collectam.signup";

// Gardé pour la durée de l'onglet : un rechargement en cours d'inscription ne fait pas tout perdre.
function load(): Draft {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

interface SignupState { draft: Draft; update: (patch: Partial<Draft>) => void; reset: () => void }
const SignupContext = createContext<SignupState | null>(null);

export function SignupProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft>(load);

  const persist = (next: Draft) => {
    try { window.sessionStorage.setItem(KEY, JSON.stringify(next)); } catch { /* stockage indisponible */ }
    return next;
  };
  const update = useCallback((patch: Partial<Draft>) => setDraft((d) => persist({ ...d, ...patch })), []);
  const reset = useCallback(() => {
    try { window.sessionStorage.removeItem(KEY); } catch { /* stockage indisponible */ }
    setDraft(EMPTY);
  }, []);

  const value = useMemo(() => ({ draft, update, reset }), [draft, update, reset]);
  return <SignupContext.Provider value={value}>{children}</SignupContext.Provider>;
}

export function useSignup(): SignupState {
  const ctx = useContext(SignupContext);
  if (!ctx) throw new Error("useSignup doit être utilisé dans <SignupProvider>");
  return ctx;
}
