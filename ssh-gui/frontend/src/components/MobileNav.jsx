import { useTranslation } from "react-i18next";
import { Zap, FolderOpen, Terminal, ArrowLeftRight, Cable, Network, Cpu } from "lucide-react";

const ITEMS = [
  { id: "terminal", labelKey: "mobile.console", icon: <Terminal size={16} /> },
  { id: "resources", labelKey: "mobile.resources", icon: <Cpu size={16} /> },
  { id: "files", labelKey: "mobile.files", icon: <FolderOpen size={16} /> },
  { id: "transfers", labelKey: "panel.transfers", icon: <ArrowLeftRight size={16} /> },
  { id: "tunnels", labelKey: "panel.tunnels", icon: <Cable size={16} /> },
  { id: "ports", labelKey: "panel.ports", icon: <Network size={16} /> },
  { id: "snippets", labelKey: "panel.snippets", icon: <Zap size={16} /> },
];

export default function MobileNav({ view, onChange, hideFiles }) {
  const { t } = useTranslation();
  return (
    <nav className="mobile-nav" aria-label="Navigation">
      {ITEMS.filter((item) => !(hideFiles && item.id === "files")).map((item) => (
        <button
          key={item.id}
          type="button"
          className={`mobile-nav-item${view === item.id ? " active" : ""}`}
          onClick={() => onChange(item.id)}
          ref={(el) => {
            if (el && view === item.id) el.scrollIntoView({ inline: "center", block: "nearest" });
          }}
        >
          <span className="mobile-nav-icon">{item.icon}</span>
          <span className="mobile-nav-label">{t(item.labelKey)}</span>
        </button>
      ))}
    </nav>
  );
}
