import { useEffect, useState } from "react";
import { Dialog, Eyebrow } from "@collectam/ui";
import type { JoinResult } from "../lib/api";
import type { Profile } from "../lib/waitlist";
import { WaitlistForm } from "./WaitlistForm";
import { Leaf } from "lucide-react";
import { useTranslation } from "react-i18next";
import { successParams, WaitlistSuccess } from "./WaitlistSuccess";

export interface WaitlistDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile?: Profile;
  onJoined?: () => void;
}

/** Figma : Modale waitlist (L2) puis Modale confirmation (L3). */
export function WaitlistDialog({ open, onOpenChange, profile = "menage", onJoined }: WaitlistDialogProps) {
  const { t } = useTranslation();
  const [done, setDone] = useState<{ result: JoinResult; phone: string } | null>(null);

  // À la réouverture, on repart d'un formulaire vide.
  useEffect(() => {
    if (open) setDone(null);
  }, [open]);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={done ? t("success.title", successParams(done.result, done.phone)) : t("form.title")}
      description={done ? t("success.text", successParams(done.result, done.phone)) : t("form.intro")}
      header={done ? <span className="flex size-[56px] items-center justify-center rounded-full bg-eco text-on-brand" aria-hidden="true"><Leaf size={24} /></span> : <Eyebrow tone="brand" className="self-start">{t("common.pilot")}</Eyebrow>}
      closeLabel={t("common.close")}
    >
      {done ? (
        <WaitlistSuccess heading={false} result={done.result} phone={done.phone} onClose={() => onOpenChange(false)} />
      ) : (
        <WaitlistForm
          key={profile}
          initialProfile={profile}
          onSuccess={(result, values) => {
            setDone({ result, phone: values.phone });
            onJoined?.();
          }}
        />
      )}
    </Dialog>
  );
}
