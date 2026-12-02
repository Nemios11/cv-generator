import { useEffect } from "react";
import { useTranslation } from "react-i18next";

/** IT/EN switch; keeps <html lang> in sync with the selected language. */
export function LanguageToggle() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith("it") ? "it" : "en";

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const target = lang === "en" ? "IT" : "EN";
  return (
    <button
      type="button"
      className="link-button"
      // The visible text starts the accessible name (WCAG 2.5.3, label in name):
      // voice control users say "IT", screen readers hear what it does.
      aria-label={`${target} · ${t("switchLanguage")}`}
      onClick={() => void i18n.changeLanguage(lang === "en" ? "it" : "en")}
    >
      {target}
    </button>
  );
}
