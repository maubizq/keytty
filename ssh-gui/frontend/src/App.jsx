import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { Unicode11Addon } from "@xterm/addon-unicode11";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import keyttyIcon from "./assets/images/keytty-icon.png";
import HostsDashboard from "./components/HostsDashboard";
import CommandPalette from "./components/CommandPalette";
import { getResolvedTheme, getTerminalTheme, toggleLightDark } from "./services/theme";
import {
  ArrowLeftRight,
  ChevronLeft,
  Code2,
  Settings,
  Copy,
  Eraser,
  AlertTriangle,
  Folder,
  KeyRound,
  Layers,
  Lock,
  Minus,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  ClipboardPaste,
  Play,
  ScrollText,
  Search,
  Server,
  ShieldCheck,
  Square,
  Sun,
  X,
  Plus,
  RotateCw,
  Pencil,
  Trash2,
} from "lucide-react";

import { Events, Window } from "@wailsio/runtime";
import SFTPWorkspace from "./components/files/SFTPWorkspace";
import {
  CancelConnect,
  CloseSession,
  ConnectSSH,
  ConnectSSHVia,
  QuickConnectSSH,
  StartLocalTerminal,
  SendInput,
  ResizeTerminal,
  CreateFolder,
  CreateConnection,
  UpdateFolder,
  UpdateConnection,
  DeleteConnection,
  DeleteFolder,
  ApproveHostKey,
  GetAgentStatus,
  GetSecurityStatus,
  GetSnippets,
  LockVault,
  TryAutoUnlock,
} from "../bindings/ssh-gui/app";

import { hasAccess, protocols, isDesktop, defaultProtocol, connectionKey } from "./components/connections/connectionForm";
import RDPView from "./components/rdp/RDPView";
import { connectRDP, closeRDP } from "./services/rdp";
import VNCView from "./components/vnc/VNCView";
import { connectVNC, connectNoVNC, closeVNC } from "./services/vnc";
import VaultUnlock from "./components/account/VaultUnlock";
import AccountModal from "./components/account/AccountModal";
import KeyVaultModal from "./components/keys/KeyVaultModal";
import QuickConnectModal from "./components/connections/QuickConnectModal";
import PortForwardingView from "./components/workspace/PortForwardingView";
import SnippetsView from "./components/workspace/SnippetsView";
import KnownHostsView from "./components/workspace/KnownHostsView";
import LogsView from "./components/workspace/LogsView";

import { isPhone, useIsPhone } from "./platform";
import MobileNav from "./components/MobileNav";
import InAppWindowHost, { InAppWindowTabs } from "./components/InAppWindow";
import { activateInAppWindow, closeSessionWindows } from "./inAppWindow";
import MobileResources from "./components/MobileResources";

import TabBar from "./components/TabBar";
import BottomPanel from "./components/BottomPanel";
import ResourceBar from "./components/ResourceBar";
import { useConnections } from "./hooks/useConnections";
import Modal from "./components/common/Modal";
import ResponseMessage from "./components/common/ResponseMessage";
import { responseError } from "./components/common/responseError";
import AlertModal from "./components/common/AlertModal";
import ConnectionNode from "./components/connections/ConnectionNode";
import FolderNode from "./components/connections/FolderNode";
import FolderModal from "./components/connections/FolderModal";
import ConnectionModal from "./components/connections/ConnectionModal";
import AssignFolderModal from "./components/connections/AssignFolderModal";
import ContextMenu from "./components/connections/ContextMenu";
import "./components/Layout.css";
import { useTranslation } from "react-i18next";

const GROUP_DOT_COLORS = [
  "var(--primary)",
  "var(--tertiary)",
  "var(--secondary)",
  "var(--outline)",
];

