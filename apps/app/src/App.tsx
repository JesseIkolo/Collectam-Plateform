import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import { EmptyState, Spinner } from "@collectam/ui";
import { AuthProvider, useAuth } from "./lib/auth";
import { SignupProvider } from "./lib/signup";
import Account from "./pages/Account";
import Cleaned from "./pages/Cleaned";
import CodeEntry from "./pages/CodeEntry";
import Created from "./pages/Created";
import Details from "./pages/Details";
import Dossier from "./pages/Dossier";
import Home from "./pages/Home";
import Missions from "./pages/Missions";
import PhoneEntry from "./pages/PhoneEntry";
import ProfileChoice from "./pages/ProfileChoice";
import Proof from "./pages/Proof";
import Reports from "./pages/Reports";
import ReportWizard from "./pages/ReportWizard";
import Welcome from "./pages/Welcome";

function Loading() {
  const { t } = useTranslation();
  return <div className="flex min-h-[100dvh] items-center justify-center text-brand" role="status" aria-label={t("common.loading")}><Spinner size={24} /></div>;
}

/** Écrans réservés aux personnes connectées. */
function Private({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user === undefined) return <Loading />;
  return user ? <>{children}</> : <Navigate to="/" replace />;
}

/** Écrans d'entrée : une personne déjà connectée va directement à l'accueil. */
function Guest({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user === undefined) return <Loading />;
  return user ? <Navigate to="/accueil" replace /> : <>{children}</>;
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
      <SignupProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Guest><Welcome /></Guest>} />
            <Route path="/inscription/profil" element={<Guest><ProfileChoice /></Guest>} />
            <Route path="/inscription/telephone" element={<Guest><PhoneEntry mode="signup" /></Guest>} />
            <Route path="/inscription/code" element={<Guest><CodeEntry mode="signup" /></Guest>} />
            {/* Hors de <Guest> : la session s'ouvre sur cet écran, juste avant de passer à la bienvenue. */}
            <Route path="/inscription/informations" element={<Details />} />
            <Route path="/inscription/bienvenue" element={<Private><Created /></Private>} />
            <Route path="/connexion" element={<Guest><PhoneEntry mode="login" /></Guest>} />
            <Route path="/connexion/code" element={<Guest><CodeEntry mode="login" /></Guest>} />
            <Route path="/accueil" element={<Private><Home /></Private>} />
            <Route path="/profil" element={<Private><Account /></Private>} />
            <Route path="/signaler" element={<Private><ReportWizard /></Private>} />
            <Route path="/signalements" element={<Private><Reports /></Private>} />
            <Route path="/signalements/:id" element={<Private><Cleaned /></Private>} />
            <Route path="/dossier" element={<Private><Dossier /></Private>} />
            <Route path="/missions" element={<Private><Missions /></Private>} />
            <Route path="/missions/:id/preuve" element={<Private><Proof /></Private>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </SignupProvider>
    </AuthProvider>
  );
}
