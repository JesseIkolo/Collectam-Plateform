import { BrowserRouter, Route, Routes } from "react-router-dom";
import { lazy, Suspense } from "react";
import Invite from "./pages/Invite";
import Landing from "./pages/Landing";
import NotFound from "./pages/NotFound";

// La carte charge Leaflet : elle ne pèse pas sur la page d'accueil.
const Instawaste = lazy(() => import("./pages/Instawaste"));

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/i/:code" element={<Invite />} />
        <Route path="/instawaste" element={<Suspense fallback={null}><Instawaste /></Suspense>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
