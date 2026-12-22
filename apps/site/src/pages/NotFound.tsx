import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { EmptyState } from "@collectam/ui";
import { SiteHeader } from "../components/SiteHeader";

export default function NotFound() {
  const { t } = useTranslation();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto flex min-h-[60dvh] max-w-content items-center justify-center px-16">
        <EmptyState
          title={t("notFound.title")}
          text={t("notFound.text")}
          action={<Link to="/" className="ct-state ct-focus inline-flex h-[44px] items-center rounded-full bg-brand px-20 text-label-l text-on-brand">{t("notFound.back")}</Link>}
        />
      </main>
    </>
  );
}
