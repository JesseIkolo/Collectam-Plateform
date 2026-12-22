import type { ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "./cn";
import { IconButton } from "./IconButton";

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  /** Figma : Taille S (440 px) / M (560 px). */
  size?: "s" | "m";
  children?: ReactNode;
  /** Boutons d'action, l'action principale en dernier. */
  actions?: ReactNode;
  /** Élément affiché au-dessus du titre (sur-titre, pastille). */
  header?: ReactNode;
  closeLabel?: string;
}

const overlay = "ct-fade-in fixed inset-0 z-40 bg-[rgb(0_29_42_/_0.6)]";

/** Figma : Modale. Focus piégé, Échap ferme. Sur petit écran, elle prend toute la largeur en bas. */
export function Dialog({ open, onOpenChange, title, description, size = "m", children, actions, header, closeLabel = "Fermer" }: DialogProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={overlay} />
        <div className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto sm:items-center sm:p-24">
          <DialogPrimitive.Content
           
            className={cn(
              "ct-rise flex max-h-[100dvh] w-full flex-col gap-20 overflow-y-auto rounded-t-xl bg-surface p-24 shadow-elevation-3 focus:outline-none sm:rounded-xl sm:p-40",
              size === "s" ? "sm:max-w-[440px]" : "sm:max-w-[560px]",
            )}
          >
            <div className="flex items-start justify-between gap-16">
              <div className="flex min-w-0 flex-col gap-16">
                {header}
                <div className="flex flex-col gap-8">
                  <DialogPrimitive.Title className="font-display text-heading-h3 text-primary">{title}</DialogPrimitive.Title>
                  {description ? <DialogPrimitive.Description className="text-body-m text-secondary">{description}</DialogPrimitive.Description> : null}
                </div>
              </div>
              <DialogPrimitive.Close asChild>
                <IconButton label={closeLabel} icon={<X size={20} />} size="m" className="-mr-8 -mt-8" />
              </DialogPrimitive.Close>
            </div>
            {children}
            {actions ? <div className="flex flex-col-reverse gap-12 sm:flex-row sm:justify-end">{actions}</div> : null}
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}

/** Figma : Feuille basse. Monte du bas de l'écran sur mobile ; 32 px sous la dernière action. */
export function BottomSheet({ open, onOpenChange, title, description, children, actions }: BottomSheetProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={overlay} />
        <DialogPrimitive.Content className="ct-sheet-up fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] w-full max-w-[560px] flex-col items-center gap-16 overflow-y-auto rounded-t-xl bg-surface px-20 pb-32 pt-16 shadow-elevation-3 focus:outline-none">
          <span className="h-4 w-40 shrink-0 rounded-full bg-strong" aria-hidden="true" />
          <div className="flex w-full flex-col gap-8">
            <DialogPrimitive.Title className="font-display text-heading-h4 text-primary">{title}</DialogPrimitive.Title>
            {description ? <DialogPrimitive.Description className="text-body-s text-secondary">{description}</DialogPrimitive.Description> : null}
          </div>
          {children ? <div className="w-full">{children}</div> : null}
          {actions ? <div className="flex w-full flex-col gap-8">{actions}</div> : null}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
