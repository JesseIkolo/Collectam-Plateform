import { useState } from "react";
import { Check, Copy, Leaf, MessageCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@collectam/ui";
import type { JoinResult } from "../lib/api";
import { formatPhone } from "../lib/waitlist";

export function inviteUrl(code: string): string {
  return `${window.location.origin}/i/${code.toLowerCase()}`;
}

/** Figma : L3 · Confirmation et parrainage. */
/** Valeurs à injecter dans success.title et success.text. */
export function successParams(result: JoinResult, phone: string) {
  return { name: result.firstName, position: result.position, quartier: result.quartier, phone: formatPhone(phone) };
}

export function WaitlistSuccess({ result, phone, onClose, heading = true }: { result: JoinResult; phone: string; onClose?: () => void; heading?: boolean }) {
  const { t } = useTranslation();
  const params = successParams(result, phone);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const url = inviteUrl(result.referralCode);
  const shareText = t("success.shareText", { url });

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("done");
    } catch {
      setCopied("failed");
    }
  };

  return (
    <div className="flex flex-col gap-24">
      {heading ? <span className="flex size-[56px] items-center justify-center rounded-full bg-eco text-on-brand" aria-hidden="true"><Leaf size={24} /></span> : null}
      {heading ? (
        <div className="flex flex-col gap-8" role="status">
          <h2 className="font-display text-heading-h3 text-primary">{t("success.title", params)}</h2>
          <p className="text-body-m text-secondary">{t("success.text", params)}</p>
        </div>
      ) : null}

      <div className="flex gap-16 rounded-lg bg-eco-subtle p-20">
        <span className="flex size-40 shrink-0 items-center justify-center rounded-full bg-surface text-eco" aria-hidden="true"><Leaf size={20} /></span>
        <div className="flex flex-col gap-4">
          <p className="text-label-l text-primary">{t("success.inviteTitle")}</p>
          <p className="text-body-s text-secondary">{t("success.inviteText")}</p>
        </div>
      </div>

      <div className="flex flex-col gap-8">
        <label htmlFor="lien-parrainage" className="text-label-m text-primary">{t("success.link")}</label>
        <div className="flex flex-col gap-8 sm:flex-row">
          <input id="lien-parrainage" readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="ct-focus h-[56px] min-w-0 flex-1 rounded-md border border-strong bg-surface px-16 text-body-m text-primary" />
          <Button variant="secondary" size="l" onClick={copy} icon={copied === "done" ? <Check size={20} /> : <Copy size={20} />}>
            {copied === "done" ? t("success.copied") : t("success.copy")}
          </Button>
        </div>
        <p className="text-caption text-secondary" aria-live="polite">
          {copied === "failed" ? t("success.copyFailed") : copied === "done" ? t("success.copiedLive") : ""}
        </p>
      </div>

      <div className="flex flex-col gap-8">
        <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer" className="ct-state ct-focus inline-flex h-[56px] w-full items-center justify-center gap-12 rounded-full bg-eco px-24 text-label-l text-on-brand">
          {t("success.share")} <MessageCircle size={20} aria-hidden="true" />
        </a>
        {onClose ? <Button variant="ghost" onClick={onClose} fullWidth>{t("success.later")}</Button> : null}
      </div>
    </div>
  );
}
