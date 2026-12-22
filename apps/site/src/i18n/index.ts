import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en";
import es from "./es";
import fr from "./fr";

export const LANGUAGES = ["fr", "en", "es"] as const;
export type Language = (typeof LANGUAGES)[number];

const STORAGE_KEY = "collectam.lang";
const isLanguage = (value: unknown): value is Language => LANGUAGES.includes(value as Language);

// Langue choisie précédemment, sinon celle du navigateur, sinon le français.
function initialLanguage(): Language {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLanguage(stored)) return stored;
  } catch {
    // Stockage indisponible (navigation privée) : on continue sans.
  }
  const browser = typeof navigator !== "undefined" ? navigator.language.slice(0, 2).toLowerCase() : "fr";
  return isLanguage(browser) ? browser : "fr";
}

const apply = (lng: string) => {
  document.documentElement.lang = lng;
  document.title = i18n.t("meta.title");
};

i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr }, en: { translation: en }, es: { translation: es } },
  lng: initialLanguage(),
  fallbackLng: "fr",
  interpolation: { escapeValue: false },
});

apply(i18n.language);
i18n.on("languageChanged", (lng) => {
  apply(lng);
  try {
    window.localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    // Sans stockage, le choix vaut pour cette visite seulement.
  }
});

export default i18n;
