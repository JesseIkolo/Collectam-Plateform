import { useState, type ReactNode } from "react";
import { CircleAlert, IdCard, LayoutDashboard, LogOut } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NavLink, useNavigate } from "react-router-dom";
import { Avatar, cn, Logo } from "@collectam/ui";
import { isStaff, type User } from "../lib/api";
import { useAuth } from "../lib/auth";
import { LanguageSwitcher } from "./AuthLayout";

const initialsOf = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");

export function roleKey(user: User): "roleAdmin" | "roleManager" | "roleEntreprise" | "roleOther" {
  if (user.role === "admin") return "roleAdmin";
  if (user.role === "manager") return "roleManager";
  return user.profile === "entreprise" ? "roleEntreprise" : "roleOther";
}

/** Figma : Barre latérale back-office / espace client. Sur desktop, le menu est toujours à gauche. */
export function Shell({ user, children }: { user: User; children: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [busy, setBusy] = useState(false);
  // Seules les rubriques qui existent sont listées ; les suivantes arrivent par sprint.
  const items = [
    { to: "/", label: t("shell.dashboard"), icon: LayoutDashboard },
    ...(isStaff(user) ? [{ to: "/signalements", label: t("shell.reports"), icon: CircleAlert }, { to: "/collecteurs", label: t("shell.dossiers"), icon: IdCard }] : []),
  ];

  const out = async () => {
    setBusy(true);
    await logout();
    navigate("/connexion", { replace: true });
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-canvas md:flex-row">
      <aside className="flex shrink-0 flex-col gap-24 bg-ink p-16 text-on-ink md:sticky md:top-0 md:h-[100dvh] md:w-[264px]">
        <div className="flex items-center justify-between px-8 pt-8">
          <Logo onDark />
        </div>
        <nav aria-label={t("shell.nav")} className="flex flex-1 flex-col gap-4">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end className={({ isActive }) => cn("ct-focus flex h-[44px] items-center gap-12 rounded-md px-12 text-label-l", isActive ? "bg-brand text-on-brand" : "text-on-dark-secondary hover:bg-on-dark-subtle")}>
              <Icon size={20} aria-hidden="true" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-12 rounded-lg bg-on-dark-subtle p-12">
          <Avatar initials={initialsOf(user.name)} />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-label-m">{user.name}</span>
            <span className="truncate text-caption text-on-dark-secondary">{t(`shell.${roleKey(user)}`)}</span>
          </div>
          <button type="button" onClick={out} disabled={busy} aria-label={t("shell.logout")} title={t("shell.logout")} className="ct-focus flex size-[44px] shrink-0 items-center justify-center rounded-full text-on-ink hover:bg-on-dark-subtle disabled:opacity-50">
            <LogOut size={20} aria-hidden="true" />
          </button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex justify-end px-24 pt-8"><LanguageSwitcher /></div>
        <main className="flex flex-1 flex-col gap-24 px-24 pb-48 md:px-40">{children}</main>
      </div>
    </div>
  );
}
