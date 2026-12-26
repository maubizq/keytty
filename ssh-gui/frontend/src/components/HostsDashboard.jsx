import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ArrowLeftRight,
  Check,
  Copy,
  Folder,
  FolderPlus,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import OSLogo, { getOSMeta } from "./connections/OSLogo";
import ContextMenu from "./connections/ContextMenu";
import {
  connectionKey,
  defaultProtocol,
  hasAccess,
  hasSSH,
  protocols as accessProtocols,
} from "./connections/connectionForm";
import keyttyIcon from "../assets/images/keytty-icon.png";

const VIEW_KEY = "keytty-hosts-view";

function hostAddressLabel(connection, primaryProto) {
  if (hasSSH(connection)) {
    const userPrefix = connection.username ? `${connection.username}@` : "";
    const portSuffix = connection.port && connection.port !== 22 ? `:${connection.port}` : "";
    return `${userPrefix}${connection.host}${portSuffix}`;
  }
  if (primaryProto === "novnc") {
    return connection.vnc?.websocket?.url || connection.host || "";
  }
  const desktopPort = connection[primaryProto]?.port;
  return desktopPort ? `${connection.host}:${desktopPort}` : connection.host || "";
}

function authLabel(connection) {
  if (!hasSSH(connection)) return defaultProtocol(connection).toUpperCase();
  if (connection.keyId) return "Keychain";
  if (connection.authType === "private_key") return "Private Key";
  return "Password";
}

function sshCommandSnippet(connection) {
  if (!connection || !hasSSH(connection)) return "";
  const userPart = connection.username ? `${connection.username}@` : "";
  const portFlag = connection.port && Number(connection.port) !== 22 ? ` -p ${connection.port}` : "";
  return `ssh ${userPart}${connection.host}${portFlag}`;
}

function osIconProps(connection) {
  const osMeta = getOSMeta(connection?.detectedOs);
  if (osMeta) {
    return {
      osMeta,
      style: {
        background: osMeta.bg,
        color: osMeta.color,
        borderColor: osMeta.border,
      },
    };
  }
  return {
    osMeta: null,
    style: connection?.color ? { "--host-accent": connection.color } : undefined,
  };
}

function parseQuickTarget(raw) {
  let s = String(raw || "").trim();
  if (!s) return null;
  s = s.replace(/^ssh\s+/i, "").trim();
  let port = 22;
  const pFlagMatch = s.match(/\s+-p\s+(\d{1,5})\b/i);
  if (pFlagMatch) {
    port = Number(pFlagMatch[1]) || 22;
    s = s.replace(pFlagMatch[0], "").trim();
  }
  s = s.split(/\s+/)[0] || "";
  if (!s) return null;
  let username = "root";
  let hostPart = s;
  if (s.includes("@")) {
    const idx = s.indexOf("@");
    username = s.slice(0, idx).trim() || "root";
    hostPart = s.slice(idx + 1).trim();
  }
  const colonIdx = hostPart.lastIndexOf(":");
  if (colonIdx > 0 && /^\d{1,5}$/.test(hostPart.slice(colonIdx + 1))) {
    port = Number(hostPart.slice(colonIdx + 1)) || 22;
    hostPart = hostPart.slice(0, colonIdx);
  }
  if (!hostPart) return null;
  return { host: hostPart, port, username };
}

