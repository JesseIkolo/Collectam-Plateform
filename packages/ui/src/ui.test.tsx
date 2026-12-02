import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { Button, Checkbox, Dialog, FilterBar, IconButton, OtpInput, PhoneField, RadioCardGroup, TextField } from "./index";

describe("Button", () => {
  it("déclenche onClick", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Continuer</Button>);
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("bloque le clic et annonce l'attente pendant le chargement", async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Envoyer</Button>);
    const button = screen.getByRole("button", { name: "Envoyer" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("IconButton", () => {
  it("porte un libellé accessible", () => {
    render(<IconButton label="Fermer" icon={<svg />} />);
    expect(screen.getByRole("button", { name: "Fermer" })).toBeInTheDocument();
  });
});

describe("TextField", () => {
  it("relie le libellé et le message d'erreur au champ", () => {
    render(<TextField label="Nom complet" error="Indiquez votre nom." />);
    const input = screen.getByLabelText("Nom complet");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Indiquez votre nom.");
    expect(screen.getByRole("alert")).toHaveTextContent("Indiquez votre nom.");
  });
});

describe("PhoneField", () => {
  it("est un champ téléphone numérique", () => {
    render(<PhoneField label="Numéro WhatsApp" />);
    const input = screen.getByLabelText("Numéro WhatsApp");
    expect(input).toHaveAttribute("type", "tel");
    expect(input).toHaveAttribute("inputmode", "numeric");
  });
});

describe("Checkbox", () => {
  it("se coche en cliquant sur le libellé", async () => {
    const onCheckedChange = vi.fn();
    render(<Checkbox label="J’accepte" onCheckedChange={onCheckedChange} />);
    await userEvent.click(screen.getByText("J’accepte"));
    expect(onCheckedChange).toHaveBeenCalledWith(true);
  });
});

describe("FilterBar", () => {
  it("expose un choix unique", async () => {
    const onValueChange = vi.fn();
    render(<FilterBar label="Profil" value="menage" onValueChange={onValueChange} options={[{ value: "menage", label: "Ménage" }, { value: "entreprise", label: "Entreprise" }]} />);
    expect(screen.getByRole("radio", { name: "Ménage" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("radio", { name: "Entreprise" }));
    expect(onValueChange).toHaveBeenCalledWith("entreprise");
  });
});

describe("Dialog", () => {
  it("affiche son titre et se ferme avec Échap", async () => {
    const onOpenChange = vi.fn();
    render(<Dialog open onOpenChange={onOpenChange} title="Rejoindre la waitlist" description="Pilote Douala" />);
    expect(screen.getByRole("dialog", { name: "Rejoindre la waitlist" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

function Otp({ onComplete }: { onComplete: (v: string) => void }) {
  const [value, setValue] = useState("");
  return <OtpInput label="Code à 6 chiffres" digitLabel={(n) => `Chiffre ${n}`} value={value} onChange={setValue} onComplete={onComplete} />;
}

describe("OtpInput", () => {
  it("avance de case en case et prévient quand le code est complet", async () => {
    const onComplete = vi.fn();
    render(<Otp onComplete={onComplete} />);
    await userEvent.click(screen.getByLabelText("Chiffre 1"));
    await userEvent.keyboard("482913");
    expect(onComplete).toHaveBeenCalledWith("482913");
    expect(screen.getByLabelText("Chiffre 6")).toHaveValue("3");
  });

  it("accepte un code collé et ignore ce qui n'est pas un chiffre", async () => {
    const onComplete = vi.fn();
    render(<Otp onComplete={onComplete} />);
    await userEvent.click(screen.getByLabelText("Chiffre 1"));
    await userEvent.paste("Code : 48 29 13");
    expect(onComplete).toHaveBeenCalledWith("482913");
  });

  it("efface la case précédente avec Retour arrière", async () => {
    const onComplete = vi.fn();
    render(<Otp onComplete={onComplete} />);
    await userEvent.click(screen.getByLabelText("Chiffre 1"));
    await userEvent.keyboard("48{Backspace}");
    expect(screen.getByLabelText("Chiffre 1")).toHaveValue("4");
    expect(screen.getByLabelText("Chiffre 2")).toHaveValue("");
    expect(onComplete).not.toHaveBeenCalled();
  });
});

describe("RadioCardGroup", () => {
  it("expose un choix unique", async () => {
    const onValueChange = vi.fn();
    render(<RadioCardGroup label="Vous êtes" value="menage" onValueChange={onValueChange} options={[{ value: "menage", title: "Ménage" }, { value: "collecteur", title: "Collecteur" }]} />);
    expect(screen.getByRole("radio", { name: "Ménage" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("radio", { name: "Collecteur" }));
    expect(onValueChange).toHaveBeenCalledWith("collecteur");
  });
});
