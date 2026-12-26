import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, ScrollText, Search, Trash2 } from "lucide-react";

export default function LogsView({ logs = [], onClear }) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState("all");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((entry) => {
      if (level !== "all" && entry.level !== level) return false;
      if (!q) return true;
      return [entry.source, entry.message, entry.level].some((v) =>
        String(v || "").toLowerCase().includes(q),
      );
    });
  }, [logs, search, level]);

  const handleExport = () => {
    const lines = filtered.map(
      (e) => `[${e.timestamp}] [${e.level.toUpperCase()}] [${e.source}] ${e.message}`,
    );
    const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `keytty-logs-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="workspace-page">
      <div className="workspace-header">
        <div className="workspace-title-group">
          <ScrollText size={18} />
          <h1>{t("nav.logs")}</h1>
          <span className="hosts-count">{logs.length}</span>
        </div>
        <div className="hosts-search workspace-search">
          <Search size={14} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("logs.searchPlaceholder")}
          />
        </div>
        <button
          type="button"
          className="hosts-btn-secondary"
          disabled={filtered.length === 0}
          onClick={handleExport}
        >
          <Download size={14} />
          <span>{t("logs.export")}</span>
        </button>
        <button
          type="button"
          className="hosts-btn-secondary"
          disabled={logs.length === 0}
          onClick={onClear}
        >
          <Trash2 size={14} />
          <span>{t("logs.clear")}</span>
        </button>
      </div>

      <div className="hosts-groups">
        {["all", "info", "error"].map((lv) => (
          <button
            key={lv}
            type="button"
            className={`hosts-group-chip${level === lv ? " active" : ""}`}
            onClick={() => setLevel(lv)}
          >
            {t(`logs.level_${lv}`)}
          </button>
        ))}
      </div>

      <div className="workspace-list">
        {filtered.length === 0 ? (
          <div className="workspace-empty">
            <ScrollText size={28} />
            <strong>{t("logs.emptyTitle")}</strong>
            <p>{t("logs.emptySubtitle")}</p>
          </div>
        ) : (
          filtered.map((entry) => (
            <div key={entry.id} className="workspace-row workspace-log-row">
              <div className="workspace-log-time">{entry.timestamp}</div>
              <span className={`workspace-status-pill${entry.level === "error" ? " is-error" : ""}`}>
                {entry.level}
              </span>
              <span className="workspace-log-source">{entry.source}</span>
              <div className="workspace-log-message">{entry.message}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