export default function HostsDashboard({
  connections = [],
  folders = [],
  selectedFolderId = "all",
  onSelectFolder,
  recentHostIds = [],
  tabs = [],
  connectingIds = {},
  onOpenConnection,
  onQuickConnect,
  onMoveHostToGroup,
  onCancelConnect,
  onNewConnection,
  onNewFolder,
  onEditConnection,
  onDeleteConnection,
  onOpenLocalTerminal,
  onOpenSFTP,
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState(selectedFolderId || "all");
  const [selectedId, setSelectedId] = useState("");
  const [inspectorDismissed, setInspectorDismissed] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [hostMenu, setHostMenu] = useState(null);
  const [dragHostId, setDragHostId] = useState("");
  const [overGroupId, setOverGroupId] = useState("");
  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "list";
    } catch (_) {
      return "list";
    }
  });

  useEffect(() => {
    setSelectedGroup(selectedFolderId || "all");
  }, [selectedFolderId]);

  const changeGroup = (next) => {
    setSelectedGroup(next);
    onSelectFolder?.(next);
  };

  const handleViewChange = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(VIEW_KEY, mode);
    } catch (_) {}
  };

  const folderMap = useMemo(
    () => Object.fromEntries(folders.map((f) => [f.id, f.name])),
    [folders],
  );

  const connectionMap = useMemo(
    () => Object.fromEntries(connections.map((c) => [c.id, c])),
    [connections],
  );

  const ungroupedCount = useMemo(
    () => connections.filter((c) => !c.folderId).length,
    [connections],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return connections.filter((c) => {
      if (selectedGroup === "ungrouped" && c.folderId) return false;
      if (selectedGroup !== "all" && selectedGroup !== "ungrouped" && c.folderId !== selectedGroup) {
        return false;
      }
      if (!query) return true;
      const folderName = folderMap[c.folderId] || "";
      return [c.name, c.host, c.username, folderName].some((val) =>
        String(val || "").toLowerCase().includes(query),
      );
    });
  }, [connections, folderMap, search, selectedGroup]);

  const recentHosts = useMemo(() => {
    if (search.trim() || selectedGroup !== "all" || connections.length === 0) return [];
    const recentRank = new Map(recentHostIds.map((id, idx) => [id, idx]));
    const activeIds = new Set(tabs.map((tab) => tab.connectionId).filter(Boolean));
    const sorted = [...connections].sort((a, b) => {
      const aRank = recentRank.get(a.id);
      const bRank = recentRank.get(b.id);
      if (aRank !== undefined && bRank !== undefined) return aRank - bRank;
      if (aRank !== undefined) return -1;
      if (bRank !== undefined) return 1;
      const aActive = activeIds.has(a.id) ? 1 : 0;
      const bActive = activeIds.has(b.id) ? 1 : 0;
      return bActive - aActive;
    });
    return sorted.slice(0, 3);
  }, [connections, recentHostIds, tabs, search, selectedGroup]);

  const selectedHost = useMemo(() => {
    if (inspectorDismissed) return null;
    if (selectedId) {
      const found = connections.find((c) => c.id === selectedId);
      if (found) return found;
    }
    return recentHosts[0] || filtered[0] || null;
  }, [connections, filtered, inspectorDismissed, recentHosts, selectedId]);

  const renderHostState = (connection) => {
    const activeCount = tabs.filter((tab) => tab.connectionId === connection.id).length;
    const connectingProtocol = accessProtocols.find(
      (p) => !!connectingIds[connectionKey(connection.id, p)],
    );
    const isConnecting = !!connectingProtocol;
    const enabledProtocols = accessProtocols.filter((p) => hasAccess(connection, p));
    const primaryProto = defaultProtocol(connection);
    const address = hostAddressLabel(connection, primaryProto);
    return { activeCount, connectingProtocol, isConnecting, enabledProtocols, primaryProto, address };
  };

  const quickParsed = useMemo(() => parseQuickTarget(search), [search]);

  const handleCommandConnect = () => {
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exactMatch = connections.find(
      (c) => c.name?.toLowerCase() === q || c.host?.toLowerCase() === q,
    );
    if (exactMatch) {
      onOpenConnection(exactMatch);
      return;
    }
    if (filtered.length === 1 && !search.includes("@") && !search.includes(" ") && !search.includes(":")) {
      onOpenConnection(filtered[0]);
      return;
    }
    if (quickParsed && onQuickConnect) {
      onQuickConnect(quickParsed);
    }
  };

  const selectHost = (id) => {
    setInspectorDismissed(false);
    setSelectedId(id);
  };

  const copyCommand = async (cmd) => {
    if (!cmd) return;
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1500);
    } catch (_) {}
  };

  return (
    <div className="hosts-shell">
      <div className="hosts-dashboard-col">
        {/* Top Action Toolbar matching keytty_hosts_quick_connect */}
        <div className="hosts-top-toolbar">
          <form
            className="hosts-quick-form"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              handleCommandConnect();
            }}
          >
            <Terminal size={15} className="hosts-quick-icon" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={t("hosts.commandPlaceholder")}
              placeholder={t("hosts.commandPlaceholder")}
            />
            {search && (
              <button
                type="button"
                className="hosts-command-clear"
                onClick={() => setSearch("")}
                aria-label={t("common.clear", "Clear")}
              >
                <X size={13} />
              </button>
            )}
            <button
              type="submit"
              className="hosts-quick-go"
              disabled={!quickParsed && filtered.length !== 1}
            >
              {t("hosts.connect")}
            </button>
          </form>

          <div className="hosts-top-actions">
            <button
              type="button"
              className="btn-secondary hosts-action-btn"
              onClick={onOpenLocalTerminal}
              disabled={!!connectingIds["__local"]}
            >
              <Terminal size={14} />
              <span>{t("hosts.localTerminal")}</span>
            </button>
            <button
              type="button"
              className="btn-secondary hosts-action-btn"
              onClick={onNewFolder}
            >
              <FolderPlus size={14} />
              <span>{t("hosts.newGroup")}</span>
            </button>
            <button
              type="button"
              className="btn-primary hosts-action-btn"
              onClick={onNewConnection}
            >
              <Plus size={14} />
              <span>{t("hosts.newHost")}</span>
            </button>
          </div>
        </div>

        {connections.length === 0 ? (
          <div className="hosts-empty">
            <img
              src={keyttyIcon}
              alt="keytty"
              className="hosts-empty-icon"
              draggable={false}
            />
            <h2>{t("hosts.emptyTitle")}</h2>
            <p>{t("hosts.emptySubtitle")}</p>
            <div className="workspace-empty-actions">
              <button
                type="button"
                className="btn-primary hosts-action-btn"
                onClick={onNewConnection}
              >
                <Plus size={14} />
                <span>{t("hosts.newHost")}</span>
              </button>
              <button
                type="button"
                className="btn-secondary hosts-action-btn"
                onClick={onOpenLocalTerminal}
                disabled={!!connectingIds["__local"]}
              >
                <Terminal size={14} />
                <span>{t("hosts.localTerminal")}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="hosts-scroll-area">
            {recentHosts.length > 0 && (
              <section className="hosts-section" aria-labelledby="recent-heading">
                <div className="hosts-section-header-row">
                  <div>
                    <h1 id="recent-heading" className="hosts-heading-md">
                      {t("hosts.recent", "Recent")}
                    </h1>
                  </div>
                  <span className="hosts-hint-text">Double-click any host to launch</span>
                </div>

                <div className="hosts-featured-grid">
                  {recentHosts.map((connection) => {
                    const { activeCount, isConnecting, primaryProto, address } =
                      renderHostState(connection);
                    const isSelected = selectedHost?.id === connection.id;
                    return (
                      <article
                        key={connection.id}
                        className={`host-featured-card${isSelected ? " is-selected" : ""}`}
                        onClick={() => selectHost(connection.id)}
                        onDoubleClick={() => {
                          if (!isConnecting && !connection.shareRevoked) {
                            onOpenConnection(connection);
                          }
                        }}
                      >
                        <div className="host-featured-top">
                          <div className="host-featured-badges">
                            <div
                              className="host-card-icon"
                              style={osIconProps(connection).style}
                            >
                              <OSLogo os={connection.detectedOs} protocol={primaryProto} size={17} />
                            </div>
                            <span
                              className={`host-pill-status${activeCount > 0 ? " online" : ""}`}
                            >
                              <span className="host-pill-dot" />
                              <span>
                                {activeCount > 0
                                  ? t("hosts.online", { count: activeCount })
                                  : primaryProto.toUpperCase()}
                              </span>
                            </span>
                          </div>
                          <div>
                            <h2 className="host-featured-title">{connection.name}</h2>
                            <p className="host-featured-addr" title={address}>{address}</p>
                          </div>
                          <p className="host-featured-meta">
                            {(connection.folderId && folderMap[connection.folderId]) ||
                              t("app.ungrouped")}{" "}
                            · {authLabel(connection)}
                          </p>
                        </div>

                        <footer className="host-featured-footer">
                          <button
                            type="button"
                            className="btn-primary host-featured-connect"
                            disabled={isConnecting || !!connection.shareRevoked}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenConnection(connection);
                            }}
                          >
                            {isConnecting ? t("app.connecting") : t("hosts.connect")}
                          </button>
                          {hasSSH(connection) && onOpenSFTP && (
                            <button
                              type="button"
                              className="btn-secondary host-featured-sftp"
                              disabled={isConnecting || !!connection.shareRevoked}
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenSFTP(connection);
                              }}
                            >
                              {t("sftp.tab")}
                            </button>
                          )}
                        </footer>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {folders.length > 0 && (
              <section className="hosts-group-pills" aria-label={t("hosts.groups")}>
                <button
                  type="button"
                  className={`hosts-filter-pill${selectedGroup === "all" ? " active" : ""}`}
                  onClick={() => changeGroup("all")}
                >
                  <span>{t("hosts.allGroups")}</span>
                  <span className="hosts-filter-count">{connections.length}</span>
                </button>
                {folders.map((folder) => {
                  const count = connections.filter((c) => c.folderId === folder.id).length;
                  const active = selectedGroup === folder.id;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      className={`hosts-filter-pill${active ? " active" : ""}${overGroupId === folder.id ? " is-drop-target" : ""}`}
                      onClick={() => changeGroup(active ? "all" : folder.id)}
                      onDragOver={(e) => {
                        if (!dragHostId) return;
                        e.preventDefault();
                        setOverGroupId(folder.id);
                      }}
                      onDragLeave={() => setOverGroupId("")}
                      onDrop={(e) => {
                        e.preventDefault();
                        setOverGroupId("");
                        const hostId = e.dataTransfer.getData("application/x-keytty-host") || dragHostId;
                        const targetConn = connections.find((c) => c.id === hostId);
                        if (targetConn && targetConn.folderId !== folder.id) {
                          onMoveHostToGroup?.(targetConn, folder.id);
                        }
                        setDragHostId("");
                      }}
                    >
                      <Folder size={12} />
                      <span>{folder.name}</span>
                      <span className="hosts-filter-count">{count}</span>
                    </button>
                  );
                })}
                {ungroupedCount > 0 && (
                  <button
                    type="button"
                    className={`hosts-filter-pill${selectedGroup === "ungrouped" ? " active" : ""}${overGroupId === "ungrouped" ? " is-drop-target" : ""}`}
                    onClick={() => changeGroup(selectedGroup === "ungrouped" ? "all" : "ungrouped")}
                    onDragOver={(e) => {
                      if (!dragHostId) return;
                      e.preventDefault();
                      setOverGroupId("ungrouped");
                    }}
                    onDragLeave={() => setOverGroupId("")}
                    onDrop={(e) => {
                      e.preventDefault();
                      setOverGroupId("");
                      const hostId = e.dataTransfer.getData("application/x-keytty-host") || dragHostId;
                      const targetConn = connections.find((c) => c.id === hostId);
                      if (targetConn && targetConn.folderId) {
                        onMoveHostToGroup?.(targetConn, "");
                      }
                      setDragHostId("");
                    }}
                  >
                    <span>{t("app.ungrouped")}</span>
                    <span className="hosts-filter-count">{ungroupedCount}</span>
                  </button>
                )}
              </section>
            )}

            <section className="hosts-section" aria-labelledby="inventory-heading">
              <div className="hosts-section-header-row">
                <div className="hosts-section-title-group">
                  <h2 id="inventory-heading" className="hosts-heading-md">
                    {t("hosts.title")}
                  </h2>
                  <span className="hosts-showing-label">
                    Showing {filtered.length} of {connections.length}
                  </span>
                </div>

                <div className="hosts-view-toggle" role="group">
                  <button
                    type="button"
                    className={`hosts-view-btn${viewMode === "list" ? " active" : ""}`}
                    title={t("hosts.listView")}
                    aria-label={t("hosts.listView")}
                    onClick={() => handleViewChange("list")}
                  >
                    <List size={14} />
                  </button>
                  <button
                    type="button"
                    className={`hosts-view-btn${viewMode === "grid" ? " active" : ""}`}
                    title={t("hosts.gridView")}
                    aria-label={t("hosts.gridView")}
                    onClick={() => handleViewChange("grid")}
                  >
                    <LayoutGrid size={14} />
                  </button>
                </div>
              </div>

              {filtered.length === 0 ? (
                <div className="hosts-empty-filtered">{t("hosts.noSearchResults")}</div>
              ) : viewMode === "list" ? (
                <div className="hosts-table-card">
                  <table className="hosts-table">
                    <thead>
                      <tr>
                        <th scope="col">Host</th>
                        <th scope="col">Address &amp; Auth</th>
                        <th scope="col">Status</th>
                        <th scope="col" className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((connection) => {
                        const {
                          activeCount,
                          connectingProtocol,
                          isConnecting,
                          enabledProtocols,
                          primaryProto,
                          address,
                        } = renderHostState(connection);
                        return (
                          <tr
                            key={connection.id}
                            draggable={!connection.shareRevoked}
                            onDragStart={(e) => {
                              setDragHostId(connection.id);
                              e.dataTransfer.setData("application/x-keytty-host", connection.id);
                              e.dataTransfer.effectAllowed = "move";
                            }}
                            onDragEnd={() => {
                              setDragHostId("");
                              setOverGroupId("");
                            }}
                            className={`hosts-table-row${connection.shareRevoked ? " is-disabled" : ""}`}
                            onClick={() => selectHost(connection.id)}
                            onDoubleClick={() => {
                              if (!isConnecting && !connection.shareRevoked) {
                                onOpenConnection(connection);
                              }
                            }}
                          >
                            <td>
                              <div className="hosts-cell-host">
                                <div
                                  className="host-card-icon"
                                  style={osIconProps(connection).style}
                                >
                                  <OSLogo os={connection.detectedOs} protocol={primaryProto} size={16} />
                                </div>
                                <div className="hosts-cell-stack">
                                  <span className="hosts-cell-name">{connection.name}</span>
                                  <span className="hosts-cell-sub">
                                    {(connection.folderId && folderMap[connection.folderId]) || t("app.ungrouped")}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div className="hosts-cell-stack">
                                <span className="hosts-cell-mono">{address}</span>
                                <span className="hosts-cell-sub-mono">
                                  {authLabel(connection)} · {enabledProtocols.map((p) => p.toUpperCase()).join(", ")}
                                </span>
                              </div>
                            </td>
                            <td>
                              {isConnecting ? (
                                <span className="hosts-status-text">{t("app.connecting")}</span>
                              ) : activeCount > 0 ? (
                                <span className="host-pill-status online">
                                  <span className="host-pill-dot" />
                                  <span>{t("hosts.online", { count: activeCount })}</span>
                                </span>
                              ) : (
                                <span className="hosts-status-idle">Ready</span>
                              )}
                            </td>
                            <td className="text-right">
                              <div className="hosts-row-actions">
                                {isConnecting ? (
                                  <button
                                    type="button"
                                    className="btn-secondary btn-sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onCancelConnect?.(connection, connectingProtocol);
                                    }}
                                  >
                                    {t("common.cancel")}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn-secondary btn-sm hosts-row-connect"
                                    disabled={!!connection.shareRevoked}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenConnection(connection);
                                    }}
                                  >
                                    {t("hosts.connect")}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="host-icon-btn"
                                  aria-label="Host options"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setHostMenu({
                                      x: e.clientX,
                                      y: e.clientY,
                                      connection,
                                    });
                                  }}
                                >
                                  <MoreHorizontal size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="hosts-grid hosts-grid-compact">
                  {filtered.map((connection) => {
                    const { activeCount, isConnecting, enabledProtocols, primaryProto, address } =
                      renderHostState(connection);
                    return (
                      <div
                        key={connection.id}
                        draggable={!connection.shareRevoked}
                        onDragStart={(e) => {
                          setDragHostId(connection.id);
                          e.dataTransfer.setData("application/x-keytty-host", connection.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onDragEnd={() => {
                          setDragHostId("");
                          setOverGroupId("");
                        }}
                        className={`host-card host-card-compact${activeCount > 0 ? " is-online" : ""}${connection.shareRevoked ? " is-disabled" : ""}`}
                        onClick={() => selectHost(connection.id)}
                        onDoubleClick={() => {
                          if (!isConnecting && !connection.shareRevoked) {
                            onOpenConnection(connection);
                          }
                        }}
                      >
                        <div className="host-card-icon" style={osIconProps(connection).style}>
                          <OSLogo os={connection.detectedOs} protocol={primaryProto} size={16} />
                        </div>
                        <div className="host-card-info">
                          <div className="host-card-title">{connection.name}</div>
                          <div className="host-card-sub" title={address}>
                            {enabledProtocols.join(", ").toUpperCase()} · {address}
                          </div>
                        </div>
                        <div className="host-card-trailing">
                          {activeCount > 0 && <span className="host-status-dot online" />}
                          <div className="host-compact-actions">
                            {hasSSH(connection) && onOpenSFTP && (
                              <button
                                type="button"
                                className="host-icon-btn"
                                title={t("sftp.tab")}
                                disabled={isConnecting || !!connection.shareRevoked}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenSFTP(connection);
                                }}
                              >
                                <ArrowLeftRight size={12} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="host-icon-btn"
                              title={t("common.edit")}
                              disabled={isConnecting}
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditConnection(connection);
                              }}
                            >
                              <Pencil size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Right Host Inspector (288px) */}
      {selectedHost && (() => {
        const {
          activeCount,
          connectingProtocol,
          isConnecting,
          enabledProtocols,
          primaryProto,
          address,
        } = renderHostState(selectedHost);
        const { osMeta, style: inspectorIconStyle } = osIconProps(selectedHost);
        const jumpHostName = selectedHost.jumpHostId
          ? connectionMap[selectedHost.jumpHostId]?.name || selectedHost.jumpHostId
          : "Direct";
        const cliCmd = sshCommandSnippet(selectedHost);

        return (
          <aside className="host-inspector" aria-label={t("hosts.details")}>
            <div className="host-inspector-top">
              <div className="host-inspector-header">
                <div className="host-card-icon" style={inspectorIconStyle}>
                  <OSLogo os={selectedHost.detectedOs} protocol={primaryProto} size={18} />
                </div>
                <div className="host-card-info">
                  <div className="host-inspector-name">{selectedHost.name}</div>
                  <div className="host-inspector-sub">
                    {osMeta ? osMeta.label : primaryProto.toUpperCase()}
                  </div>
                </div>
                <span className={`host-pill-status${activeCount > 0 ? " online" : ""}`}>
                  <span className="host-pill-dot" />
                  <span>{activeCount > 0 ? "Online" : "Ready"}</span>
                </span>
                <button
                  type="button"
                  className="host-icon-btn"
                  title={t("common.close")}
                  aria-label={t("common.close")}
                  onClick={() => setInspectorDismissed(true)}
                >
                  <X size={14} />
                </button>
              </div>

              <div className="host-inspector-cta-grid">
                {isConnecting ? (
                  <button
                    type="button"
                    className="btn-secondary host-inspector-btn"
                    onClick={() => onCancelConnect?.(selectedHost, connectingProtocol)}
                  >
                    <X size={14} />
                    <span>{t("common.cancel")}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-primary host-inspector-btn"
                    disabled={!!selectedHost.shareRevoked}
                    onClick={() => onOpenConnection(selectedHost)}
                  >
                    <Terminal size={14} />
                    <span>{t("hosts.connect")}</span>
                  </button>
                )}
                {hasSSH(selectedHost) && onOpenSFTP && (
                  <button
                    type="button"
                    className="btn-secondary host-inspector-btn"
                    disabled={isConnecting || !!selectedHost.shareRevoked}
                    onClick={() => onOpenSFTP(selectedHost)}
                  >
                    <ArrowLeftRight size={14} />
                    <span>{t("sftp.tab")}</span>
                  </button>
                )}
              </div>

              <div className="host-inspector-section">
                <h3 className="host-inspector-section-title">Connection</h3>
                <dl className="host-inspector-dl">
                  <div>
                    <dt>{t("hosts.hostAddress")}</dt>
                    <dd><code>{address || selectedHost.host || "-"}</code></dd>
                  </div>
                  <div>
                    <dt>{t("hosts.port")}</dt>
                    <dd>
                      <code>
                        {hasSSH(selectedHost)
                          ? selectedHost.port || 22
                          : selectedHost[primaryProto]?.port || "-"}
                      </code>
                    </dd>
                  </div>
                  <div>
                    <dt>{t("hosts.username")}</dt>
                    <dd><code>{selectedHost.username || "-"}</code></dd>
                  </div>
                  <div>
                    <dt>Jump Host</dt>
                    <dd><code>{jumpHostName}</code></dd>
                  </div>
                  <div>
                    <dt>{t("hosts.authType")}</dt>
                    <dd>{authLabel(selectedHost)}</dd>
                  </div>
                  <div>
                    <dt>{t("hosts.group")}</dt>
                    <dd>{(selectedHost.folderId && folderMap[selectedHost.folderId]) || t("app.ungrouped")}</dd>
                  </div>
                  <div>
                    <dt>{t("hosts.protocols")}</dt>
                    <dd className="host-inspector-chips">
                      {enabledProtocols.map((p) => (
                        <span key={p} className="host-chip">{p.toUpperCase()}</span>
                      ))}
                    </dd>
                  </div>
                </dl>
              </div>

              {cliCmd && (
                <div className="host-inspector-section">
                  <div className="host-inspector-cmd-head">
                    <h3 className="host-inspector-section-title">Quick SSH Command</h3>
                    <button
                      type="button"
                      className="host-copy-btn"
                      onClick={() => copyCommand(cliCmd)}
                    >
                      {copiedCmd ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedCmd ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="host-inspector-cmd"><code>{cliCmd}</code></pre>
                </div>
              )}
            </div>

            <div className="host-inspector-bottom">
              <button
                type="button"
                className="btn-secondary host-inspector-btn"
                disabled={isConnecting}
                onClick={() => onEditConnection(selectedHost)}
              >
                <Pencil size={13} />
                <span>{t("common.edit")}</span>
              </button>
              <button
                type="button"
                className="btn-secondary host-inspector-btn danger"
                disabled={isConnecting}
                onClick={() => onDeleteConnection(selectedHost)}
              >
                <Trash2 size={13} />
                <span>{t("common.delete")}</span>
              </button>
            </div>
          </aside>
        );
      })()}

      {hostMenu && (
        <ContextMenu
          x={hostMenu.x}
          y={hostMenu.y}
          items={[
            {
              icon: <Terminal size={13} />,
              label: t("hosts.connect"),
              onClick: () => onOpenConnection(hostMenu.connection),
            },
            hasSSH(hostMenu.connection) &&
              onOpenSFTP && {
                icon: <ArrowLeftRight size={13} />,
                label: t("sftp.tab"),
                onClick: () => onOpenSFTP(hostMenu.connection),
              },
            {
              icon: <Pencil size={13} />,
              label: t("common.edit"),
              onClick: () => onEditConnection(hostMenu.connection),
            },
            { divider: true },
            {
              icon: <Trash2 size={13} />,
              label: t("common.delete"),
              danger: true,
              onClick: () => onDeleteConnection(hostMenu.connection),
            },
          ].filter(Boolean)}
          onClose={() => setHostMenu(null)}
        />
      )}
    </div>
  );
}
