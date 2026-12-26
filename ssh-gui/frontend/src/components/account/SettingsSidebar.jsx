import { Download, Palette, Shield } from "lucide-react";

const ITEMS = [
  { id: "appearance", icon: Palette },
  { id: "security", icon: Shield },
  { id: "updates", icon: Download },
];

export default function SettingsSidebar({ activeSection, onSelect, t }) {
  return (
    <aside className="settings-sidebar">
      <h2>{t("settings.title")}</h2>
      <nav aria-label={t("settings.title")}>
        {ITEMS.map(({ id, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`settings-nav-item${activeSection === id ? " active" : ""}`}
            onClick={() => onSelect(id)}
          >
            <Icon size={15} aria-hidden="true" />
            <span>{t(`settings.sections.${id}`)}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}
