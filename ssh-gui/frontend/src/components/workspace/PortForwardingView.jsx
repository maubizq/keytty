import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Events } from "@wailsio/runtime";
import {
  ArrowRight,
  GripVertical,
  Network,
  Pencil,
  Play,
  Plus,
  Search,
  Server,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  AddTunnel,
  DeleteTunnel,
  EditTunnel,
  GetTunnels,
  ToggleTunnel,
} from "../../../bindings/ssh-gui/app";
import { hasSSH } from "../connections/connectionForm";
import KeyttySelect from "../common/KeyttySelect";

const ORDER_KEY = "keytty-tunnel-order";

const SERVICE_PRESETS = [
  { label: "HTTP", localPort: "8080", remotePort: "80" },
  { label: "Postgres", localPort: "5432", remotePort: "5432" },
  { label: "MySQL", localPort: "3306", remotePort: "3306" },
  { label: "Redis", localPort: "6379", remotePort: "6379" },
];

function readOrder() {
  try {
    const raw = localStorage.getItem(ORDER_KEY);
    return Array.isArray(JSON.parse(raw)) ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function PortForwardingView({
  connections = [],
  tabs = [],
  onOpenConnection,
  onLog,
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [rules, setRules] = useState([]);
  const [order, setOrder] = useState(readOrder);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [dragRuleId, setDragRuleId] = useState("");
  const [overRuleId, setOverRuleId] = useState("");
  const [form, setForm] = useState({
    connectionId: "",
    localPort: "8080",
    remoteHost: "127.0.0.1",
    remotePort: "80",
  });

  const sshConnections = useMemo(
    () => connections.filter((c) => hasSSH(c)),
    [connections],
  );

  const loadRules = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const results = await Promise.all(
        sshConnections.map(async (conn) => {
          const list = (await GetTunnels(conn.id)) || [];
          return list.map((item) => ({ ...item, connection: conn }));
        }),
      );
      setRules(results.flat());
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to load tunnels");
    } finally {
      setLoading(false);
    }
  }, [sshConnections]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  useEffect(() => {
    const off = Events.On("tunnels-changed", () => {
      loadRules();
    });
    return () => {
      if (typeof off === "function") off();
    };
  }, [loadRules]);

  const orderedRules = useMemo(() => {
    const rank = new Map(order.map((id, idx) => [id, idx]));
    return [...rules].sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id) : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.id) ? rank.get(b.id) : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }, [rules, order]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orderedRules;
    return orderedRules.filter((r) =>
      [r.connection?.name, r.connection?.host, r.remoteHost, r.localPort, r.remotePort]
        .some((v) => String(v || "").toLowerCase().includes(q)),
    );
  }, [orderedRules, search]);

  const openCreate = (connectionId = sshConnections[0]?.id || "", preset = null) => {
    setEditing(null);
    setForm({
      connectionId: connectionId || sshConnections[0]?.id || "",
      localPort: preset?.localPort || "8080",
      remoteHost: "127.0.0.1",
      remotePort: preset?.remotePort || "80",
    });
    setFormOpen(true);
    setError("");
  };

  const openEdit = (rule) => {
    setEditing(rule);
    setForm({
      connectionId: rule.connectionId,
      localPort: String(rule.localPort),
      remoteHost: rule.remoteHost || "127.0.0.1",
      remotePort: String(rule.remotePort),
    });
    setFormOpen(true);
    setError("");
  };

  const handleHostDrop = (e) => {
    e.preventDefault();
    setDropActive(false);
    const hostId = e.dataTransfer.getData("application/x-keytty-host");
    if (hostId) {
      openCreate(hostId);
    }
  };

  const handleRuleDrop = (targetId) => {
    if (!dragRuleId || dragRuleId === targetId) {
      setDragRuleId("");
      setOverRuleId("");
      return;
    }
    const ids = orderedRules.map((r) => r.id);
    const fromIdx = ids.indexOf(dragRuleId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(toIdx, 0, ids.splice(fromIdx, 1)[0]);
    setOrder(ids);
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(ids));
    } catch {}
    setDragRuleId("");
    setOverRuleId("");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    const lp = Number(form.localPort);
    const rp = Number(form.remotePort);
    try {
      if (editing) {
        await EditTunnel(editing.id, lp, form.remoteHost, rp);
        onLog?.("info", "Port Forwarding", `Updated tunnel :${lp} -> ${form.remoteHost}:${rp}`);
      } else {
        await AddTunnel(form.connectionId, lp, form.remoteHost, rp);
        onLog?.("info", "Port Forwarding", `Created tunnel :${lp} -> ${form.remoteHost}:${rp}`);
      }
      setFormOpen(false);
      await loadRules();
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to save tunnel");
    }
  };

  const handleToggle = async (rule) => {
    const session = tabs.find(
      (tab) => tab.connectionId === rule.connectionId && tab.type === "ssh" && !tab.disconnected,
    );
    if (!session) return;
    setError("");
    try {
      await ToggleTunnel(
        session.id,
        rule.id,
        rule.localPort,
        rule.remoteHost,
        rule.remotePort,
        !rule.active,
      );
      onLog?.(
        "info",
        "Port Forwarding",
        `${!rule.active ? "Started" : "Stopped"} :${rule.localPort} -> ${rule.remoteHost}:${rule.remotePort}`,
      );
      await loadRules();
    } catch (err) {
      const msg = typeof err === "string" ? err : err?.message || "Failed to toggle tunnel";
      setError(msg);
      onLog?.("error", "Port Forwarding", msg);
    }
  };

  const handleDelete = async (rule) => {
    setError("");
    try {
      await DeleteTunnel(rule.id);
      onLog?.("info", "Port Forwarding", `Deleted tunnel :${rule.localPort}`);
      await loadRules();
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to delete tunnel");
    }
  };

  return (
    <div className="workspace-page">
      <div className="workspace-header">
        <div className="workspace-title-group">
          <Network size={18} />
          <h1>{t("nav.portForwarding")}</h1>
          <span className="hosts-count">{rules.length}</span>
        </div>
        <div className="hosts-search workspace-search">
          <Search size={14} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("portForwarding.searchPlaceholder")}
          />
        </div>
        <button
          type="button"
          className="hosts-btn-primary"
          disabled={sshConnections.length === 0}
          onClick={() => openCreate()}
        >
          <Plus size={14} />
          <span>{t("portForwarding.newRule")}</span>
        </button>
      </div>

      {sshConnections.length > 0 && (
        <div
          className={`workspace-dropzone${dropActive ? " is-over" : ""}`}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("application/x-keytty-host")) {
              e.preventDefault();
              setDropActive(true);
            }
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={handleHostDrop}
        >
          <div className="workspace-dropzone-head">
            <span className="workspace-dropzone-hint">{t("portForwarding.dragHostHint")}</span>
            <div className="workspace-preset-row">
              {SERVICE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="workspace-preset-chip"
                  onClick={() => openCreate(sshConnections[0]?.id, preset)}
                >
                  {preset.label} :{preset.remotePort}
                </button>
              ))}
            </div>
          </div>
          <div className="workspace-drag-chips">
            {sshConnections.slice(0, 8).map((conn) => (
              <div
                key={conn.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("application/x-keytty-host", conn.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => openCreate(conn.id)}
                className="workspace-drag-chip"
                title={conn.host}
              >
                <GripVertical size={12} />
                <Server size={12} />
                <span>{conn.name}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <div className="workspace-error">{error}</div>}

      {formOpen && (
        <form className="workspace-form-card" onSubmit={handleSave}>
          <div className="workspace-form-head">
            <strong>{editing ? t("portForwarding.editRule") : t("portForwarding.newRule")}</strong>
            <button type="button" className="host-icon-btn" onClick={() => setFormOpen(false)}>
              <X size={14} />
            </button>
          </div>
          <div className="workspace-form-grid">
            {!editing && (
              <label>
                <span>{t("portForwarding.host")}</span>
                <KeyttySelect
                  value={form.connectionId}
                  onChange={(val) => setForm((p) => ({ ...p, connectionId: val }))}
                >
                  {sshConnections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.host})
                    </option>
                  ))}
                </KeyttySelect>
              </label>
            )}
            <label>
              <span>{t("portForwarding.localPort")}</span>
              <input
                type="number"
                min={1}
                max={65535}
                value={form.localPort}
                onChange={(e) => setForm((p) => ({ ...p, localPort: e.target.value }))}
                required
              />
            </label>
            <label>
              <span>{t("portForwarding.remoteHost")}</span>
              <input
                type="text"
                value={form.remoteHost}
                onChange={(e) => setForm((p) => ({ ...p, remoteHost: e.target.value }))}
                required
              />
            </label>
            <label>
              <span>{t("portForwarding.remotePort")}</span>
              <input
                type="number"
                min={1}
                max={65535}
                value={form.remotePort}
                onChange={(e) => setForm((p) => ({ ...p, remotePort: e.target.value }))}
                required
              />
            </label>
          </div>
          <div className="workspace-form-actions">
            <button type="button" className="hosts-btn-secondary" onClick={() => setFormOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="hosts-btn-primary">
              {t("common.save")}
            </button>
          </div>
        </form>
      )}

      <div className="workspace-list">
        {!loading && filtered.length === 0 ? (
          <div className="workspace-empty-card">
            <div className="workspace-empty-badge">
              <Network size={24} />
            </div>
            <strong>{t("portForwarding.emptyTitle")}</strong>
            <p>{t("portForwarding.emptySubtitle")}</p>
            <button
              type="button"
              className="hosts-btn-primary"
              disabled={sshConnections.length === 0}
              onClick={() => openCreate()}
            >
              <Plus size={14} />
              <span>{t("portForwarding.newRule")}</span>
            </button>
          </div>
        ) : (
          filtered.map((rule) => {
            const activeSession = tabs.find(
              (tab) => tab.connectionId === rule.connectionId && tab.type === "ssh" && !tab.disconnected,
            );
            return (
              <div
                key={rule.id}
                draggable={!search.trim()}
                onDragStart={() => setDragRuleId(rule.id)}
                onDragEnd={() => {
                  setDragRuleId("");
                  setOverRuleId("");
                }}
                onDragOver={(e) => {
                  if (!dragRuleId) return;
                  e.preventDefault();
                  setOverRuleId(rule.id);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleRuleDrop(rule.id);
                }}
                className={`workspace-row${overRuleId === rule.id ? " is-drag-over" : ""}`}
              >
                {!search.trim() && (
                  <span className="workspace-drag-handle" aria-hidden="true">
                    <GripVertical size={14} />
                  </span>
                )}
                <div className="workspace-row-main">
                  <div className="workspace-row-title">
                    <strong>{rule.connection?.name || rule.connectionId}</strong>
                    <span className={`workspace-status-pill${rule.active ? " is-active" : ""}`}>
                      {rule.active ? t("portForwarding.active") : t("portForwarding.stopped")}
                    </span>
                  </div>
                  <div className="workspace-row-sub">
                    <code>127.0.0.1:{rule.localPort}</code>
                    <ArrowRight size={12} />
                    <code>
                      {rule.remoteHost}:{rule.remotePort}
                    </code>
                  </div>
                </div>
                <div className="workspace-row-actions">
                  {activeSession ? (
                    <button
                      type="button"
                      className={rule.active ? "hosts-btn-secondary" : "hosts-btn-primary"}
                      onClick={() => handleToggle(rule)}
                    >
                      {rule.active ? <Square size={12} /> : <Play size={12} />}
                      <span>{rule.active ? t("portForwarding.stop") : t("portForwarding.start")}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="hosts-btn-secondary"
                      onClick={() => rule.connection && onOpenConnection?.(rule.connection, "ssh")}
                      title={t("portForwarding.connectFirst")}
                    >
                      <Play size={12} />
                      <span>{t("hosts.connect")}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="host-icon-btn"
                    title={t("common.edit")}
                    onClick={() => openEdit(rule)}
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    className="host-icon-btn danger"
                    title={t("common.delete")}
                    onClick={() => handleDelete(rule)}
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
