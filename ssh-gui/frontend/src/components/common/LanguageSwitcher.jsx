import { Globe } from "lucide-react";
import { useTranslation } from "react-i18next";
import KeyttySelect from "./KeyttySelect";

const LANGUAGES = [
  { code: "es", label: "Español" },
  { code: "en", label: "English" },
];

export default function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const currentLanguage = i18n.resolvedLanguage || i18n.language || "es";

  return (
    <div className="language-switcher">
      <span className="language-switcher-icon" aria-hidden="true">
        <Globe size={13} />
      </span>
      <span className="sr-only">{t("settings.language")}</span>
      <KeyttySelect
        ariaLabel={t("settings.language")}
        value={currentLanguage.split("-")[0]}
        onChange={(val) => i18n.changeLanguage(val)}
      >
        {LANGUAGES.map((language) => (
          <option key={language.code} value={language.code}>
            {language.label}
          </option>
        ))}
      </KeyttySelect>
    </div>
  );
}
