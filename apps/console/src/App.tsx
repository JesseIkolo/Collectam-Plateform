import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { EmptyState, Spinner } from "@collectam/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import { ChallengeProvider } from "./lib/challenge";
import Dashboard from "./pages/Dashboard";
import Forgot from "./pages/Forgot";
import Login from "./pages/Login";
import Reset from "./pages/Reset";
import TwoFactor from "./pages/TwoFactor";

function Loading() {
  const { t } = useTranslation();
  return <div className="flex min-h-[100dvh] items-center justify-center text-brand" role="status" aria-label={t("common.loading")}><Spinner size={24} /></div>;
}

function Private({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user === undefined) return <Loading />;
  return user ? <>{children}</> : <Navigate to="/connexion" replace />;
}

function Guest({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user === undefined) return <Loading />;
  return user ? <Navigate to="/" replace /> : <>{children}</>;
}

function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-[100dvh] items-center justify-center">
      <EmptyState title={t("notFound.title")} action={<Link to="/" className="ct-state ct-focus inline-flex h-[44px] items-center rounded-full bg-brand px-20 text-label-l text-on-brand">{t("notFound.back")}</Link>} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ChallengeProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Private><Dashboard /></Private>} />
            <Route path="/connexion" element={<Guest><Login /></Guest>} />
            <Route path="/verification" element={<Guest><TwoFactor /></Guest>} />
            <Route path="/mot-de-passe-oublie" element={<Guest><Forgot /></Guest>} />
            <Route path="/nouveau-mot-de-passe" element={<Guest><Reset /></Guest>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </ChallengeProvider>
    </AuthProvider>
  );
}
