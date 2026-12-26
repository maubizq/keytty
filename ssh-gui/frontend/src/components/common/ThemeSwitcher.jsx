import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Monitor } from "lucide-react";
import { THEMES, getTheme, setTheme } from "../../services/theme";

export default function ThemeSwitcher() {
  const { t } = useTranslation();
  const [current, setCurrent] = useState(getTheme);

  useEffect(() => {
    const refresh = () => setCurrent(getTheme());
    window.addEventListener("themechange", refresh);
    return () => window.removeEventListener("themechange", refresh);
  }, []);

  const isSelected = (id) => {
    if (current === id) return true;
    if (current === "dark" && id === "keytty-dark") return true;
    if (current === "light" && id === "keytty-light") return true;
    return false;
  };

  return (
    <div className="theme-grid" role="radiogroup" aria-label={t("settings.theme.title")}>
      <button
        type="button"
        role="radio"
        aria-checked={current === "system"}
        className={`theme-card${current === "system" ? " active" : ""}`}
        onClick={() => setTheme("system")}
      >
        <div className="theme-card-preview theme-card-preview-system">
          <Monitor size={14} />
        </div>
        <div className="theme-card-label">
          <span>{t("settings.theme.system")}</span>
          {current === "system" && <Check size={13} />}
        </div>
      </button>

      {THEMES.map((preset) => {
        const active = isSelected(preset.id);
        return (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={active}
            className={`theme-card${active ? " active" : ""}`}
            onClick={() => setTheme(preset.id)}
          >
            <div className="theme-card-preview" style={{ background: preset.preview[0] }}>
              <span className="theme-swatch-surface" style={{ background: preset.preview[1] }} />
              <span className="theme-swatch-accent" style={{ background: preset.preview[2] }} />
            </div>
            <div className="theme-card-label">
              <span>{preset.name}</span>
              {active && <Check size={13} />}
            </div>
          </button>
        );
      })}
    </div>
  );
}
