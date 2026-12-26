import { isPhone } from "../../platform";
import { useState } from "react";
import { ArrowLeftRight, Trash2, Pencil, Network, Lock, X, ExternalLink } from "lucide-react";
import { hasSSH, protocols as accessProtocols, hasAccess, defaultProtocol } from "./connectionForm";
import ProtocolIcon from "./ProtocolIcon";
import ContextMenu from "./ContextMenu";
import { useTranslation } from "react-i18next";

function buildViaSubmenu(connection, connections, folders, onConnectVia) {
  const others = connections.filter(c => c.id !== connection.id && hasSSH(c));
  if (others.length === 0) return null;

  const items = [];
  const inFolder = [];

  folders.forEach(folder => {
    const fc = others.filter(c => c.folderId === folder.id);
    if (fc.length === 0) return;
    inFolder.push(...fc.map(c => c.id));
    items.push({ header: true, label: folder.name });
    fc.forEach(c => {
      items.push({
        label: c.name,
        icon: <span style={{ color: c.color || "inherit", fontSize: 9 }}>●</span>,
        onClick: () => onConnectVia(connection, c),
      });
    });
  });

  const ungrouped = others.filter(c => !c.folderId && !inFolder.includes(c.id));
  if (ungrouped.length > 0) {
    if (items.length > 0) items.push({ divider: true });
    ungrouped.forEach(c => {
      items.push({
        label: c.name,
        icon: <span style={{ color: c.color || "inherit", fontSize: 9 }}>●</span>,
        onClick: () => onConnectVia(connection, c),
      });
    });
  }

  return items;
}

export default function ConnectionNode({
  connection,
  connecting = false,
  connectingProtocols = {},
  connections = [],
  folders = [],
  onOpen,
  onCancelConnect,
  onEdit,
  onDelete,
  onConnectVia,
  onOpenSFTP,
}) {
  const { t } = useTranslation();
  const [ctx, setCtx] = useState(null);

  const sshEnabled = hasSSH(connection);
  const protocols = accessProtocols.filter(protocol => hasAccess(connection, protocol));
  const revoked = !!connection.shareRevoked;

  const connect = (e) => {
    e?.stopPropagation();
    if (!connecting && !revoked) onOpen(connection);
  };

  const handleContextMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setCtx({ x: e.clientX, y: e.clientY });
  };

  const viaSubmenu = onConnectVia && sshEnabled ? buildViaSubmenu(connection, connections, folders, onConnectVia) : null;

  const menuItems = [
    ...protocols.map(protocol => ({ icon: <ProtocolIcon protocol={protocol} />, label: t("connection.access.open", { protocol: protocol.toUpperCase() }), disabled: revoked || connectingProtocols[protocol], onClick: () => onOpen(connection, false, protocol) })),
    {
      icon: <ExternalLink size={13} />,
      label: t("connection.newSession"),
      disabled: revoked,
      onClick: () => !connecting && !revoked && onOpen(connection, true),
    },
    ...(sshEnabled && onOpenSFTP ? [{
      icon: <ArrowLeftRight size={13} />,
      label: t("sftp.tab"),
      disabled: revoked,
      onClick: () => onOpenSFTP(connection),
    }] : []),
    ...(onConnectVia && viaSubmenu && viaSubmenu.length > 0 ? [
      { divider: true },
      {
        icon: <Network size={13} />,
        label: t("connection.connectVia"),
        submenu: viaSubmenu,
      },
    ] : []),
    { divider: true },
    {
      icon: <Pencil size={13} />,
      label: t("common.edit"),
      onClick: () => onEdit(connection),
    },
    { divider: true },
    {
      icon: <Trash2 size={13} />,
      label: t("common.delete"),
      danger: true,
      onClick: () => onDelete(connection),
    },
  ];

  return (
    <div
      className={`drawer-conn-item${revoked ? " conn-revoked" : ""}`}
      onDoubleClick={connect}
      onClick={isPhone() ? connect : undefined}
      onContextMenu={handleContextMenu}
      style={{ "--connection-color": connection.color }}
    >
      <div className="conn-status">
        {connecting
          ? <span className="conn-loader" />
          : <>
              <span className={`conn-dot ${connection.online > 0 ? "online" : "offline"}`} />
              {connection.online > 1 && <span className="conn-count">{connection.online}</span>}
            </>
        }
      </div>

      <div className="conn-info">
        <div className="conn-name" style={{ color: connection.color }}>
          {protocols.map(protocol => <ProtocolIcon key={protocol} protocol={protocol} />)} {connection.name}
          {connection.passwordPending && (
            <button
              type="button"
              className="conn-pending-badge"
              title={t("connection.passwordPending")}
              onClick={(e) => {
                e.stopPropagation();
                onUnlockPending?.(connection);
              }}
            >
              <Lock size={11} />
            </button>
          )}
          {revoked && (
            <span
              className="conn-revoked-badge"
              title={t("connection.shareRevoked")}
            >
              <Lock size={11} />
            </span>
          )}
        </div>
        <div className="conn-host">
          {!sshEnabled ? (defaultProtocol(connection) === "novnc" ? connection.vnc?.websocket?.url : `${connection.host}:${connection[defaultProtocol(connection)]?.port}`) : `${connection.username}@${connection.host}`}
        </div>
      </div>

      <div className={`conn-actions ${connecting ? "connecting" : ""}`}>
        {protocols.map(protocol => (
          <button key={protocol} type="button" className={`conn-action-btn${connectingProtocols[protocol] ? " cancel" : ""}`}
            title={connectingProtocols[protocol] ? t("connection.cancelConnect") : t("connection.access.open", { protocol: protocol.toUpperCase() })}
            disabled={revoked} onClick={event => {
              event.stopPropagation();
              if (connectingProtocols[protocol]) onCancelConnect?.(connection, protocol);
              else onOpen(connection, false, protocol);
            }}>
            {connectingProtocols[protocol] ? <X size={13} /> : <ProtocolIcon protocol={protocol} />}
          </button>
        ))}

        <button
          className="conn-action-btn"
          title={t("common.edit")}
          disabled={connecting}
          onClick={(e) => { e.stopPropagation(); onEdit(connection); }}
        >
          <Pencil size={13} />
        </button>

        <button
          className="conn-action-btn delete"
          title={t("common.delete")}
          disabled={connecting}
          onClick={(e) => {
            e.stopPropagation();
            onDelete(connection);
          }}
        >
          <Trash2 size={13} />
        </button>
      </div>

      {ctx && (
        <ContextMenu
          x={ctx.x}
          y={ctx.y}
          items={menuItems}
          onClose={() => setCtx(null)}
        />
      )}
    </div>
  );
}
