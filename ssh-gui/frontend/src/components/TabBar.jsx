import { useEffect, useRef, useState } from "react";
import { Window } from "@wailsio/runtime";
import { connectionKey, defaultProtocol } from "./connections/connectionForm";
import ProtocolIcon from "./connections/ProtocolIcon";
import OSLogo from "./connections/OSLogo";
import { useTranslation } from "react-i18next";
import {
  ArrowLeftRight,
  KeyRound,
  Plus,
  RotateCw,
  Server,
  Terminal,
  X,
} from "lucide-react";

export default function TabBar({
  tabs,
  activeTab,
  navSection = "hosts",
  brandIcon,
  onSelect,
  onSelectHosts,
  onClose,
  onReconnect,
  onOpenLocalTerminal,
  onNewConnection,
  onOpenKeyVault,
  connections = [],
  onOpenConnection,
  connectingIds = {},
  leftSlot = null,
  rightSlot = null,
}) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 48, left: 16 });
  const addBtnRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    const onMouseDown = (e) => {
      if (menuRef.current?.contains(e.target) || addBtnRef.current?.contains(e.target)) {
        return;
      }
      close();
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
    };
  }, [menuOpen]);

  const actions = [
    onOpenLocalTerminal && {
      key: "local",
      icon: <Terminal size={14} />,
      label: t("hosts.localTerminal"),
      disabled: !!connectingIds["__local"],
      onClick: onOpenLocalTerminal,
    },
    onNewConnection && {
      key: "new-host",
      icon: <Server size={14} />,
      label: t("hosts.newHost"),
      onClick: onNewConnection,
    },
    onSelect && {
      key: "sftp",
      icon: <ArrowLeftRight size={14} />,
      label: t("sftp.tab"),
      onClick: () => onSelect("__sftp__"),
    },
    onOpenKeyVault && {
      key: "vault",
      icon: <KeyRound size={14} />,
      label: t("nav.keychain"),
      onClick: onOpenKeyVault,
    },
  ].filter(Boolean);

  const quickConnections = onOpenConnection ? connections.slice(0, 6) : [];
  const hasMenu = actions.length > 0 || quickConnections.length > 0;

  const toggleMenu = () => {
    if (!menuOpen && addBtnRef.current) {
      const rect = addBtnRef.current.getBoundingClientRect();
      setMenuPos({
        top: Math.round(rect.bottom + 6),
        left: Math.round(Math.max(8, Math.min(rect.left, window.innerWidth - 236))),
      });
    }
    setMenuOpen((prev) => !prev);
  };

  const runAction = (fn) => {
    setMenuOpen(false);
    fn();
  };

  const connMap = new Map(connections.map((c) => [c.id, c]));

  return (
    <header className="tabbar">
      {leftSlot}
      {brandIcon && (
        <button
          type="button"
          className="tabbar-brand"
          title={t("hosts.title")}
          onClick={() => (onSelectHosts ? onSelectHosts() : onSelect(null))}
        >
          <img src={brandIcon} alt="keytty" draggable={false} />
          <span className="tabbar-brand-name">keytty</span>
        </button>
      )}
      <div
        className="tabbar-tabs"
        onDoubleClick={(e) => {
          if (e.target === e.currentTarget) {
            Window.ToggleMaximise();
          }
        }}
      >
        <button
          type="button"
          className={`tab tab-home${activeTab === null && navSection === "hosts" ? " active" : ""}`}
          onClick={() => (onSelectHosts ? onSelectHosts() : onSelect(null))}
        >
          <Server size={13} />
          <span>{t("hosts.title")}</span>
        </button>
        <button
          type="button"
          className={`tab tab-home${activeTab === "__sftp__" ? " active" : ""}`}
          onClick={() => onSelect("__sftp__")}
        >
          <ArrowLeftRight size={13} />
          <span>{t("sftp.tab")}</span>
        </button>
        {tabs.length > 0 && <span className="tabbar-divider" aria-hidden="true" />}
        {tabs.map((tab) => {
          const conn = tab.connectionId ? connMap.get(tab.connectionId) : null;
          const isDesk = ["vnc", "novnc", "rdp"].includes(tab.type);
          return (
            <div
              key={tab.id}
              className={
                "tab tab-session" +
                (activeTab === tab.id ? " active" : "") +
                (tab.disconnected ? " disconnected" : "")
              }
              onClick={() => onSelect(tab.id)}
            >
              {conn?.detectedOs && !isDesk ? (
                <OSLogo os={conn.detectedOs} size={14} />
              ) : (
                <ProtocolIcon protocol={isDesk ? tab.type : "ssh"} />
              )}
              {tab.disconnected ? (
                <span className="tab-disconnect-dot" />
              ) : (
                <span className="tab-live-dot" />
              )}
              <span className="tab-title" style={tab.color ? { color: tab.color } : undefined}>
                {tab.title}
              </span>
              {tab.disconnected && tab.connectionId && onReconnect && (
                <button
                  type="button"
                  className="tab-reconnect"
                  title={t("tabs.reconnect")}
                  disabled={!!connectingIds[connectionKey(tab.connectionId, tab.type || "ssh")]}
                  onClick={(e) => {
                    e.stopPropagation();
                    onReconnect(tab);
                  }}
                >
                  <RotateCw size={11} />
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  className="tab-close"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose(tab.id);
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          );
        })}
        {hasMenu && (
          <button
            ref={addBtnRef}
            type="button"
            className={`tab-add${menuOpen ? " open" : ""}`}
            title={t("tabs.newTabMenu")}
            aria-label={t("tabs.newTabMenu")}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={toggleMenu}
          >
            <Plus size={14} />
          </button>
        )}
      </div>

      {menuOpen && (
        <div
          ref={menuRef}
          className="tab-add-menu"
          role="menu"
          style={{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }}
        >
          {actions.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              className="tab-add-item"
              disabled={item.disabled}
              onClick={() => runAction(item.onClick)}
            >
              {item.icon}
              <span className="tab-add-item-label">{item.label}</span>
            </button>
          ))}
          {quickConnections.length > 0 && (
            <>
              <div className="tab-add-divider" />
              <div className="tab-add-section">{t("tabs.quickConnect")}</div>
              {quickConnections.map((conn) => (
                <button
                  key={conn.id}
                  type="button"
                  role="menuitem"
                  className="tab-add-item"
                  onClick={() => runAction(() => onOpenConnection(conn))}
                >
                  <ProtocolIcon protocol={conn.protocol || defaultProtocol(conn)} />
                  <span className="tab-add-item-label">{conn.name}</span>
                  {conn.host && <span className="tab-add-item-host">{conn.host}</span>}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {rightSlot && <div className="tabbar-right">{rightSlot}</div>}
    </header>
  );
}
