const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export interface User {
  id: string;
  name: string;
  firstName?: string;
  phone: string;
  role: string;
  profile?: string;
}

/** Erreur d'API : code HTTP, raison donnée par le serveur et données utiles à l'écran. */
export class ApiError extends Error {
  constructor(public status: number, public reason: string, public data: Record<string, unknown> = {}) {
    super(reason);
  }
}

async function call<T>(path: string, { method = "GET", body, renew = false }: { method?: "GET" | "POST"; body?: unknown; renew?: boolean } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}/api${path}`, {
      method,
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network");
  }
  if (res.status === 401 && renew) {
    await call("/auth/refresh", { method: "POST" });
    return call<T>(path, { method, body });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof data.reason === "string" ? data.reason : "generic", data);
  return data as T;
}

export type LoginResult =
  | { twoFactor: false; user: User }
  | { twoFactor: true; challengeToken: string; maskedPhone: string; resendIn: number };

export const api = {
  login: (phone: string, password: string, remember: boolean, lang: string) => call<LoginResult>("/auth/web/login", { method: "POST", body: { phone, password, remember, lang } }),
  verify: (challengeToken: string, code: string, trustDevice: boolean) => call<{ user: User }>("/auth/web/verify", { method: "POST", body: { challengeToken, code, trustDevice } }),
  resend: (challengeToken: string, lang: string) => call<{ resendIn: number }>("/auth/web/resend", { method: "POST", body: { challengeToken, lang } }),
  requestReset: (phone: string, lang: string) => call<{ maskedPhone: string; resendIn: number }>("/auth/web/password/request", { method: "POST", body: { phone, lang } }),
  resetPassword: (phone: string, code: string, password: string) => call<{ user: User }>("/auth/web/password/reset", { method: "POST", body: { phone, code, password } }),
  me: () => call<{ user: User }>("/auth/me", { renew: true }),
  logout: () => call<{ message: string }>("/auth/logout", { method: "POST" }),
};

/** Comptes admis dans la console : équipe Collectam et entreprises. */
export const isProfessional = (user: User) => ["admin", "manager"].includes(user.role) || user.profile === "entreprise";
