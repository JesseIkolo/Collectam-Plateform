import type { Meta, StoryObj } from "@storybook/react-vite";
import { ArrowRight, Plus, X } from "lucide-react";
import { Button, IconButton } from "../index";

const meta = {
  title: "Atomes/Bouton",
  component: Button,
  args: { children: "Continuer", variant: "primary", size: "m" },
  argTypes: {
    variant: { control: "inline-radio", options: ["primary", "secondary", "ghost", "eco", "danger"] },
    size: { control: "inline-radio", options: ["s", "m", "l"] },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Défaut: Story = { args: { icon: <ArrowRight size={20} /> } };
export const Chargement: Story = { args: { loading: true } };
export const Désactivé: Story = { args: { disabled: true } };

export const Variantes: Story = {
  render: (args) => (
    <div className="flex flex-col gap-16">
      {(["primary", "secondary", "ghost", "eco", "danger"] as const).map((variant) => (
        <div key={variant} className="flex items-center gap-16">
          {(["s", "m", "l"] as const).map((size) => (
            <Button key={size} {...args} variant={variant} size={size} icon={<ArrowRight size={size === "s" ? 16 : 20} />} />
          ))}
          <Button {...args} variant={variant} loading />
          <Button {...args} variant={variant} disabled />
        </div>
      ))}
    </div>
  ),
};

export const BoutonIcône: Story = {
  name: "Bouton icône",
  render: () => (
    <div className="flex items-center gap-16">
      <IconButton label="Ajouter" icon={<Plus size={20} />} variant="primary" />
      <IconButton label="Ajouter" icon={<Plus size={20} />} variant="secondary" />
      <IconButton label="Fermer" icon={<X size={20} />} variant="ghost" />
      <IconButton label="Ajouter" icon={<Plus size={20} />} variant="accent" size="l" />
      <IconButton label="Ajouter" icon={<Plus size={20} />} variant="primary" disabled />
    </div>
  ),
};
