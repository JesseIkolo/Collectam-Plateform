import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

/** Seconde étape en cours, gardée en mémoire seulement : un rechargement ramène à la connexion. */
export interface Challenge { challengeToken: string; maskedPhone: string; resendIn: number; sentAt: number }

const Ctx = createContext<{ challenge: Challenge | null; setChallenge: (c: Challenge | null) => void } | null>(null);

export function ChallengeProvider({ children }: { children: ReactNode }) {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const value = useMemo(() => ({ challenge, setChallenge }), [challenge]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChallenge() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useChallenge doit être utilisé dans <ChallengeProvider>");
  return ctx;
}

/** Secondes restantes avant de pouvoir redemander un code. */
export const remainingSeconds = (resendIn: number, sentAt: number, now: number) => Math.max(0, Math.ceil(resendIn - (now - sentAt) / 1000));
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