function WorkspaceSidebar({
  collapsed,
  onToggleCollapse,
  activeTab,
  navSection,
  onNavigate,
  onOpenSFTPView,
  connections,
  folders,
  selectedFolderId,
  onSelectFolder,
  agentLoadedCount,
  logsCount,
  onNewFolder,
  onEditFolder,
  onDeleteFolder,
}) {
  const { t } = useTranslation();
  const [folderCtx, setFolderCtx] = useState(null);

  const navItems = [
    {
      id: "hosts",
      label: t("hosts.title"),
      icon: <Server size={16} />,
      badge: connections.length > 0 ? connections.length : null,
      active: activeTab === null && navSection === "hosts",
      onClick: () => onNavigate("hosts"),
    },
    {
      id: "sftp",
      label: t("sftp.tab"),
      icon: <ArrowLeftRight size={16} />,
      active: activeTab === "__sftp__",
      onClick: onOpenSFTPView,
    },
    {
      id: "keychain",
      label: t("nav.keychain"),
      icon: <KeyRound size={16} />,
      badge: agentLoadedCount > 0 ? agentLoadedCount : null,
      badgeAccent: agentLoadedCount > 0,
      active: activeTab === null && navSection === "keychain",
      onClick: () => onNavigate("keychain"),
    },
    {
      id: "port-forwarding",
      label: t("nav.portForwarding"),
      icon: <Network size={16} />,
      active: activeTab === null && navSection === "port-forwarding",
      onClick: () => onNavigate("port-forwarding"),
    },
    {
      id: "snippets",
      label: t("nav.snippets"),
      icon: <Code2 size={16} />,
      active: activeTab === null && navSection === "snippets",
      onClick: () => onNavigate("snippets"),
    },
    {
      id: "known-hosts",
      label: t("nav.knownHosts"),
      icon: <ShieldCheck size={16} />,
      active: activeTab === null && navSection === "known-hosts",
      onClick: () => onNavigate("known-hosts"),
    },
    {
      id: "logs",
      label: t("nav.logs"),
      icon: <ScrollText size={16} />,
      badge: logsCount > 0 ? logsCount : null,
      active: activeTab === null && navSection === "logs",
      onClick: () => onNavigate("logs"),
    },
  ];

  return (
    <aside className={`ws-sidebar${collapsed ? " collapsed" : ""}`} aria-label="Workspace navigation">
      <div className="ws-sidebar-top">
        <nav aria-label="Primary" className="ws-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ws-nav-item${item.active ? " active" : ""}`}
              title={item.label}
              aria-label={item.label}
              onClick={item.onClick}
            >
              <span className="ws-nav-left">
                {item.icon}
                <span className="ws-nav-label">{item.label}</span>
              </span>
              {item.badge !== null && item.badge !== undefined && (
                <span className={`ws-nav-badge${item.badgeAccent ? " accent" : ""}`}>
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="ws-groups">
          <div className="ws-groups-header">
            <span className="ws-groups-title">{t("hosts.groups")}</span>
            <button
              type="button"
              className="ws-groups-add"
              title={t("app.newFolder")}
              aria-label={t("app.newFolder")}
              onClick={onNewFolder}
            >
              <Plus size={14} />
            </button>
          </div>

          <div className="ws-group-list">
            <button
              type="button"
              className={`ws-group-btn${selectedFolderId === "all" && activeTab === null && navSection === "hosts" ? " active" : ""}`}
              onClick={() => onSelectFolder("all")}
            >
              <span className="ws-group-left">
                <Layers size={14} style={{ color: "var(--primary)" }} />
                <span className="ws-group-name">{t("hosts.allGroups")}</span>
              </span>
              <span className="ws-group-count">{connections.length}</span>
            </button>

            {folders.map((folder, index) => {
              const count = connections.filter((c) => c.folderId === folder.id).length;
              const isActive =
                selectedFolderId === folder.id && activeTab === null && navSection === "hosts";
              return (
                <button
                  key={folder.id}
                  type="button"
                  className={`ws-group-btn${isActive ? " active" : ""}`}
                  onClick={() => onSelectFolder(folder.id)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setFolderCtx({ x: e.clientX, y: e.clientY, folder });
                  }}
                >
                  <span className="ws-group-left">
                    <span
                      className="ws-group-dot"
                      style={{ background: GROUP_DOT_COLORS[index % GROUP_DOT_COLORS.length] }}
                      aria-hidden="true"
                    />
                    <span className="ws-group-name">{folder.name}</span>
                  </span>
                  <span className="ws-group-count">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="ws-sidebar-footer">
        <button
          type="button"
          className={`ws-nav-item${activeTab === null && navSection === "settings" ? " active" : ""}`}
          title={t("settings.title")}
          aria-label={t("settings.title")}
          onClick={() => onNavigate("settings")}
        >
          <span className="ws-nav-left">
            <Settings size={16} />
            <span className="ws-nav-label">{t("settings.title")}</span>
          </span>
          <kbd className="ws-kbd">Ctrl+,</kbd>
        </button>

        <button
          type="button"
          className="ws-nav-item"
          title={collapsed ? t("nav.expandNav") : t("nav.collapseNav")}
          aria-label={collapsed ? t("nav.expandNav") : t("nav.collapseNav")}
          onClick={onToggleCollapse}
        >
          <span className="ws-nav-left">
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            <span className="ws-nav-label">
              {collapsed ? t("nav.expandNav") : t("nav.collapseNav")}
            </span>
          </span>
        </button>
      </div>

      {folderCtx && (
        <ContextMenu
          x={folderCtx.x}
          y={folderCtx.y}
          items={[
            {
              icon: <Pencil size={13} />,
              label: t("common.edit"),
              onClick: () => onEditFolder(folderCtx.folder),
            },
            {
              icon: <Trash2 size={13} />,
              label: t("common.delete"),
              danger: true,
              onClick: () => onDeleteFolder(folderCtx.folder),
            },
          ]}
          onClose={() => setFolderCtx(null)}
        />
      )}
    </aside>
  );
}

function App() {
  const { t } = useTranslation();
  const terminalRef = useRef(null);
  const holdingRef = useRef(null);
  const termRef = useRef(null);
  const terminalsRef = useRef(new Map());
  const attachedSessionRef = useRef(null);

  const [tabs, setTabs] = useState([]);
  const [activeTab, setActiveTab] = useState(null);
  const [sftpTargetConnId, setSftpTargetConnId] = useState("");
  // Phone layout only (see mobile.css): one full-screen view at a time, picked
  // from the bottom nav: connections | terminal | resources | files | panel tab id.
  const phone = useIsPhone();
  const [mobileView, setMobileView] = useState("terminal");
  const [connectingIds, setConnectingIds] = useState({});
  const updateConnecting = (id, pending) => {
    setConnectingIds((prev) => {
      const next = { ...prev };
      const count = (next[id] || 0) + (pending ? 1 : -1);
      if (count > 0) next[id] = count;
      else delete next[id];
      return next;
    });
  };
  const [connectionChoice, setConnectionChoice] = useState(null);
  // Phones: leaving a connection means closing it; ask first.
  const [disconnectTarget, setDisconnectTarget] = useState(null);
  const [sshError, setSshError] = useState(null);
  const [connectionError, setConnectionError] = useState(null);
  const [alertModal, setAlertModal] = useState(null);
  const showAlert = (message, title = t("app.notice")) =>
    setAlertModal({ title, message });
  const { folders, connections, setConnections, reload } = useConnections();

  const [vaultUnlocked, setVaultUnlocked] = useState(false);
  const [lockEnabled, setLockEnabled] = useState(false);
  const [vaultChecking, setVaultChecking] = useState(true);
  const [autoLockMinutes, setAutoLockMinutes] = useState(15);
  const lastActivityRef = useRef(Date.now());
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [keyVaultOpen, setKeyVaultOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(() => {
    try {
      return localStorage.getItem("keytty-nav-collapsed") === "1";
    } catch {
      return false;
    }
  });
  const toggleNavCollapsed = () => {
    setNavCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("keytty-nav-collapsed", next ? "1" : "0");
      } catch {}
      return next;
    });
  };
  const [navSection, setNavSection] = useState("hosts");
  const [selectedFolderId, setSelectedFolderId] = useState("all");
  const [recentHostIds, setRecentHostIds] = useState(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("keytty-recent-hosts") || "[]");
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string" && id) : [];
    } catch {
      return [];
    }
  });
  const recordRecentHost = (connectionId) => {
    if (!connectionId) return;
    setRecentHostIds((prev) => {
      const next = [connectionId, ...prev.filter((id) => id !== connectionId)].slice(0, 50);
      try {
        localStorage.setItem("keytty-recent-hosts", JSON.stringify(next));
      } catch {}
      return next;
    });
  };
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [snippetsList, setSnippetsList] = useState([]);
  const [snippetsDrawerOpen, setSnippetsDrawerOpen] = useState(true);
  const [snippetsDrawerQuery, setSnippetsDrawerQuery] = useState("");
  const [isDarkTheme, setIsDarkTheme] = useState(() => getResolvedTheme().mode === "dark");
  const [logs, setLogs] = useState([]);
  const addLog = (level, source, message) => {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toLocaleTimeString(),
      level,
      source,
      message,
    };
    setLogs((prev) => [entry, ...prev].slice(0, 200));
  };
  const [quickConnectTarget, setQuickConnectTarget] = useState(null);
  const [quickConnectBusy, setQuickConnectBusy] = useState(false);
  const [quickConnectError, setQuickConnectError] = useState("");
  const [agentLoadedCount, setAgentLoadedCount] = useState(0);
  const [updateRelease, setUpdateRelease] = useState(null);
  const [expandedFolders, setExpandedFolders] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [deleteFolderTarget, setDeleteFolderTarget] = useState(null);
  const [deleteFolderBusy, setDeleteFolderBusy] = useState(false);
  const [deleteFolderError, setDeleteFolderError] = useState("");
  const [terminalContextMenu, setTerminalContextMenu] = useState(null);

  useEffect(() => {
    // Allow native context menu in development mode
    if (import.meta.env.DEV) return;

    const preventNativeContextMenu = (event) => event.preventDefault();
    document.addEventListener("contextmenu", preventNativeContextMenu);

    return () => {
      document.removeEventListener("contextmenu", preventNativeContextMenu);
    };
  }, []);

  const focusTerminal = () => {
    window.requestAnimationFrame(() => {
      termRef.current?.focus();
    });
  };

  const copyTerminalSelection = () => {
    const selection = termRef.current?.getSelection();
    if (selection) navigator.clipboard.writeText(selection).catch(() => {});
    focusTerminal();
  };

  const pasteIntoTerminal = () => {
    navigator.clipboard
      .readText()
      .then((text) => termRef.current?.paste(text))
      .catch(() => {});
    focusTerminal();
  };

  const clearTerminal = () => {
    if (!activeTab || !termRef.current) return;
    termRef.current.clear();
    focusTerminal();
  };

  // Host key verification
  const [hostKeyPrompt, setHostKeyPrompt] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      let unlocked = false;
      try {
        unlocked = await TryAutoUnlock();
      } catch (_) {}
      let status = null;
      try {
        status = await GetSecurityStatus();
      } catch (_) {}
      if (!active) return;
      setLockEnabled(!!status?.lockEnabled);
      setAutoLockMinutes(status?.autoLockMinutes ?? 15);
      setVaultUnlocked(Boolean(unlocked || (status && !status.vaultLocked)));
      setVaultChecking(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const refreshSecurityStatus = () => {
    GetSecurityStatus()
      .then((status) => {
        setLockEnabled(!!status?.lockEnabled);
        setAutoLockMinutes(status?.autoLockMinutes ?? 15);
      })
      .catch(() => {});
  };

  const handleLockVault = async () => {
    try {
      await LockVault();
    } finally {
      setVaultUnlocked(false);
      setAccountModalOpen(false);
      setKeyVaultOpen(false);
    }
  };

  useEffect(() => {
    if (!vaultUnlocked) {
      setAgentLoadedCount(0);
      return;
    }
    lastActivityRef.current = Date.now();
    reload();
    refreshSecurityStatus();
    GetAgentStatus()
      .then((status) => setAgentLoadedCount(status?.loadedCount || 0))
      .catch(() => {});
    GetSnippets()
      .then((list) => setSnippetsList(list || []))
      .catch(() => {});
  }, [vaultUnlocked]);

  useEffect(() => {
    const unsubAgent = Events.On("agent-changed", (event) => {
      setAgentLoadedCount(event?.data?.loadedCount || 0);
    });
    const unsub = Events.On("vault-locked", () => {
      setVaultUnlocked(false);
      setAccountModalOpen(false);
      setKeyVaultOpen(false);
      setAgentLoadedCount(0);
    });
    return () => {
      unsubAgent();
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!vaultUnlocked) return;
    const onKeyDown = (event) => {
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.shiftKey && event.key.toLowerCase() === "l") {
        event.preventDefault();
        if (lockEnabled) {
          handleLockVault();
        } else {
          setNavSection("settings");
          setActiveTab(null);
        }
      } else if (mod && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        GetSnippets().then((list) => setSnippetsList(list || [])).catch(() => {});
        setPaletteOpen((prev) => !prev);
      } else if (mod && !event.shiftKey && event.key === ",") {
        event.preventDefault();
        setNavSection("settings");
        setActiveTab(null);
      } else if (mod && !event.shiftKey && event.key.toLowerCase() === "n") {
        event.preventDefault();
        openNewConnection();
      } else if (mod && !event.shiftKey && event.key.toLowerCase() === "b") {
        event.preventDefault();
        toggleNavCollapsed();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [vaultUnlocked, lockEnabled]);

  useEffect(() => {
    const syncMode = () => setIsDarkTheme(getResolvedTheme().mode === "dark");
    window.addEventListener("themechange", syncMode);
    return () => window.removeEventListener("themechange", syncMode);
  }, []);

  useEffect(() => {
    const syncTerminalThemes = () => {
      const nextTheme = getTerminalTheme();
      terminalsRef.current.forEach((entry) => {
        if (entry.container) {
          entry.container.style.backgroundColor = nextTheme.background;
        }
        if (entry.term) {
          entry.term.options.theme = { ...nextTheme };
          if (entry.term.rows > 0) {
            entry.term.refresh(0, entry.term.rows - 1);
          }
        }
      });
    };
    window.addEventListener("themechange", syncTerminalThemes);
    return () => window.removeEventListener("themechange", syncTerminalThemes);
  }, []);

  useEffect(() => {
    if (!vaultUnlocked || !lockEnabled || autoLockMinutes <= 0) return;

    const timeoutMs = autoLockMinutes * 60_000;
    const markActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const checkIdle = () => {
      if (Date.now() - lastActivityRef.current >= timeoutMs) {
        handleLockVault();
      }
    };

    const activityEvents = ["mousemove", "keydown", "mousedown", "touchstart", "wheel"];
    activityEvents.forEach((evt) => window.addEventListener(evt, markActivity, { passive: true }));
    document.addEventListener("visibilitychange", checkIdle);
    const timer = window.setInterval(checkIdle, 15_000);

    return () => {
      activityEvents.forEach((evt) => window.removeEventListener(evt, markActivity));
      document.removeEventListener("visibilitychange", checkIdle);
      window.clearInterval(timer);
    };
  }, [vaultUnlocked, lockEnabled, autoLockMinutes]);

  const handleOpenSFTP = (connection) => {
    if (!connection?.id) return;
    recordRecentHost(connection.id);
    setSftpTargetConnId(connection.id);
    setActiveTab("__sftp__");
  };

  useEffect(() => {
    const unsub = Events.On("session-disconnected", (event) => {
      const payload = event.data;
      setTabs((prev) =>
        prev.map((t) =>
          t.id === payload.sessionId ? { ...t, disconnected: true } : t,
        ),
      );
      addLog("info", "Session", `Disconnected session ${payload.sessionId.slice(0, 8)}`);
    });
    return () => unsub();
  }, []);

  // Host key verification event
  useEffect(() => {
    const unsub = Events.On("host-key-verify", (event) => {
      setHostKeyPrompt(event.data);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = Events.On("connection-os-detected", (event) => {
      const { connectionId, detectedOs } = event.data || {};
      if (!connectionId || !detectedOs) return;
      setConnections((prev) =>
        prev.map((c) => (c.id === connectionId ? { ...c, detectedOs } : c)),
      );
    });
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, [setConnections]);

  // Backend checks GitHub Releases once a day (and once on startup) and
  // emits these; drives the topbar update badge without opening any window.
  useEffect(() => {
    const unsubAvailable = Events.On("wails:updater:update-available", (event) => {
      setUpdateRelease(event.data || {});
    });
    const unsubNone = Events.On("wails:updater:no-update", () => {
      setUpdateRelease(null);
    });
    return () => {
      unsubAvailable();
      unsubNone();
    };
  }, []);

  const handleReconnect = async (tab) => {
    const connection = connections.find((c) => c.id === tab.connectionId);
    if (!connection) return;
    const protocol = tab.type || "ssh";
    updateConnecting(connectionKey(tab.connectionId, protocol), true);
    try {
      const session = await connectSession(connection, protocol);
      const newSessionId = session.id;
      if (session.type === "ssh") {
        const entry = terminalsRef.current.get(tab.id);
        if (entry) {
          terminalsRef.current.delete(tab.id);
          entry.sessionId = newSessionId;
          entry.lastRows = 0;
          entry.lastCols = 0;
          terminalsRef.current.set(newSessionId, entry);
          if (attachedSessionRef.current === tab.id) {
            attachedSessionRef.current = newSessionId;
          }
        }
      }
      setTabs((prev) =>
        prev.map((t) =>
          t.id === tab.id
            ? { ...t, ...session, disconnected: false }
            : t,
        ),
      );
      setActiveTab(newSessionId);
    } catch (err) {
      setConnectionError({
        protocol,
        title: t("app.reconnectionFailed"),
        message:
          typeof err === "string" ? err : err?.message || t("app.unableToConnect"),
        connection: tab.title,
      });
    } finally {
      updateConnecting(connectionKey(tab.connectionId, protocol), false);
    }
  };

  const [formBusy, setFormBusy] = useState(false);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [connectionModalOpen, setConnectionModalOpen] = useState(false);
  const [assignFolderModalOpen, setAssignFolderModalOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState(null);
  const [editingConnection, setEditingConnection] = useState(null);
  const [assigningConnection, setAssigningConnection] = useState(null);

  const openNewConnection = () => {
    setEditingConnection(null);
    setConnectionModalOpen(true);
  };
  const openNewFolder = () => {
    setEditingFolder(null);
    setFolderModalOpen(true);
  };

  const [editor, setEditor] = useState({
    open: false,
    path: "",
    content: "",
    modified: false,
  });

  // Crea (una sola vez por sesión) una instancia de Terminal en un <div>
  // desmontado, para que sobreviva a los cambios de pestaña activa en vez de
  // destruirse y recrearse (lo que perdía scroll/cursor/pantalla alternativa).
  const createTerminalInstance = (sessionId) => {
    const container = document.createElement("div");
    container.style.width = "100%";
    container.style.height = "100%";

    const entry = { sessionId, term: null, fitAddon: null, container, lastRows: 0, lastCols: 0 };

    const term = new Terminal({
      cursorBlink: false,
      convertEol: true,
      allowProposedApi: true,
      theme: { ...getTerminalTheme() },
      fontFamily: '"Fira Code", "JetBrains Mono", Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.35,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(new WebLinksAddon());
    term.loadAddon(new Unicode11Addon());
    term.open(container);
    term.unicode.activeVersion = "11";

    term.attachCustomKeyEventHandler((event) => {
      const isWindows = navigator.platform.toLowerCase().startsWith("win");
      if (!isWindows || event.type !== "keydown" || !event.ctrlKey || !event.shiftKey) {
        return true;
      }

      if (event.key.toLowerCase() === "c") {
        // Returning false only stops xterm; also cancel the native clipboard action.
        event.preventDefault();
        event.stopPropagation();
        copyTerminalSelection();
        return false;
      }

      if (event.key.toLowerCase() === "v") {
        event.preventDefault();
        event.stopPropagation();
        pasteIntoTerminal();
        return false;
      }

      return true;
    });

    // sessionId se lee desde `entry` (no capturado directamente) para que
    // sobreviva a una reconexión, que reasigna un nuevo sessionId al mismo
    // terminal sin recrear la instancia de xterm.
    term.onData((data) => {
      SendInput(entry.sessionId, data);
    });

    entry.term = term;
    entry.fitAddon = fitAddon;
    terminalsRef.current.set(sessionId, entry);
    return entry;
  };

  // Enruta la salida de cada sesión a su instancia de Terminal persistente,
  // exista o no visible en este momento.
  useEffect(() => {
    const unsubscribe = Events.On("terminal-output", (event) => {
      const payload = event.data;
      const entry = terminalsRef.current.get(payload.sessionId);
      if (entry) entry.term.write(payload.data);
    });
    return () => unsubscribe();
  }, []);

  // Adjunta al DOM visible el terminal de la pestaña activa y devuelve a la
  // zona oculta ("holding") el de la pestaña anterior, sin destruirlo.
  useEffect(() => {
    if (!terminalRef.current || !holdingRef.current) return; // Guard: terminal div not mounted (vault screen showing)

    const prevId = attachedSessionRef.current;
    if (prevId && prevId !== activeTab) {
      const prevEntry = terminalsRef.current.get(prevId);
      if (prevEntry) {
        if (prevEntry.term) prevEntry.term.options.cursorBlink = false;
        holdingRef.current.appendChild(prevEntry.container);
      }
    }

    if (!activeTab || activeTab === "__sftp__" || isDesktop(tabs.find(tab => tab.id === activeTab)?.type)) {
      termRef.current = null;
      attachedSessionRef.current = null;
      return;
    }

    const entry = terminalsRef.current.get(activeTab) || createTerminalInstance(activeTab);
    terminalRef.current.appendChild(entry.container);
    attachedSessionRef.current = activeTab;
    termRef.current = entry.term;
    entry.term.options.cursorBlink = !document.hidden && document.hasFocus();

    entry.fitAddon.fit();
    if (entry.term.rows !== entry.lastRows || entry.term.cols !== entry.lastCols) {
      entry.lastRows = entry.term.rows;
      entry.lastCols = entry.term.cols;
      ResizeTerminal(activeTab, entry.term.rows, entry.term.cols);
    }
    focusTerminal();
  }, [activeTab, vaultUnlocked]);

  // Pause cursor blink while unfocused or hidden so WebView2 skips idle timer repaints.
  useEffect(() => {
    const syncCursorBlink = () => {
      if (!termRef.current) return;
      termRef.current.options.cursorBlink = !document.hidden && document.hasFocus();
    };
    window.addEventListener("focus", syncCursorBlink);
    window.addEventListener("blur", syncCursorBlink);
    document.addEventListener("visibilitychange", syncCursorBlink);
    return () => {
      window.removeEventListener("focus", syncCursorBlink);
      window.removeEventListener("blur", syncCursorBlink);
      document.removeEventListener("visibilitychange", syncCursorBlink);
    };
  }, []);

  // Re-ajusta el tamaño del terminal actualmente visible cuando cambia el
  // tamaño de la ventana o del contenedor (p.ej. al aparecer la ResourceBar).
  useEffect(() => {
    if (!terminalRef.current) return;

    let rafId = 0;
    const doFit = () => {
      const id = attachedSessionRef.current;
      if (!id) return;
      const entry = terminalsRef.current.get(id);
      if (!entry) return;
      entry.fitAddon.fit();
      const { rows, cols } = entry.term;
      if (rows !== entry.lastRows || cols !== entry.lastCols) {
        entry.lastRows = rows;
        entry.lastCols = cols;
        ResizeTerminal(id, rows, cols);
      }
    };

    const scheduleFit = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        doFit();
      });
    };

    window.addEventListener("resize", scheduleFit);
    const ro = new ResizeObserver(scheduleFit);
    ro.observe(terminalRef.current);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("resize", scheduleFit);
      ro.disconnect();
    };
  }, [vaultUnlocked]);

  const activeTabData = tabs.find((t) => t.id === activeTab);
  const isLocalActive = activeTabData?.type === "local";
  const isDesktopActive = isDesktop(activeTabData?.type);

  // Opening/switching a session returns to the terminal on phones.
  useEffect(() => {
    setMobileView("terminal");
  }, [activeTab, tabs.length]);

  const parseConnectResult = (result) => {
    if (typeof result === "string") {
      return { sessionId: result, homePath: "/" };
    }
    return {
      sessionId: result?.sessionId || result?.SessionID || "",
      homePath: result?.homePath || result?.HomePath || "/",
    };
  };

  // Phones keep a single live session: once a new one is up, the previous
  // ones are closed. (Desktop and tablets are unaffected.)
  const closeOtherSessionsOnPhone = async (keepId) => {
    if (!isPhone()) return;
    for (const old of tabs.filter((t) => t.id !== keepId)) {
      try {
        if (old.type === "rdp") await closeRDP(old.id);
        else if (["vnc", "novnc"].includes(old.type)) await closeVNC(old.id);
        else await CloseSession(old.id);
      } catch (err) {
        console.error("Failed to close session", err);
      }
      const entry = terminalsRef.current.get(old.id);
      if (entry) {
        entry.term.dispose();
        entry.container.remove();
        terminalsRef.current.delete(old.id);
      }
      if (attachedSessionRef.current === old.id) {
        attachedSessionRef.current = null;
        termRef.current = null;
      }
    }
  };
  const addTab = (prev, tab) => (isPhone() ? [tab] : [...prev, tab]);

  const connectSession = async (connection, protocol = defaultProtocol(connection)) => {
    if (!hasAccess(connection, protocol)) throw new Error(t("connection.access.unavailable"));
    if (protocol === "rdp") {
      const result = await connectRDP(connection.id);
      return { id: result.sessionId, type: "rdp" };
    }
    if (protocol === "vnc" || protocol === "novnc") {
      const result = await (protocol === "novnc" ? connectNoVNC : connectVNC)(connection.id);
      return { id: result.sessionId, type: protocol, url: result.url, token: result.token };
    }
    const result = parseConnectResult(await ConnectSSH(connection.id));
    return { id: result.sessionId, type: "ssh", homePath: result.homePath };
  };

  const handleOpenConnection = async (c, forceNew = false, protocol = defaultProtocol(c)) => {
    const existing = tabs.find((t) => t.connectionId === c.id && (t.type || "ssh") === protocol);

    // On phones, tapping the connection that is already open just returns to it.
    if (existing && isPhone()) {
      recordRecentHost(c.id);
      setActiveTab(existing.id);
      return;
    }

    if (existing && !forceNew) {
      setConnectionChoice({
        connection: c,
        protocol,
        session: existing,
      });

      return;
    }

    updateConnecting(connectionKey(c.id, protocol), true);

    try {
      const session = await connectSession(c, protocol);

      recordRecentHost(c.id);
      await closeOtherSessionsOnPhone(session.id);
      setTabs((prev) => addTab(prev, {
        ...session,
        connectionId: c.id,
        title: c.name,
        color: c.color,
      }));
      addLog("info", "Session", `Connected to ${c.name} (${protocol.toUpperCase()})`);

      setActiveTab(session.id);
    } catch (err) {
      const message =
        typeof err === "string" ? err : err?.message || t("app.unableToConnect");

      if (!/cancel/i.test(message)) {
        setConnectionError({
          title: t("app.connectionFailed"),
          message,
          connection: c.name,
          protocol,
        });
      }
    } finally {
      updateConnecting(connectionKey(c.id, protocol), false);
    }
  };

  const handleCancelConnect = (c, protocol) => {
    if (protocol) CancelConnect(connectionKey(c.id, protocol));
    else protocols.forEach(protocol => CancelConnect(connectionKey(c.id, protocol)));
  };

  const handleOpenLocalTerminal = async () => {
    updateConnecting("__local", true);

    try {
      const connectResult = parseConnectResult(await StartLocalTerminal());
      const sessionId = connectResult.sessionId;

      await closeOtherSessionsOnPhone(sessionId);
      setTabs((prev) => addTab(prev, {
        id: sessionId,
        title: t("app.localTerminal"),
        type: "local",
        color: "var(--green)",
        homePath: connectResult.homePath,
      }));

      setActiveTab(sessionId);
    } catch (err) {
      setConnectionError({
        title: t("app.localTerminalFailed"),
        message: typeof err === "string" ? err : err?.message || t("app.unableToConnect"),
        connection: t("app.localTerminal"),
      });
    } finally {
      updateConnecting("__local", false);
    }
  };

  const handleConnectVia = async (connection, jumpHost) => {
    updateConnecting(connectionKey(connection.id, "ssh"), true);
    try {
      const connectResult = parseConnectResult(await ConnectSSHVia(connection.id, jumpHost.id));
      const sessionId = connectResult.sessionId;
      await closeOtherSessionsOnPhone(sessionId);
      setTabs((prev) => addTab(prev, {
        id: sessionId,
        type: "ssh",
        connectionId: connection.id,
        title: `${connection.name} via ${jumpHost.name}`,
        color: connection.color,
        homePath: connectResult.homePath,
      }));
      setActiveTab(sessionId);
    } catch (err) {
      const message =
        typeof err === "string" ? err : err?.message || t("app.unableToConnect");

      if (!/cancel/i.test(message)) {
        setConnectionError({
          title: t("app.connectionFailed"),
          message,
          connection: `${connection.name} via ${jumpHost.name}`,
        });
      }
    } finally {
      updateConnecting(connectionKey(connection.id, "ssh"), false);
    }
  };

  const confirmDeleteConnection = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await DeleteConnection(deleteTarget.id);
      await reload();
      const remainingTabs = tabs.filter((tab) => tab.connectionId !== deleteTarget.id);
      setTabs(remainingTabs);
      if (activeTabData?.connectionId === deleteTarget.id) {
        setActiveTab(remainingTabs.length ? remainingTabs[0].id : null);
      }
      setDeleteTarget(null);
    } catch (err) {
      console.error(err);
      setDeleteError(typeof err === "string" ? err : err?.message || t("app.unableDeleteConnection"));
    } finally {
      setDeleteBusy(false);
    }
  };

  const confirmDeleteFolder = async () => {
    if (!deleteFolderTarget) return;
    setDeleteFolderBusy(true);
    setDeleteFolderError("");
    try {
      await DeleteFolder(deleteFolderTarget.id);
      await reload();
      setDeleteFolderTarget(null);
    } catch (err) {
      console.error(err);
      setDeleteFolderError(typeof err === "string" ? err : err?.message || t("app.unableDeleteFolder"));
    } finally {
      setDeleteFolderBusy(false);
    }
  };

  const handleCloseTab = async (tabId) => {
    try {
      if (tabs.find(tab => tab.id === tabId)?.type === "rdp") await closeRDP(tabId);
      else if (["vnc", "novnc"].includes(tabs.find(tab => tab.id === tabId)?.type)) await closeVNC(tabId);
      else await CloseSession(tabId);
    } catch (err) {
      console.error("Failed to close session", err);
    }

    closeSessionWindows(tabId);
    const entry = terminalsRef.current.get(tabId);
    if (entry) {
      entry.term.dispose();
      entry.container.remove();
      terminalsRef.current.delete(tabId);
    }
    if (attachedSessionRef.current === tabId) {
      attachedSessionRef.current = null;
      termRef.current = null;
    }

    setTabs((prev) => prev.filter((t) => t.id !== tabId));
    if (activeTab === tabId) {
      const remaining = tabs.filter((t) => t.id !== tabId);
      setActiveTab(remaining.length ? remaining[0].id : null);
    }
  };

  // Wait for startup optional auto-unlock check before rendering lock screen.
  if (vaultChecking) {
    return <div className="vault-screen" />;
  }
  if (!vaultUnlocked) {
    return <VaultUnlock onUnlocked={() => setVaultUnlocked(true)} />;
  }

  return (
    <div className={`app-shell${tabs.length > 0 ? " has-tabs" : ""}${phone ? ` mobile-view-${mobileView}` : ""}`}>
      {/* Preserves xterm instances for background tabs without destroying scrollback. */}
      <div ref={holdingRef} style={{ position: "absolute", width: 0, height: 0, overflow: "hidden", visibility: "hidden" }} />

      <TabBar
        tabs={tabs}
        activeTab={activeTab}
        navSection={navSection}
        brandIcon={!phone ? keyttyIcon : undefined}
        onSelect={setActiveTab}
        onSelectHosts={() => {
          setNavSection("hosts");
          setActiveTab(null);
        }}
        onClose={handleCloseTab}
        onReconnect={handleReconnect}
        onOpenLocalTerminal={handleOpenLocalTerminal}
        onNewConnection={openNewConnection}
        onOpenKeyVault={() => {
          setNavSection("keychain");
          setActiveTab(null);
        }}
        connections={connections}
        onOpenConnection={handleOpenConnection}
        connectingIds={connectingIds}
        leftSlot={
          phone && tabs.length > 0 && activeTabData ? (
            <button
              type="button"
              className="topbar-back-btn"
              aria-label={t("mobile.disconnect")}
              onClick={() => setDisconnectTarget(activeTabData)}
            >
              <ChevronLeft size={14} />
              <span style={{ color: activeTabData.color || undefined }}>{activeTabData.title}</span>
            </button>
          ) : null
        }
        rightSlot={
          <>
            <InAppWindowTabs sessionNames={Object.fromEntries(tabs.map((tab) => [tab.id, tab.title]))} />
            {updateRelease && (
              <button
                type="button"
                className="topbar-update-badge"
                onClick={() => {
                  setNavSection("settings");
                  setActiveTab(null);
                }}
                title={
                  updateRelease.Version
                    ? t("app.updateAvailableVersion", { version: updateRelease.Version })
                    : t("app.updateAvailable")
                }
              >
                <span className="topbar-update-dot" />
                {t("app.updateAvailable")}
              </button>
            )}
            <button
              type="button"
              className="topbar-vault-pill"
              onClick={() => {
                setNavSection("keychain");
                setActiveTab(null);
              }}
              title={agentLoadedCount > 0 ? t("nav.agentLoaded", { count: agentLoadedCount }) : t("nav.keychain")}
            >
              <span className="topbar-vault-dot" />
              <span>
                {agentLoadedCount > 0
                  ? t("nav.agentLoaded", { count: agentLoadedCount })
                  : "Local Vault"}
              </span>
            </button>
            {!phone && (
              <button
                type="button"
                className="topbar-palette-btn"
                title="Command Palette (Ctrl+K)"
                aria-label="Command Palette"
                onClick={() => {
                  GetSnippets().then((list) => setSnippetsList(list || [])).catch(() => {});
                  setPaletteOpen(true);
                }}
              >
                <Search size={13} />
                <kbd>Ctrl+K</kbd>
              </button>
            )}
            <button
              type="button"
              className="topbar-util-btn"
              title={isDarkTheme ? "Switch to Light mode" : "Switch to Dark mode"}
              aria-label="Toggle dark mode"
              onClick={toggleLightDark}
            >
              {isDarkTheme ? <Sun size={15} /> : <Moon size={15} />}
            </button>
            {lockEnabled && (
              <button
                type="button"
                className="topbar-util-btn"
                title={t("app.lockVault")}
                aria-label={t("app.lockVault")}
                onClick={handleLockVault}
              >
                <Lock size={15} />
              </button>
            )}
            <button
              type="button"
              className={`topbar-util-btn${activeTab === null && navSection === "settings" ? " active" : ""}`}
              title={t("settings.title")}
              aria-label={t("settings.title")}
              onClick={() => {
                setNavSection("settings");
                setActiveTab(null);
              }}
            >
              <Settings size={15} />
              {updateRelease && <span className="topbar-util-dot" />}
            </button>
            {!phone && (
              <div className="window-controls" aria-label="Window controls">
                <button
                  type="button"
                  className="window-ctrl-btn"
                  title="Minimize"
                  aria-label="Minimize"
                  onClick={() => Window.Minimise()}
                >
                  <Minus size={13} />
                </button>
                <button
                  type="button"
                  className="window-ctrl-btn"
                  title="Maximize"
                  aria-label="Maximize"
                  onClick={() => Window.ToggleMaximise()}
                >
                  <Square size={11} />
                </button>
                <button
                  type="button"
                  className="window-ctrl-btn window-ctrl-close"
                  title={t("common.close")}
                  aria-label={t("common.close")}
                  onClick={() => Window.Close()}
                >
                  <X size={13} />
                </button>
              </div>
            )}
          </>
        }
      />

      <div className="body-shell">
        <InAppWindowHost />
        {!phone && (
          <WorkspaceSidebar
            collapsed={navCollapsed}
            onToggleCollapse={toggleNavCollapsed}
            activeTab={activeTab}
            navSection={navSection}
            onNavigate={(section) => {
              setNavSection(section);
              setActiveTab(null);
            }}
            onOpenSFTPView={() => setActiveTab("__sftp__")}
            connections={connections}
            folders={folders}
            selectedFolderId={selectedFolderId}
            onSelectFolder={(folderId) => {
              setSelectedFolderId(folderId);
              setNavSection("hosts");
              setActiveTab(null);
            }}
            agentLoadedCount={agentLoadedCount}
            logsCount={logs.length}
            onNewFolder={openNewFolder}
            onEditFolder={(f) => {
              setEditingFolder(f);
              setFolderModalOpen(true);
            }}
            onDeleteFolder={(f) => {
              setDeleteFolderError("");
              setDeleteFolderTarget(f);
            }}
          />
        )}

        <div className="main-workspace">
          <div
            className="card-inner"
            style={{ display: activeTab && activeTab !== "__sftp__" ? "flex" : "none" }}
          >
            <div className="card-mid">
              <div className="terminal-card">
                {!isDesktopActive && (
                  <div className="terminal-titlebar">
                    <span
                      className={
                        "terminal-titlebar-dot" +
                        (activeTabData?.disconnected ? " disconnected" : "")
                      }
                    />
                    <span className="terminal-title">
                      {activeTabData ? activeTabData.title : t("app.noSession")}
                    </span>
                    {activeTabData && (
                      <span className="terminal-proto-badge">
                        {isLocalActive ? "LOCAL PTY" : "SSH"}
                      </span>
                    )}
                    {(() => {
                      const conn = activeTabData?.connectionId
                        ? connections.find((c) => c.id === activeTabData.connectionId)
                        : null;
                      if (!conn || isLocalActive) return null;
                      const jump = conn.jumpHostId
                        ? connections.find((c) => c.id === conn.jumpHostId)?.name
                        : "";
                      return (
                        <span className="terminal-addr">
                          {conn.username ? `${conn.username}@` : ""}
                          {conn.host}:{conn.port || 22}
                          {jump ? ` · via ${jump}` : ""}
                        </span>
                      );
                    })()}
                    {activeTabData?.disconnected && (
                      <span className="terminal-titlebar-status">
                        {t("app.disconnected")}
                      </span>
                    )}
                    <div className="terminal-titlebar-actions">
                      {!isLocalActive && activeTabData?.connectionId && (
                        <button
                          type="button"
                          className="term-action-btn"
                          onClick={() => {
                            const conn = connections.find((c) => c.id === activeTabData.connectionId);
                            if (conn) handleOpenSFTP(conn);
                          }}
                        >
                          <ArrowLeftRight size={13} />
                          <span>{t("sftp.tab")}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="term-action-btn"
                        onClick={clearTerminal}
                        title={t("app.clearConsole")}
                      >
                        <Eraser size={13} />
                        <span>Clear</span>
                      </button>
                      <button
                        type="button"
                        className={`term-action-btn${snippetsDrawerOpen ? " active" : ""}`}
                        onClick={() => {
                          if (!snippetsDrawerOpen) {
                            GetSnippets().then((list) => setSnippetsList(list || [])).catch(() => {});
                          }
                          setSnippetsDrawerOpen((prev) => !prev);
                        }}
                      >
                        <Code2 size={13} />
                        <span>{t("nav.snippets")}</span>
                      </button>
                    </div>
                  </div>
                )}
                <div className="terminal-workspace-row">
                  <div className="terminal-container">
                    <div
                      ref={terminalRef}
                      style={{ display: isDesktopActive ? "none" : "block" }}
                      onContextMenu={(event) => {
                        event.preventDefault();
                        setTerminalContextMenu({ x: event.clientX, y: event.clientY });
                      }}
                    />
                    {tabs.filter(tab => ["vnc", "novnc"].includes(tab.type)).map(tab => (
                      <VNCView
                        key={tab.id}
                        session={tab}
                        active={tab.id === activeTab}
                        setTabs={setTabs}
                        onDisconnect={() => handleCloseTab(tab.id)}
                      />
                    ))}
                    {tabs.filter(tab => tab.type === "rdp").map(tab => (
                      <RDPView
                        key={tab.id}
                        session={tab}
                        active={tab.id === activeTab}
                        setTabs={setTabs}
                        onDisconnect={() => handleCloseTab(tab.id)}
                      />
                    ))}
                    {terminalContextMenu && !isDesktopActive && (
                      <ContextMenu
                        x={terminalContextMenu.x}
                        y={terminalContextMenu.y}
                        items={[
                          {
                            label: t("app.copy"),
                            icon: <Copy size={13} />,
                            onClick: copyTerminalSelection,
                          },
                          {
                            label: t("app.paste"),
                            icon: <ClipboardPaste size={13} />,
                            onClick: pasteIntoTerminal,
                          },
                          { divider: true },
                          {
                            label: t("app.clearConsole"),
                            icon: <Eraser size={13} />,
                            onClick: clearTerminal,
                          },
                        ]}
                        onClose={() => setTerminalContextMenu(null)}
                      />
                    )}
                    {activeTabData?.disconnected && (
                      <div className="terminal-disconnect-overlay">
                        <div className="terminal-disconnect-icon">
                          <AlertTriangle size={24} />
                        </div>
                        <div className="terminal-disconnect-message">
                          {t("app.sessionDisconnected")}
                        </div>
                        {!isLocalActive && (
                          <div className="terminal-reconnect-spacer">
                            <button
                              className="terminal-reconnect-btn"
                              disabled={!!connectingIds[connectionKey(activeTabData?.connectionId, activeTabData?.type || "ssh")]}
                              onClick={() => handleReconnect(activeTabData)}
                            >
                              <RotateCw size={13} />
                              &nbsp;
                              {!!connectingIds[connectionKey(activeTabData?.connectionId, activeTabData?.type || "ssh")]
                                ? t("app.connecting")
                                : t("app.reconnect")}
                            </button>
                            <button
                              className="terminal-close-btn"
                              title={t("common.close")}
                              onClick={() => handleCloseTab(activeTabData.id)}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {!isDesktopActive && snippetsDrawerOpen && (
                    <aside className="term-snippets-drawer" aria-label={t("nav.snippets")}>
                      <div className="term-snippets-head">
                        <h3>{t("nav.snippets")}</h3>
                        <button
                          type="button"
                          className="term-snippets-new"
                          onClick={() => {
                            setNavSection("snippets");
                            setActiveTab(null);
                          }}
                        >
                          <Plus size={13} />
                          <span>{t("common.edit")}</span>
                        </button>
                      </div>

                      <div className="term-snippets-search">
                        <Search size={13} />
                        <input
                          type="search"
                          placeholder={t("snippets.searchPlaceholder")}
                          value={snippetsDrawerQuery}
                          onChange={(e) => setSnippetsDrawerQuery(e.target.value)}
                        />
                      </div>

                      <div className="term-snippets-list">
                        {snippetsList
                          .filter((s) => {
                            const q = snippetsDrawerQuery.trim().toLowerCase();
                            return (
                              !q ||
                              s.name?.toLowerCase().includes(q) ||
                              s.command?.toLowerCase().includes(q)
                            );
                          })
                          .map((snippet) => (
                            <button
                              key={snippet.id}
                              type="button"
                              className="term-snippet-card"
                              disabled={!!activeTabData?.disconnected}
                              onClick={async () => {
                                if (!activeTab) return;
                                await SendInput(activeTab, `${String(snippet.command || "").trimEnd()}\n`);
                                addLog("info", "Snippets", `Ran "${snippet.name}" on ${activeTabData?.title || "terminal"}`);
                                focusTerminal();
                              }}
                            >
                              <div className="term-snippet-top">
                                <span>{snippet.name}</span>
                                <Play size={13} />
                              </div>
                              <code>{snippet.command}</code>
                            </button>
                          ))}
                        {snippetsList.length === 0 && (
                          <div className="term-snippets-empty">
                            <p>{t("snippets.emptyTitle")}</p>
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() => {
                                setNavSection("snippets");
                                setActiveTab(null);
                              }}
                            >
                              {t("snippets.newSnippet")}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="term-snippets-footer">
                        <span>{getResolvedTheme().name}</span>
                        <span>UTF-8</span>
                      </div>
                    </aside>
                  )}
                </div>
                {!isLocalActive && !isDesktopActive && (
                  <ResourceBar
                    sessionId={activeTab}
                    disconnected={activeTabData?.disconnected}
                  />
                )}
              </div>
            </div>
            {!isLocalActive && !isDesktopActive && (
              <BottomPanel sessionId={activeTab} connectionId={activeTabData?.connectionId} mobileTab={phone ? mobileView : undefined} />
            )}
            {phone && mobileView === "resources" && (
              <MobileResources sessionId={activeTab} disconnected={activeTabData?.disconnected} />
            )}
          </div>

          {!activeTab && navSection === "hosts" && (
            <HostsDashboard
              connections={connections}
              folders={folders}
              selectedFolderId={selectedFolderId}
              onSelectFolder={setSelectedFolderId}
              recentHostIds={recentHostIds}
              tabs={tabs}
              connectingIds={connectingIds}
              onOpenConnection={handleOpenConnection}
              onQuickConnect={(target) => {
                setQuickConnectError("");
                setQuickConnectTarget(target);
              }}
              onMoveHostToGroup={async (conn, folderId) => {
                await UpdateConnection({ ...conn, folderId });
                await reload();
                addLog("info", "Hosts", `Moved "${conn.name}" to group`);
              }}
              onCancelConnect={handleCancelConnect}
              onNewConnection={openNewConnection}
              onNewFolder={openNewFolder}
              onEditConnection={(c) => {
                setEditingConnection(c);
                setConnectionModalOpen(true);
              }}
              onDeleteConnection={(c) => {
                setDeleteError("");
                setDeleteTarget(c);
              }}
              onOpenLocalTerminal={handleOpenLocalTerminal}
              onOpenSFTP={handleOpenSFTP}
            />
          )}
          {!activeTab && navSection === "port-forwarding" && (
            <PortForwardingView
              connections={connections}
              tabs={tabs}
              onOpenConnection={handleOpenConnection}
              onLog={addLog}
            />
          )}
          {!activeTab && navSection === "snippets" && (() => {
            const terminalTabs = tabs.filter(
              (tab) => (tab.type === "ssh" || tab.type === "local") && !tab.disconnected,
            );
            const activeTerminalTab = terminalTabs[0] || null;
            return (
              <SnippetsView
                terminalTabs={terminalTabs}
                activeTerminalTab={activeTerminalTab}
                onRunSnippet={async (snippet, targetTab = activeTerminalTab) => {
                  if (!targetTab) return;
                  await SendInput(targetTab.id, `${String(snippet.command || "").trimEnd()}\n`);
                  addLog("info", "Snippets", `Ran "${snippet.name}" on ${targetTab.title}`);
                  setActiveTab(targetTab.id);
                }}
                onLog={addLog}
              />
            );
          })()}
          {!activeTab && navSection === "known-hosts" && (
            <KnownHostsView onLog={addLog} />
          )}
          {!activeTab && navSection === "logs" && (
            <LogsView logs={logs} onClear={() => setLogs([])} />
          )}
          {!activeTab && navSection === "keychain" && (
            <div className="workspace-inline-host">
              <KeyVaultModal inline onClose={() => setNavSection("hosts")} />
            </div>
          )}
          {!activeTab && navSection === "settings" && (
            <div className="workspace-inline-host">
              <AccountModal
                inline
                onClose={() => {
                  setNavSection("hosts");
                  refreshSecurityStatus();
                }}
                onLock={handleLockVault}
              />
            </div>
          )}
          <SFTPWorkspace
            connections={connections}
            initialConnectionId={sftpTargetConnId}
            onClearInitialConnection={() => setSftpTargetConnId("")}
            visible={activeTab === "__sftp__"}
          />
        </div>
      </div>

      {phone && tabs.length > 0 && (
        <MobileNav
          view={mobileView}
          onChange={(view) => { activateInAppWindow(null); setMobileView(view); }}
          hideFiles={true}
        />
      )}

      {/* MODALS */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        connections={connections}
        folders={folders}
        snippets={snippetsList}
        tabs={tabs}
        lockEnabled={lockEnabled}
        isDark={isDarkTheme}
        onOpenConnection={handleOpenConnection}
        onOpenSFTP={handleOpenSFTP}
        onRunSnippet={async (snippet, targetTab) => {
          if (!targetTab) return;
          await SendInput(targetTab.id, `${String(snippet.command || "").trimEnd()}\n`);
          addLog("info", "Snippets", `Ran "${snippet.name}" on ${targetTab.title}`);
          setActiveTab(targetTab.id);
        }}
        onNavigate={(section) => {
          if (section === "sftp") {
            setActiveTab("__sftp__");
            return;
          }
          setNavSection(section);
          setActiveTab(null);
        }}
        onNewHost={openNewConnection}
        onOpenLocalTerminal={handleOpenLocalTerminal}
        onQuickConnect={(target) => {
          setQuickConnectError("");
          setQuickConnectTarget(target);
        }}
        onToggleTheme={toggleLightDark}
        onLockVault={handleLockVault}
      />
      <QuickConnectModal
        target={quickConnectTarget}
        busy={quickConnectBusy}
        error={quickConnectError}
        onClose={() => {
          if (quickConnectBusy) return;
          setQuickConnectTarget(null);
          setQuickConnectError("");
        }}
        onSubmit={async ({ host, port, username, password, keyId }) => {
          setQuickConnectBusy(true);
          setQuickConnectError("");
          try {
            const res = parseConnectResult(
              await QuickConnectSSH(host, port, username, password, keyId),
            );
            await closeOtherSessionsOnPhone(res.sessionId);
            setTabs((prev) =>
              addTab(prev, {
                id: res.sessionId,
                type: "ssh",
                homePath: res.homePath,
                connectionId: "",
                title: `${username}@${host}`,
              }),
            );
            addLog("info", "Quick Connect", `Connected to ${username}@${host}:${port}`);
            setQuickConnectTarget(null);
            setActiveTab(res.sessionId);
          } catch (err) {
            const msg = typeof err === "string" ? err : err?.message || t("app.unableToConnect");
            setQuickConnectError(msg);
            addLog("error", "Quick Connect", `Failed ${username}@${host}:${port}: ${msg}`);
          } finally {
            setQuickConnectBusy(false);
          }
        }}
      />
      <Modal
        open={folderModalOpen}
        onClose={() => {
          if (formBusy) return;
          setFolderModalOpen(false);
          setEditingFolder(null);
        }}
      >
        <FolderModal
          onBusyChange={setFormBusy}
          initialName={editingFolder?.name || ""}
          onSave={async (name) => {
            if (editingFolder) {
              await UpdateFolder(editingFolder.id, name);
            } else {
              await CreateFolder(name);
            }
            await reload();
            setFolderModalOpen(false);
            setEditingFolder(null);
          }}
        />
      </Modal>

      <Modal
        className="connection-dialog"
        open={connectionModalOpen}
        onClose={() => {
          if (formBusy) return;
          setConnectionModalOpen(false);
          setEditingConnection(null);
        }}
      >
        <ConnectionModal
          onBusyChange={setFormBusy}
          folders={folders}
          connections={connections}
          initialValue={editingConnection}
          onCancel={() => {
            setConnectionModalOpen(false);
            setEditingConnection(null);
          }}
          onSave={async (connection) => {
            if (editingConnection) {
              await UpdateConnection({
                ...connection,
                id: editingConnection.id,
              });
            } else {
              await CreateConnection(connection);
            }
            await reload();
            setConnectionModalOpen(false);
            setEditingConnection(null);
          }}
        />
      </Modal>

      <Modal
        open={assignFolderModalOpen}
        onClose={() => {
          if (formBusy) return;
          setAssignFolderModalOpen(false);
          setAssigningConnection(null);
        }}
      >
        <AssignFolderModal
          onBusyChange={setFormBusy}
          connection={assigningConnection}
          folders={folders}
          onSave={async (updated) => {
            await UpdateConnection(updated);
            await reload();
            setAssignFolderModalOpen(false);
            setAssigningConnection(null);
          }}
        />
      </Modal>

      <Modal
        open={!!deleteTarget}
        onClose={() => {
          if (!deleteBusy) {
            setDeleteTarget(null);
            setDeleteError("");
          }
        }}
      >
        <div>
          <div className="modal-header">
            <h2>{t("app.deleteConnection")}</h2>
            <p>{deleteTarget?.name}</p>
          </div>
          <div className="modal-body">
            <div className="ssh-error-box" style={{ borderColor: "var(--red)" }}>
              <div className="ssh-error-title" style={{ color: "var(--red)" }}>
                {t("app.cannotUndo")}
              </div>
              <p style={{ marginTop: 8, fontSize: 12, color: "var(--text-muted)" }}>
                {t("app.deleteConnectionDescription")}
              </p>
            </div>
            {deleteError && <div className="vault-error">{deleteError}</div>}
          </div>
          <div className="modal-footer">
            <button
              className="btn-secondary"
              disabled={deleteBusy}
              onClick={() => {
                setDeleteTarget(null);
                setDeleteError("");
              }}
            >
              {t("common.cancel")}
            </button>
            <button
              className="btn-primary"
              disabled={deleteBusy}
              onClick={confirmDeleteConnection}
            >
              {deleteBusy ? t("app.deleting") : t("common.delete")}
            </button>
          </div>
        </div>
      </Modal>
      <Modal
        open={!!deleteFolderTarget}
        onClose={() => {
          if (!deleteFolderBusy) {
            setDeleteFolderTarget(null);
            setDeleteFolderError("");
          }
        }}
      >
        <div>
          <div className="modal-header">
            <h2>{t("connection.deleteFolder")}</h2>
            <p>{deleteFolderTarget?.name}</p>
          </div>
          <div className="modal-body">
            <div className="ssh-error-box" style={{ borderColor: "var(--red)" }}>
              <div className="ssh-error-title" style={{ color: "var(--red)" }}>
                {t("app.cannotUndo")}
              </div>
            </div>
            {deleteFolderError && <div className="vault-error">{deleteFolderError}</div>}
          </div>
          <div className="modal-footer">
            <button
              className="btn-secondary"
              disabled={deleteFolderBusy}
              onClick={() => {
                setDeleteFolderTarget(null);
                setDeleteFolderError("");
              }}
            >
              {t("common.cancel")}
            </button>
            <button
              className="btn-primary"
              disabled={deleteFolderBusy}
              onClick={confirmDeleteFolder}
            >
              {deleteFolderBusy ? t("app.deleting") : t("common.delete")}
            </button>
          </div>
        </div>
      </Modal>
      <Modal open={!!connectionError} onClose={() => setConnectionError(null)}>
        <div>
          <div className="modal-header">
            <h2>{connectionError?.title || t("app.connectionFailed")}</h2>

            <p>{t(isDesktop(connectionError?.protocol) ? `connection.${connectionError.protocol}.error` : "app.unableEstablishSsh")}</p>
          </div>

          <div className="modal-body">
            <ResponseMessage {...responseError(connectionError?.message, t(isDesktop(connectionError?.protocol) ? `connection.${connectionError.protocol}.error` : "app.unableEstablishSsh"))} />
          </div>

          <div className="modal-footer">
            <button className="btn-primary" onClick={() => setConnectionError(null)}>
              OK
            </button>
          </div>
        </div>
      </Modal>
      <AlertModal
        open={!!alertModal}
        title={alertModal?.title}
        message={alertModal?.message}
        onClose={() => setAlertModal(null)}
      />
      {/* Settings modal */}
      <Modal
        className="settings-modal-shell"
        open={accountModalOpen}
        onClose={() => {
          setAccountModalOpen(false);
          refreshSecurityStatus();
        }}
      >
        <AccountModal
          onClose={() => {
            setAccountModalOpen(false);
            refreshSecurityStatus();
          }}
          onLock={handleLockVault}
        />
      </Modal>

      <Modal
        className="keyvault-modal-shell"
        open={keyVaultOpen}
        onClose={() => setKeyVaultOpen(false)}
      >
        {keyVaultOpen && <KeyVaultModal onClose={() => setKeyVaultOpen(false)} />}
      </Modal>

      {/* Host key verification modal */}
      <Modal open={!!hostKeyPrompt} onClose={() => {
        if (hostKeyPrompt) ApproveHostKey(hostKeyPrompt.channelKey, false);
        setHostKeyPrompt(null);
      }}>
        {hostKeyPrompt && (
          <div>
            <div className="modal-header">
              <h2>{t("app.unknownHostKey")}</h2>
              <p>{t("app.firstConnectionTo", { host: hostKeyPrompt.hostname, port: hostKeyPrompt.port })}</p>
            </div>
            <div className="modal-body">
              <div className="ssh-error-box" style={{ borderColor: "var(--yellow)" }}>
                <div className="ssh-error-title" style={{ color: "var(--yellow)" }}>
                  {t("app.verifyFingerprint")}
                </div>
                <div style={{ fontFamily: "monospace", fontSize: 12, marginTop: 8, wordBreak: "break-all" }}>
                  {hostKeyPrompt.fingerprint}
                </div>
                <p style={{ marginTop: 12, fontSize: 12, color: "var(--text-muted)" }}>
                  {t("app.trustHostHelp")}
                </p>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn-secondary" onClick={() => {
                ApproveHostKey(hostKeyPrompt.channelKey, false);
                setHostKeyPrompt(null);
              }}>{t("common.cancel")}</button>
              <button className="btn-primary" onClick={() => {
                ApproveHostKey(hostKeyPrompt.channelKey, true);
                setHostKeyPrompt(null);
              }}>{t("app.trustAndConnect")}</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!connectionChoice}
        onClose={() => setConnectionChoice(null)}
      >
        <div>
          <div className="modal-header">
            <h2>{t("app.connectionAlreadyActive")}</h2>

            <p>{t("app.chooseHowContinue")}</p>
          </div>

          <div className="modal-body">
            <div className="connection-choice-card">
              <strong>{connectionChoice?.connection?.name}</strong>

              <span>{t("app.serverAlreadyActive")}</span>
            </div>
          </div>

          <div className="modal-footer">
            <button
              className="btn-secondary"
              onClick={() => {
                recordRecentHost(connectionChoice.connection?.id);
                setActiveTab(connectionChoice.session.id);

                setConnectionChoice(null);
              }}
            >
              {t("app.goToSession")}
            </button>

            <button
              className="btn-primary"
              onClick={() => {
                const c = connectionChoice.connection;

                setConnectionChoice(null);

                handleOpenConnection(c, true, connectionChoice.protocol);
              }}
            >
              {t("app.openNew")}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!disconnectTarget} onClose={() => setDisconnectTarget(null)}>
        <div>
          <div className="modal-header">
            <h2>{t("mobile.disconnectTitle", { name: disconnectTarget?.title })}</h2>
            <p>{t("mobile.disconnectBody")}</p>
          </div>
          <div className="modal-footer">
            <button className="btn-secondary" onClick={() => setDisconnectTarget(null)}>
              {t("common.cancel")}
            </button>
            <button
              className="btn-primary"
              onClick={async () => {
                const tab = disconnectTarget;
                setDisconnectTarget(null);
                if (tab) await handleCloseTab(tab.id);
              }}
            >
              {t("mobile.disconnect")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default App;
