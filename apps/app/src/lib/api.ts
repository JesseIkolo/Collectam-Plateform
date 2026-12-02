import type { Position } from "@collectam/geo";

const base = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export type Profile = "menage" | "entreprise" | "collecteur";

export interface User {
  id: string;
  name: string;
  firstName?: string;
  phone: string;
  role: string;
  profile?: Profile;
  quartier?: string;
  landmark?: string;
  lang?: string;
}

/** Erreur d'API : code HTTP, raison donnée par le serveur et données utiles à l'écran. */
export class ApiError extends Error {
  constructor(public status: number, public reason: string, public data: Record<string, unknown> = {}) {
    super(reason);
  }
}

interface CallOptions {
  method?: "GET" | "POST";
  body?: unknown;
  /** Tente un renouvellement de session sur un 401, puis rejoue l'appel une fois. */
  renew?: boolean;
}

async function call<T>(path: string, { method = "GET", body, renew = false }: CallOptions = {}): Promise<T> {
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
  if (!res.ok) throw new ApiError(res.status, typeof data.reason === "string" ? data.reason : res.status === 429 ? "limit" : "generic", data);
  return data as T;
}

export interface CodeSent { channel: "whatsapp"; expiresIn: number; resendIn: number }
export type Verified =
  | { registered: true; user: User }
  | { registered: false; registrationToken: string; expiresIn: number };

export interface Registration {
  registrationToken: string;
  name: string;
  profile: Profile;
  quartier: string;
  landmark: string;
  lang: string;
  location?: Position | null;
}

export const api = {
  requestCode: (phone: string, lang: string) => call<CodeSent>("/auth/phone/request", { method: "POST", body: { phone, lang } }),
  verifyCode: (phone: string, code: string) => call<Verified>("/auth/phone/verify", { method: "POST", body: { phone, code } }),
  register: (data: Registration) => call<{ user: User; fromWaitlist: boolean }>("/auth/phone/register", { method: "POST", body: data }),
  me: () => call<{ user: User }>("/auth/me", { renew: true }),
  logout: () => call<{ message: string }>("/auth/logout", { method: "POST" }),
};
