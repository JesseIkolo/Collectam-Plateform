import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { BottomSheet, Button, Dialog } from "../index";

const meta = { title: "Organismes/Superpositions" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Modale: Story = {
  render: function Render() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Ouvrir la modale</Button>
        <Dialog open={open} onOpenChange={setOpen} size="s" title="Confirmer le reversement" description="46 collecteurs recevront 912 300 FCFA par Mobile Money. Cette action demande une seconde validation."
          actions={<><Button variant="secondary" onClick={() => setOpen(false)}>Annuler</Button><Button onClick={() => setOpen(false)}>Confirmer</Button></>} />
      </>
    );
  },
};

export const ModaleDanger: Story = {
  name: "Modale · ton danger",
  render: function Render() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button variant="danger" onClick={() => setOpen(true)}>Annuler la collecte</Button>
        <Dialog open={open} onOpenChange={setOpen} size="s" title="Annuler cette collecte ?" description="Le collecteur est déjà en route. 500 FCFA de frais seront retenus sur le remboursement."
          actions={<><Button variant="secondary" onClick={() => setOpen(false)}>Garder la collecte</Button><Button variant="danger" onClick={() => setOpen(false)}>Annuler la collecte</Button></>} />
      </>
    );
  },
};

export const FeuilleBasse: Story = {
  name: "Feuille basse",
  render: function Render() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button onClick={() => setOpen(true)}>Ouvrir la feuille</Button>
        <BottomSheet open={open} onOpenChange={setOpen} title="Signaler ce dépôt ?" description="Votre position et la photo seront envoyées à l’équipe Collectam. Vous gagnez 50 points une fois le signalement validé."
          actions={<><Button size="l" fullWidth onClick={() => setOpen(false)}>Envoyer le signalement</Button><Button size="l" variant="ghost" fullWidth onClick={() => setOpen(false)}>Plus tard</Button></>} />
      </>
    );
  },
};
