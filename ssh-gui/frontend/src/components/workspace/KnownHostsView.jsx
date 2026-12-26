import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Copy, Search, ShieldCheck, Trash2 } from "lucide-react";
import { DeleteKnownHost, GetKnownHosts } from "../../../bindings/ssh-gui/app";

export default function KnownHostsView({ onLog }) {
  const { t } = useTranslation();
  const [hosts, setHosts] = useState([]);
  const [search, setSearch] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [error, setError] = useState("");

  const loadKnownHosts = useCallback(async () => {
    try {
      const list = (await GetKnownHosts()) || [];
      setHosts(list);
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to load known hosts");
    }
  }, []);

  useEffect(() => {
    loadKnownHosts();
  }, [loadKnownHosts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return hosts;
    return hosts.filter((h) =>
      [h.hostname, h.port, h.fingerprint].some((v) => String(v || "").toLowerCase().includes(q)),
    );
  }, [hosts, search]);

  const handleCopy = async (item) => {
    const key = `${item.hostname}:${item.port}`;
    try {
      await navigator.clipboard.writeText(item.fingerprint || "");
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((k) => (k === key ? "" : k)), 1500);
    } catch {}
  };

  const handleDelete = async (item) => {
    setError("");
    try {
      await DeleteKnownHost(item.hostname, item.port);
      onLog?.("info", "Known Hosts", `Removed host key for ${item.hostname}:${item.port}`);
      await loadKnownHosts();
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to remove known host");
    }
  };

  return (
    <div className="workspace-page">
      <div className="workspace-header">
        <div className="workspace-title-group">
          <ShieldCheck size={18} />
          <h1>{t("nav.knownHosts")}</h1>
          <span className="hosts-count">{hosts.length}</span>
        </div>
        <div className="hosts-search workspace-search">
          <Search size={14} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("knownHosts.searchPlaceholder")}
          />
        </div>
      </div>

      {error && <div className="workspace-error">{error}</div>}

      <div className="workspace-list">
        {filtered.length === 0 ? (
          <div className="workspace-empty">
            <ShieldCheck size={28} />
            <strong>{t("knownHosts.emptyTitle")}</strong>
            <p>{t("knownHosts.emptySubtitle")}</p>
          </div>
        ) : (
          filtered.map((item) => {
            const key = `${item.hostname}:${item.port}`;
            return (
              <div key={key} className="workspace-row">
                <div className="workspace-row-main">
                  <div className="workspace-row-title">
                    <strong>{key}</strong>
                  </div>
                  <div className="workspace-row-sub">
                    <code>{item.fingerprint}</code>
                  </div>
                </div>
                <div className="workspace-row-actions">
                  <button
                    type="button"
                    className="host-icon-btn"
                    title={t("app.copy")}
                    onClick={() => handleCopy(item)}
                  >
                    {copiedKey === key ? <Check size={13} /> : <Copy size={13} />}
                  </button>
                  <button
                    type="button"
                    className="host-icon-btn danger"
                    title={t("common.delete")}
                    onClick={() => handleDelete(item)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
