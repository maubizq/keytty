import TransferList from "./TransferList";
import "./PanelList.css";
import { useState, useEffect, useMemo } from "react";
import { Events } from "@wailsio/runtime";
import {
  ToggleTunnel,
  AddTunnel,
  DeleteTunnel,
  EditTunnel,
  GetListeningPorts,
  GetSnippets,
  CreateSnippet,
  UpdateSnippet,
  DeleteSnippet,
  SendInput,
} from "../../bindings/ssh-gui/app";
import {
  ChevronDown,
  ChevronUp,
  Minimize2,
  Maximize2,
  ArrowDown,
  ArrowUp,
  Zap,
  Trash2,
  Pencil,
  ClipboardPaste,
  Play,
  Search,
  Plus,
  RotateCw,
  ArrowLeftRight,
  Cable,
  Network,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import ResponseMessage from "./common/ResponseMessage";
import { isPhone, useIsPhone } from "../platform";
import AlertModal from "./common/AlertModal";
import Modal from "./common/Modal";
import TunnelModal from "./TunnelModal";
import useTunnels from "../hooks/useTunnels";

const TABS = [
  { id: "transfers", labelKey: "panel.transfers", icon: <ArrowLeftRight size={13} /> },
  { id: "tunnels", labelKey: "panel.tunnels", icon: <Cable size={13} /> },
  { id: "ports", labelKey: "panel.ports", icon: <Network size={13} /> },
  { id: "snippets", labelKey: "panel.snippets", icon: <Zap size={13} /> },
];

export default function BottomPanel({ sessionId, connectionId, mobileTab }) {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState("transfers");
  // collapsed: only tab strip | docked: below terminal | fullscreen: covers terminal area.
  const [panelMode, setPanelMode] = useState("collapsed");
  const phone = useIsPhone();
  const phoneShowsPanel = phone && TABS.some((tb) => tb.id === mobileTab);
  const mode = phone ? (phoneShowsPanel ? "fullscreen" : "collapsed") : panelMode;
  const collapsed = mode === "collapsed";
  const fullscreen = mode === "fullscreen";

  useEffect(() => {
    if (phoneShowsPanel) setActiveTab(mobileTab);
  }, [phoneShowsPanel, mobileTab]);

  const [transfers, setTransfers] = useState({});
  const { tunnels, reload: fetchTunnels, error: tunnelLoadError } = useTunnels(connectionId);
  const [ports, setPorts] = useState([]);
  const [snippets, setSnippets] = useState([]);
  const [panelSearch, setPanelSearch] = useState("");
  const [portSort, setPortSort] = useState({ key: "port", direction: "asc" });
  const [alertModal, setAlertModal] = useState(null);
  const showAlert = (message, title = t("app.notice")) => setAlertModal({ title, message });
  const [deleteTunnelTarget, setDeleteTunnelTarget] = useState(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTunnelId, setEditingTunnelId] = useState(null);
  const [formLocalPort, setFormLocalPort] = useState("");
  const [formRemoteHost, setFormRemoteHost] = useState("127.0.0.1");
  const [formRemotePort, setFormRemotePort] = useState("");

  const [snippetModalOpen, setSnippetModalOpen] = useState(false);
  const [editingSnippetId, setEditingSnippetId] = useState(null);
  const [snippetName, setSnippetName] = useState("");
  const [snippetCategory, setSnippetCategory] = useState("");
  const [snippetCommand, setSnippetCommand] = useState("");
  const [deleteSnippetTarget, setDeleteSnippetTarget] = useState(null);

  useEffect(() => {
    const offTransfer = Events.On("transfer-status", (event) => {
      const data = event.data;
      setTransfers((prev) => ({
        ...prev,
        [data.id]: {
          ...data,
          startedAt: prev[data.id]?.startedAt ?? Date.now() - (data.elapsedSeconds || 0) * 1000,
        },
      }));
    });
    return () => {
      if (offTransfer) offTransfer();
    };
  }, []);

  useEffect(() => {
    if (!sessionId || collapsed) return;
    setPorts([]);

    if (activeTab === "tunnels") {
      fetchTunnels();
    }

    if (activeTab === "snippets") {
      fetchSnippets();
    }

    if (activeTab === "ports") {
      let active = true;
      let timer;
      let inFlight = false;

      const scheduleNext = () => {
        clearTimeout(timer);
        if (active && !document.hidden) {
          timer = setTimeout(pollPorts, 5000);
        }
      };

      const pollPorts = async () => {
        if (!active || document.hidden || inFlight) return;
        clearTimeout(timer);
        inFlight = true;
        try {
          await fetchPorts();
        } finally {
          inFlight = false;
          scheduleNext();
        }
      };

      const handleVisibility = () => {
        if (document.hidden) {
          clearTimeout(timer);
        } else {
          pollPorts();
        }
      };

      document.addEventListener("visibilitychange", handleVisibility);
      if (!document.hidden) {
        pollPorts();
      }

      return () => {
        active = false;
        clearTimeout(timer);
        document.removeEventListener("visibilitychange", handleVisibility);
      };
    }
  }, [activeTab, sessionId, connectionId, collapsed]);

  const openCreateModal = () => {
    setEditingTunnelId(null);
    setFormLocalPort("");
    setFormRemoteHost("127.0.0.1");
    setFormRemotePort("");
    setIsModalOpen(true);
  };

  const openEditModal = (tunnel) => {
    setEditingTunnelId(tunnel.id);
    setFormLocalPort(tunnel.localPort);
    setFormRemoteHost(tunnel.remoteHost);
    setFormRemotePort(tunnel.remotePort);
    setIsModalOpen(true);
  };

  const handleSaveTunnel = async (e) => {
    e.preventDefault();
    if (!connectionId || !formLocalPort || !formRemoteHost || !formRemotePort) return;

    try {
      if (editingTunnelId) {
        await EditTunnel(
          editingTunnelId,
          parseInt(formLocalPort, 10),
          formRemoteHost,
          parseInt(formRemotePort, 10),
        );
      } else {
        await AddTunnel(
          connectionId,
          parseInt(formLocalPort, 10),
          formRemoteHost,
          parseInt(formRemotePort, 10),
        );
      }
      setIsModalOpen(false);
      await fetchTunnels();
    } catch (err) {
      showAlert(t("panel.tunnelError", { error: err }));
    }
  };

  const handleToggleTunnel = async (tunnel) => {
    try {
      await ToggleTunnel(
        sessionId,
        tunnel.id,
        tunnel.localPort,
        tunnel.remoteHost,
        tunnel.remotePort,
        !tunnel.active,
      );
      await fetchTunnels();
    } catch (err) {
      console.error("Failed to toggle tunnel:", err);
    }
  };

  const handleDeleteTunnel = (tunnelId) => {
    setDeleteTunnelTarget(tunnelId);
  };

  const confirmDeleteTunnel = async () => {
    const tunnelId = deleteTunnelTarget;
    if (!tunnelId) return;
    setDeleteTunnelTarget(null);
    try {
      await DeleteTunnel(tunnelId);
      await fetchTunnels();
    } catch (err) {
      console.error("Failed to delete tunnel:", err);
    }
  };

  const fetchPorts = async () => {
    try {
      const res = await GetListeningPorts(sessionId);
      setPorts(res || []);
    } catch (err) {
      console.error("Failed to fetch ports:", err);
    }
  };

  const fetchSnippets = async () => {
    try {
      const res = await GetSnippets();
      setSnippets(res || []);
    } catch (err) {
      console.error("Failed to fetch snippets:", err);
    }
  };

  const openCreateSnippet = () => {
    setEditingSnippetId(null);
    setSnippetName("");
    setSnippetCategory("");
    setSnippetCommand("");
    setSnippetModalOpen(true);
  };

  const openEditSnippet = (s) => {
    setEditingSnippetId(s.id);
    setSnippetName(s.name || "");
    setSnippetCategory(s.category || "");
    setSnippetCommand(s.command || "");
    setSnippetModalOpen(true);
  };

  const handleSaveSnippet = async (e) => {
    e.preventDefault();
    try {
      if (editingSnippetId) {
        await UpdateSnippet(editingSnippetId, snippetName, snippetCommand, snippetCategory);
      } else {
        await CreateSnippet(snippetName, snippetCommand, snippetCategory);
      }
      setSnippetModalOpen(false);
      await fetchSnippets();
    } catch (err) {
      showAlert(t("panel.snippetError", { error: typeof err === "string" ? err : err?.message || err }));
    }
  };

  const confirmDeleteSnippet = async () => {
    const target = deleteSnippetTarget;
    if (!target) return;
    setDeleteSnippetTarget(null);
    try {
      await DeleteSnippet(target.id);
      await fetchSnippets();
    } catch (err) {
      showAlert(t("panel.snippetError", { error: typeof err === "string" ? err : err?.message || err }));
    }
  };

  const sendSnippet = async (command, execute) => {
    if (!sessionId || !command) return;
    try {
      await SendInput(sessionId, execute ? `${command}\n` : command);
    } catch (err) {
      console.error("Failed to send snippet:", err);
    }
  };

  const handlePortSort = (key) => {
    setPortSort((prev) => ({
      key,
      direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc",
    }));
  };

  const matchesSearch = (values) => {
    const query = panelSearch.trim().toLowerCase();
    if (!query) return true;
    return values.some((value) => String(value ?? "").toLowerCase().includes(query));
  };

  const visiblePorts = useMemo(() => {
    const filtered = ports.filter((p) =>
      matchesSearch([p.proto, p.port, p.address, p.process]),
    );

    return [...filtered].sort((a, b) => {
      const direction = portSort.direction === "asc" ? 1 : -1;
      if (portSort.key === "port") {
        return ((Number(a.port) || 0) - (Number(b.port) || 0)) * direction;
      }

      const left = String(a[portSort.key] ?? "").toLowerCase();
      const right = String(b[portSort.key] ?? "").toLowerCase();
      return left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }) * direction;
    });
  }, [ports, panelSearch, portSort]);

  const visibleSnippets = useMemo(
    () => snippets.filter((s) => matchesSearch([s.name, s.category, s.command])),
    [snippets, panelSearch],
  );

  const sortIcon = (sort, key) => {
    if (sort.key !== key) return null;
    return sort.direction === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />;
  };

  const activeTransferCount = Object.values(transfers).filter((item) => item.status === "active").length;

  return (
    <div
      className={`bottom-panel is-${mode}`}
      style={{
        background: "var(--bg-elevated)",
        borderTop: "1px solid var(--border)",
        display: "flex",
        flexDirection: "column",
        ...(phone && collapsed
          ? { display: "none" }
          : collapsed
          ? { flex: "0 0 auto", height: "auto", minHeight: 0 }
          : fullscreen
            ? { position: "absolute", inset: 0, zIndex: 30, flex: "1 1 auto", height: "auto", minHeight: 0 }
            : { flex: 0.3, minHeight: "270px" }),
      }}
    >
      <div
        className="bottom-tabs"
        style={{
          display: "flex",
          borderBottom: "1px solid var(--border)",
          background: "var(--bg-elevated)",
          flexShrink: 0,
        }}
      >
        <div className="bottom-tab-list">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <div
                key={tab.id}
                className={isActive ? "bottom-tab active" : "bottom-tab"}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (collapsed) setPanelMode(isPhone() ? "fullscreen" : "docked");
                }}
                style={{
                  padding: "10px 16px",
                  cursor: "pointer",
                  fontSize: "13px",
                  fontWeight: isActive ? "600" : "400",
                  color: isActive ? "var(--accent)" : "var(--text-secondary)",
                  borderBottom: isActive ? "2px solid var(--accent)" : "2px solid transparent",
                  display: "flex",
                  alignItems: "center",
                  gap: "5px",
                }}
              >
                {tab.icon}
                {t(tab.labelKey)}
                {tab.id === "transfers" && activeTransferCount > 0 && (
                  <span
                    className="badge-active-count"
                    style={{
                      marginLeft: "4px",
                      background: "var(--accent)",
                      color: "var(--accent-ink)",
                      borderRadius: "10px",
                      padding: "1px 6px",
                      fontSize: "10px",
                    }}
                  >
                    {activeTransferCount}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="bottom-tab-actions">
          {activeTab === "tunnels" && (
            <button
              className="bottom-action-btn"
              onClick={openCreateModal}
              style={{
                background: "var(--accent)",
                color: "var(--accent-ink)",
                border: "none",
                fontWeight: "600",
              }}
            >
              <Plus size={13} /> {t("panel.newTunnel")}
            </button>
          )}
          {activeTab === "snippets" && (
            <button
              className="bottom-action-btn"
              onClick={openCreateSnippet}
              style={{
                background: "var(--accent)",
                color: "var(--accent-ink)",
                border: "none",
                fontWeight: "600",
              }}
            >
              <Plus size={13} /> {t("panel.newSnippet")}
            </button>
          )}
          {(activeTab === "ports" || activeTab === "snippets") && (
            <div className="ports-search-wrap">
              <Search size={12} />
              <input
                className="ports-search-input"
                value={panelSearch}
                onChange={(e) => setPanelSearch(e.target.value)}
                placeholder={activeTab === "snippets" ? t("panel.searchSnippets") : t("panel.searchPorts")}
              />
            </div>
          )}
          {(activeTab === "tunnels" || activeTab === "ports" || activeTab === "snippets") && (
            <button
              aria-label={t("common.refresh")}
              title={t("common.refresh")}
              className="bottom-action-btn"
              onClick={activeTab === "tunnels" ? fetchTunnels : activeTab === "snippets" ? fetchSnippets : fetchPorts}
            >
              <RotateCw size={12} />
            </button>
          )}
          {!fullscreen && !isPhone() && collapsed && (
            <button className="bottom-action-btn panel-mode-btn" onClick={() => setPanelMode("docked")} title={t("panel.openDocked")}>
              <ChevronUp size={13} />
            </button>
          )}
          {!collapsed && (
            <button className="bottom-action-btn panel-mode-btn" onClick={() => setPanelMode("collapsed")} title={t("panel.collapse")}>
              <ChevronDown size={13} />
            </button>
          )}
          {!fullscreen && (
            <button
              className="bottom-action-btn panel-mode-btn"
              onClick={() => setPanelMode("fullscreen")}
              title={t("panel.openFullscreen")}
            >
              <Maximize2 size={12} />
            </button>
          )}
          {fullscreen && !isPhone() && (
            <button className="bottom-action-btn panel-mode-btn" onClick={() => setPanelMode("docked")} title={t("panel.exitFullscreen")}>
              <Minimize2 size={12} />
            </button>
          )}
        </div>
      </div>

      <div
        className="bottom-content"
        style={{
          ...(collapsed
            ? { display: "none" }
            : fullscreen
              ? { flex: 1, minHeight: 0 }
              : { height: "320px" }),
          overflowY: "auto",
          background: "var(--bg-white)",
          position: "relative",
        }}
      >
        {activeTab === "transfers" && <TransferList transfers={transfers} />}

        {activeTab === "tunnels" && (
          <div className="tunnels-tab-content" style={{ padding: "12px" }}>
            {tunnelLoadError && <ResponseMessage severity="error" message={t("panel.tunnelError", { error: String(tunnelLoadError) })} />}
            {tunnels.length === 0 ? (
              <div
                className="empty-state"
                style={{
                  color: "var(--text-muted)",
                  textAlign: "center",
                  padding: "40px",
                }}
              >
                {t("panel.noTunnels")}
              </div>
            ) : (
              <table className="panel-table panel-table-tunnels">
                <thead>
                  <tr>
                    <th>{t("panel.localPort")}</th>
                    <th>{t("panel.remoteDestination")}</th>
                    <th>{t("panel.status")}</th>
                    <th style={{ textAlign: "right", paddingRight: 0 }}>
                      {t("panel.actions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tunnels.map((tunnel) => (
                    <tr key={tunnel.id}>
                      <td style={{ fontWeight: "600", color: "var(--blue)" }}>
                        127.0.0.1:{tunnel.localPort}
                      </td>
                      <td style={{ color: "var(--text-primary)" }}>
                        {tunnel.remoteHost}:{tunnel.remotePort}
                      </td>
                      <td>
                        <span
                          style={{
                            padding: "3px 8px",
                            borderRadius: "12px",
                            fontSize: "11px",
                            fontWeight: "500",
                            backgroundColor: tunnel.active
                              ? "rgba(34,197,94,0.12)"
                              : "rgba(107,114,128,0.1)",
                            color: tunnel.active ? "var(--green)" : "var(--text-secondary)",
                          }}
                        >
                          {tunnel.active ? t("panel.listening") : t("panel.inactive")}
                        </span>
                      </td>
                      <td style={{ textAlign: "right", paddingRight: 0 }}>
                        <button
                          onClick={() => handleToggleTunnel(tunnel)}
                          style={{
                            padding: "3px 10px",
                            cursor: "pointer",
                            backgroundColor: tunnel.active ? "var(--red)" : "var(--green)",
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            fontSize: "11px",
                            fontWeight: "600",
                            marginRight: "6px",
                          }}
                        >
                          {tunnel.active ? t("panel.turnOff") : t("panel.turnOn")}
                        </button>
                        <button
                          onClick={() => openEditModal(tunnel)}
                          style={{
                            background: "none",
                            border: "1px solid var(--border)",
                            color: "var(--text-secondary)",
                            borderRadius: "4px",
                            padding: "2px 6px",
                            cursor: "pointer",
                            fontSize: "11px",
                            marginRight: "4px",
                          }}
                          title={t("common.edit")}
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          onClick={() => handleDeleteTunnel(tunnel.id)}
                          style={{
                            background: "none",
                            border: "1px solid var(--border)",
                            color: "var(--text-secondary)",
                            borderRadius: "4px",
                            padding: "2px 6px",
                            cursor: "pointer",
                            fontSize: "11px",
                          }}
                          title={t("common.delete")}
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === "ports" && (
          <div className="ports-tab-content" style={{ padding: "12px" }}>
            {ports.length === 0 ? (
              <div style={{ color: "var(--text-muted)", textAlign: "center", padding: "40px" }}>
                {t("panel.noPorts")}
              </div>
            ) : visiblePorts.length === 0 ? (
              <div style={{ color: "var(--text-muted)", textAlign: "center", padding: "40px" }}>
                {t("panel.noPortResults")}
              </div>
            ) : (
              <table className="panel-table panel-table-ports">
                <thead>
                  <tr>
                    <th style={{ textAlign: "left", width: "70px" }}>
                      <button className="panel-sort-btn" onClick={() => handlePortSort("proto")}>
                        {t("panel.protocol")}
                        <span className="panel-sort-icon">{sortIcon(portSort, "proto")}</span>
                      </button>
                    </th>
                    <th style={{ textAlign: "left", width: "80px" }}>
                      <button className="panel-sort-btn" onClick={() => handlePortSort("port")}>
                        {t("connection.port")}
                        <span className="panel-sort-icon">{sortIcon(portSort, "port")}</span>
                      </button>
                    </th>
                    <th style={{ textAlign: "left" }}>{t("panel.address")}</th>
                    <th style={{ textAlign: "left" }}>
                      <button className="panel-sort-btn" onClick={() => handlePortSort("process")}>
                        {t("panel.process")}
                        <span className="panel-sort-icon">{sortIcon(portSort, "process")}</span>
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visiblePorts.map((p, i) => (
                    <tr key={i}>
                      <td>
                        <span className={`port-proto-badge ${p.proto.toLowerCase()}`}>
                          {p.proto}
                        </span>
                      </td>
                      <td style={{ fontWeight: 700, color: "var(--accent)", fontFamily: "monospace" }}>
                        {p.port}
                      </td>
                      <td style={{ color: "var(--text-secondary)", fontFamily: "monospace", fontSize: "11px" }}>
                        {p.address}
                      </td>
                      <td style={{ color: p.process === "-" ? "var(--text-muted)" : "var(--text-primary)", fontWeight: p.process !== "-" ? 500 : 400 }}>
                        {p.process}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {activeTab === "snippets" && (
          <div className="snippets-tab-content" style={{ padding: "12px" }}>
            {snippets.length === 0 ? (
              <div style={{ color: "var(--text-muted)", textAlign: "center", padding: "40px" }}>
                {t("panel.noSnippets")}
              </div>
            ) : visibleSnippets.length === 0 ? (
              <div style={{ color: "var(--text-muted)", textAlign: "center", padding: "40px" }}>
                {t("panel.noSnippetResults")}
              </div>
            ) : (
              <div className="snippets-list">
                {visibleSnippets.map((s) => (
                  <div key={s.id} className="snippet-row">
                    <div className="snippet-main">
                      <div className="snippet-title">
                        <strong>{s.name}</strong>
                        {s.category && <span className="snippet-category">{s.category}</span>}
                      </div>
                      <code className="snippet-cmd">{s.command}</code>
                    </div>
                    <div className="snippet-actions">
                      <button
                        type="button"
                        className="btn-primary btn-sm security-icon-btn"
                        onClick={() => sendSnippet(s.command, true)}
                        title={t("panel.snippetRun")}
                      >
                        <Play size={12} />
                        <span>{t("panel.snippetRun")}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm security-icon-btn"
                        onClick={() => sendSnippet(s.command, false)}
                        title={t("panel.snippetPaste")}
                      >
                        <ClipboardPaste size={12} />
                        <span>{t("panel.snippetPaste")}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => openEditSnippet(s)}
                        title={t("common.edit")}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => setDeleteSnippetTarget(s)}
                        title={t("common.delete")}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <TunnelModal
        open={isModalOpen}
        editingTunnelId={editingTunnelId}
        formLocalPort={formLocalPort}
        setFormLocalPort={setFormLocalPort}
        formRemoteHost={formRemoteHost}
        setFormRemoteHost={setFormRemoteHost}
        formRemotePort={formRemotePort}
        setFormRemotePort={setFormRemotePort}
        onSubmit={handleSaveTunnel}
        onClose={() => setIsModalOpen(false)}
      />

      <Modal open={snippetModalOpen} onClose={() => setSnippetModalOpen(false)}>
        <form onSubmit={handleSaveSnippet}>
          <div className="modal-header">
            <h2>{editingSnippetId ? t("panel.editSnippet") : t("panel.newSnippet")}</h2>
          </div>
          <div className="modal-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="form-grid-2">
              <label className="keyvault-field">
                <span>{t("panel.snippetName")}</span>
                <input
                  className="modern-input"
                  value={snippetName}
                  onChange={(e) => setSnippetName(e.target.value)}
                  placeholder={t("panel.snippetNamePlaceholder")}
                  required
                  autoFocus
                />
              </label>
              <label className="keyvault-field">
                <span>{t("panel.snippetCategory")}</span>
                <input
                  className="modern-input"
                  value={snippetCategory}
                  onChange={(e) => setSnippetCategory(e.target.value)}
                  placeholder={t("panel.snippetCategoryPlaceholder")}
                />
              </label>
            </div>
            <label className="keyvault-field">
              <span>{t("panel.snippetCommand")}</span>
              <textarea
                className="modern-input keyvault-textarea"
                rows={3}
                value={snippetCommand}
                onChange={(e) => setSnippetCommand(e.target.value)}
                placeholder={t("panel.snippetCommandPlaceholder")}
                required
              />
            </label>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={() => setSnippetModalOpen(false)}>
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn-primary">
              {t("panel.saveChanges")}
            </button>
          </div>
        </form>
      </Modal>

      <AlertModal
        open={!!alertModal}
        title={alertModal?.title}
        message={alertModal?.message}
        onClose={() => setAlertModal(null)}
      />

      <Modal open={!!deleteTunnelTarget} onClose={() => setDeleteTunnelTarget(null)}>
        <div>
          <div className="modal-header">
            <h2>{t("panel.deleteTunnelConfirm")}</h2>
          </div>
          <div className="modal-footer">
            <button className="btn-secondary" onClick={() => setDeleteTunnelTarget(null)}>
              {t("common.cancel")}
            </button>
            <button className="btn-primary" onClick={confirmDeleteTunnel}>
              {t("common.confirm")}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!deleteSnippetTarget} onClose={() => setDeleteSnippetTarget(null)}>
        <div>
          <div className="modal-header">
            <h2>{t("panel.deleteSnippetConfirm", { name: deleteSnippetTarget?.name })}</h2>
          </div>
          <div className="modal-footer">
            <button className="btn-secondary" onClick={() => setDeleteSnippetTarget(null)}>
              {t("common.cancel")}
            </button>
            <button className="btn-primary" onClick={confirmDeleteSnippet}>
              {t("common.confirm")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
