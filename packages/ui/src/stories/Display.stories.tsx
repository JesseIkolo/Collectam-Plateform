import type { Meta, StoryObj } from "@storybook/react-vite";
import { Avatar, Badge, Button, EmptyState, Eyebrow, Faq, Logo, ProgressBar, Separator, Skeleton, Spinner, StatCard, TextLink } from "../index";

const meta = { title: "Atomes et organismes/Affichage", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Identité: Story = {
  render: () => (
    <div className="flex flex-col items-start gap-24">
      <Logo />
      <Logo type="symbol" size={48} />
      <div className="rounded-lg bg-ink p-24"><Logo onDark /></div>
      <div className="flex gap-12"><Eyebrow>Pilote Douala · 2026</Eyebrow><Eyebrow tone="brand">Invitation</Eyebrow></div>
    </div>
  ),
};

export const Statuts: Story = {
  render: () => (
    <div className="flex flex-col gap-24">
      <div className="flex flex-wrap gap-8">
        <Badge>Brouillon</Badge><Badge tone="info">En route</Badge><Badge tone="success">Collectée</Badge>
        <Badge tone="warning">En attente</Badge><Badge tone="danger">Annulée</Badge><Badge tone="brand">Nouveau</Badge>
      </div>
      <div className="flex items-center gap-16"><Avatar initials="MN" size="s" /><Avatar initials="MN" /><Avatar initials="MN" size="l" /><Spinner /></div>
      <div className="w-[342px]"><ProgressBar label="Points verts" value={62} /></div>
      <div className="w-[342px]"><ProgressBar label="Défi de la semaine" value={80} tone="eco" /></div>
      <TextLink href="#">Voir toutes les collectes</TextLink>
      <Separator />
    </div>
  ),
};

export const Cartes: Story = {
  render: () => (
    <div className="grid w-[720px] grid-cols-3 gap-16">
      <StatCard label="Encaissé aujourd’hui" value="1 284 500 FCFA" caption="612 paiements · MTN 64 %" />
      <StatCard tone="ink" label="Mes points verts" value="1 240 pts" caption="Encore 260 pts pour un bon de 150 FCFA" />
      <StatCard tone="brand" label="Prochaine collecte" value="Jeudi · 7 h" />
    </div>
  ),
};

export const ÉtatVideEtSquelette: Story = {
  name: "État vide et squelette",
  render: () => (
    <div className="flex gap-32">
      <div className="w-[342px] rounded-lg bg-surface">
        <EmptyState title="Aucune collecte pour l’instant" text="Vos collectes apparaîtront ici dès votre première demande." action={<Button>Demander une collecte</Button>} />
      </div>
      <div className="flex w-[342px] flex-col gap-12">
        <div className="flex items-center gap-12"><Skeleton className="size-40 rounded-full" /><div className="flex flex-1 flex-col gap-8"><Skeleton className="h-[14px] w-[180px]" /><Skeleton className="h-12 w-[120px]" /></div></div>
        <Skeleton className="h-[120px] w-full rounded-lg" />
      </div>
    </div>
  ),
};

export const QuestionsFréquentes: Story = {
  name: "FAQ",
  render: () => (
    <div className="w-[560px]">
      <Faq defaultOpen="prix" items={[
        { id: "prix", question: "Comment le prix d’une collecte est-il calculé ?", answer: "Le prix dépend du volume, du quartier et du créneau choisi. Il s’affiche toujours en FCFA avant le paiement." },
        { id: "paiement", question: "Comment payer avec Mobile Money ?", answer: "Vous choisissez MTN MoMo ou Orange Money, puis vous validez sur votre téléphone." },
      ]} />
    </div>
  ),
};
