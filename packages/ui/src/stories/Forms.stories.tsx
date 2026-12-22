import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Checkbox, FilterBar, PhoneField, RadioGroup, Select, Switch, Textarea, TextField } from "../index";

const meta = { title: "Molécules/Formulaires", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const column = "flex w-[342px] flex-col gap-24";

export const Champs: Story = {
  render: () => (
    <div className={column}>
      <TextField label="Nom complet" placeholder="Mireille Nkotto" />
      <TextField label="Quartier" defaultValue="Bonamoussadi" hint="Douala V" />
      <TextField label="Nom complet" error="Indiquez votre nom complet." />
      <TextField label="Code de parrainage" defaultValue="MIREILLE-7K2" disabled />
      <PhoneField label="Numéro WhatsApp" placeholder="6 99 12 34 56" hint="Nous vous écrirons uniquement à propos du pilote." />
      <PhoneField label="Numéro WhatsApp" defaultValue="6 99 12" error="Indiquez un numéro camerounais à 9 chiffres." />
    </div>
  ),
};

export const ListeEtZoneDeTexte: Story = {
  name: "Liste déroulante et zone de texte",
  render: function Render() {
    const [text, setText] = useState("Portail bleu, sonner deux fois.");
    return (
      <div className={column}>
        <Select label="Type de déchet" placeholder="Choisir un type" options={[{ value: "menagers", label: "Ordures ménagères" }, { value: "plastique", label: "Plastique" }, { value: "verre", label: "Verre" }, { value: "encombrants", label: "Encombrants" }]} />
        <Select label="Type de déchet" placeholder="Choisir un type" error="Choisissez un type de déchet." options={[{ value: "menagers", label: "Ordures ménagères" }]} />
        <Textarea label="Précisions pour le collecteur" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
    );
  },
};

export const Choix: Story = {
  render: function Render() {
    const [slot, setSlot] = useState("8");
    const [on, setOn] = useState(true);
    const [profile, setProfile] = useState("menage");
    return (
      <div className={column}>
        <Checkbox label="J’accepte d’être contacté·e sur WhatsApp" defaultChecked />
        <Checkbox label="Recevoir les rappels la veille" />
        <Checkbox label="J’accepte les conditions" error="Votre accord est nécessaire." />
        <RadioGroup label="Créneau de 2 heures" value={slot} onValueChange={setSlot} options={[{ value: "8", label: "8 h – 10 h" }, { value: "10", label: "10 h – 12 h" }, { value: "16", label: "16 h – 18 h · complet", disabled: true }]} />
        <Switch label="Notifications WhatsApp" checked={on} onCheckedChange={setOn} />
        <FilterBar label="Vous êtes" value={profile} onValueChange={setProfile} options={[{ value: "menage", label: "Ménage" }, { value: "entreprise", label: "Entreprise" }, { value: "collecteur", label: "Collecteur" }]} />
      </div>
    );
  },
};
