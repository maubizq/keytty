import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Code2,
  KeyRound,
  Lock,
  Moon,
  Network,
  Plus,
  ScrollText,
  Server,
  Settings,
  ShieldCheck,
  Sun,
  Terminal,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import OSLogo from "./connections/OSLogo";

function parseQuickSSH(raw) {
  const cleaned = raw.trim().replace(/^ssh\s+/i, "").trim();
  const match = cleaned.match(/^([A-Za-z0-9._-]+)@([^\s:]+)(?::(\d+))?$/);
  if (!match) return null;
  const port = match[3] ? Number(match[3]) : 22;
  if (!port || port < 1 || port > 65535) return null;
  return { username: match[1], host: match[2], port };
}

export default function CommandPalette({
  open,
  onClose,
  connections = [],
  folders = [],
  snippets = [],
  tabs = [],
  lockEnabled = false,
  isDark = true,
  onOpenConnection,
  onOpenSFTP,
  onRunSnippet,
  onNavigate,
  onNewHost,
  onOpenLocalTerminal,
  onQuickConnect,
  onToggleTheme,
  onLockVault,
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setActiveIndex(0);
      return;
    }
    const id = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  const folderMap = useMemo(() => {
    const map = new Map();
    folders.forEach((f) => map.set(f.id, f.name));
    return map;
  }, [folders]);

  const activeTerminalTab = useMemo(
    () => tabs.find((tab) => (tab.type === "ssh" || tab.type === "local") && !tab.disconnected) || null,
    [tabs],
  );

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [];

    const quickTarget = parseQuickSSH(query);
    if (quickTarget) {
      list.push({
        id: "quick-ssh-direct",
        group: "Quick Connect",
        title: `Connect to ${quickTarget.username}@${quickTarget.host}`,
        subtitle: `Port ${quickTarget.port} · Direct SSH`,
        badge: "SSH",
        icon: <Terminal size={16} />,
        run: () => onQuickConnect?.(quickTarget),
      });
    }

    connections
      .filter((c) => {
        if (!q) return true;
        const folderName = folderMap.get(c.folderId) || "";
        return (
          c.name?.toLowerCase().includes(q) ||
          c.host?.toLowerCase().includes(q) ||
          c.username?.toLowerCase().includes(q) ||
          folderName.toLowerCase().includes(q)
        );
      })
      .slice(0, q ? 8 : 4)
      .forEach((c) => {
        const folderName = folderMap.get(c.folderId) || t("app.ungrouped");
        list.push({
          id: `host-${c.id}`,
          group: "Connect to Host",
          title: c.name,
          subtitle: `${c.username ? `${c.username}@` : ""}${c.host}:${c.port || 22} · ${folderName}`,
          badge: (c.protocol || "ssh").toUpperCase(),
          icon: <OSLogo os={c.detectedOs || ""} size={18} />,
          run: () => onOpenConnection?.(c),
        });
      });

    if (q) {
      connections
        .filter((c) => c.sshEnabled !== false && (c.name?.toLowerCase().includes(q) || c.host?.toLowerCase().includes(q)))
        .slice(0, 2)
        .forEach((c) => {
          list.push({
            id: `sftp-${c.id}`,
            group: "Connect to Host",
            title: `Open SFTP on ${c.name}`,
            subtitle: `${c.username ? `${c.username}@` : ""}${c.host}`,
            badge: "SFTP",
            icon: <ArrowLeftRight size={15} />,
            run: () => onOpenSFTP?.(c),
          });
        });
    }

    snippets
      .filter((s) => !q || s.name?.toLowerCase().includes(q) || s.command?.toLowerCase().includes(q))
      .slice(0, q ? 5 : 2)
      .forEach((s) => {
        list.push({
          id: `snippet-${s.id}`,
          group: "Snippets",
          title: s.name,
          subtitle: s.command,
          badge: activeTerminalTab ? `Run on ${activeTerminalTab.title}` : s.category || "Snippet",
          icon: <Code2 size={15} />,
          run: () => {
            if (activeTerminalTab && onRunSnippet) {
              onRunSnippet(s, activeTerminalTab);
            } else {
              onNavigate?.("snippets");
            }
          },
        });
      });

    const actions = [
      {
        id: "act-new-host",
        group: "Actions",
        title: t("hosts.newHost"),
        subtitle: "Configure SSH, RDP, or VNC host",
        shortcut: "Ctrl+N",
        icon: <Plus size={15} />,
        run: () => onNewHost?.(),
      },
      {
        id: "act-local-term",
        group: "Actions",
        title: t("hosts.localTerminal"),
        subtitle: "Open a local shell tab",
        icon: <Terminal size={15} />,
        run: () => onOpenLocalTerminal?.(),
      },
      {
        id: "nav-hosts",
        group: "Navigation",
        title: t("hosts.title"),
        subtitle: "Hosts inventory & quick connect",
        icon: <Server size={15} />,
        run: () => onNavigate?.("hosts"),
      },
      {
        id: "nav-sftp",
        group: "Navigation",
        title: t("sftp.tab"),
        subtitle: "Dual-pane local and remote file transfer",
        icon: <ArrowLeftRight size={15} />,
        run: () => onNavigate?.("sftp"),
      },
      {
        id: "nav-keychain",
        group: "Navigation",
        title: t("nav.keychain"),
        subtitle: "SSH keys, .ppk import & Pageant agent",
        icon: <KeyRound size={15} />,
        run: () => onNavigate?.("keychain"),
      },
      {
        id: "nav-tunnels",
        group: "Navigation",
        title: t("nav.portForwarding"),
        subtitle: "SSH local port forwarding rules",
        icon: <Network size={15} />,
        run: () => onNavigate?.("port-forwarding"),
      },
      {
        id: "nav-snippets",
        group: "Navigation",
        title: t("nav.snippets"),
        subtitle: "Reusable shell commands library",
        icon: <Code2 size={15} />,
        run: () => onNavigate?.("snippets"),
      },
      {
        id: "nav-known-hosts",
        group: "Navigation",
        title: t("nav.knownHosts"),
        subtitle: "Trusted SSH host key fingerprints",
        icon: <ShieldCheck size={15} />,
        run: () => onNavigate?.("known-hosts"),
      },
      {
        id: "nav-logs",
        group: "Navigation",
        title: t("nav.logs"),
        subtitle: "Session logs & connection history",
        icon: <ScrollText size={15} />,
        run: () => onNavigate?.("logs"),
      },
      {
        id: "nav-settings",
        group: "Actions",
        title: t("settings.title"),
        subtitle: "Appearance, terminal schemes & security",
        shortcut: "Ctrl+,",
        icon: <Settings size={15} />,
        run: () => onNavigate?.("settings"),
      },
      {
        id: "act-theme",
        group: "Actions",
        title: isDark ? "Switch to Light mode" : "Switch to Dark mode",
        subtitle: "Toggle workspace theme polarity",
        icon: isDark ? <Sun size={15} /> : <Moon size={15} />,
        run: () => onToggleTheme?.(),
      },
      lockEnabled && {
        id: "act-lock",
        group: "Actions",
        title: "Lock Local Vault",
        subtitle: "Clear encryption keys from memory",
        shortcut: "Ctrl+Shift+L",
        icon: <Lock size={15} />,
        run: () => onLockVault?.(),
      },
    ]
      .filter(Boolean)
      .filter(
        (item) =>
          !q ||
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q),
      );

    list.push(...actions);
    return list;
  }, [
    query,
    connections,
    folderMap,
    snippets,
    activeTerminalTab,
    lockEnabled,
    isDark,
    t,
    onQuickConnect,
    onOpenConnection,
    onOpenSFTP,
    onRunSnippet,
    onNavigate,
    onNewHost,
    onOpenLocalTerminal,
    onToggleTheme,
    onLockVault,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  if (!open) return null;

  const execute = (item) => {
    if (!item) return;
    onClose();
    item.run?.();
  };

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      execute(items[activeIndex]);
    }
  };

  const grouped = [];
  const seenGroup = new Map();
  items.forEach((item, index) => {
    let bucket = seenGroup.get(item.group);
    if (!bucket) {
      bucket = { name: item.group, entries: [] };
      seenGroup.set(item.group, bucket);
      grouped.push(bucket);
    }
    bucket.entries.push({ item, index });
  });

  return (
    <div
      className="palette-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="palette-card"
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        onKeyDown={handleKeyDown}
      >
        <div className="palette-input-row">
          <Terminal size={17} className="palette-input-icon" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            className="palette-input"
            aria-label="Search hosts, snippets, or commands"
            placeholder="Type a host, ssh user@host, snippet, or command..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="palette-kbd">Esc</kbd>
        </div>

        <div className="palette-results">
          {grouped.length === 0 ? (
            <div className="palette-empty">No matching hosts, snippets, or commands.</div>
          ) : (
            grouped.map((group) => (
              <div key={group.name} className="palette-group">
                <div className="palette-group-title">{group.name}</div>
                {group.entries.map(({ item, index }) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`palette-item${index === activeIndex ? " active" : ""}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => execute(item)}
                  >
                    <span className="palette-item-icon">{item.icon}</span>
                    <span className="palette-item-text">
                      <span className="palette-item-title">{item.title}</span>
                      {item.subtitle && (
                        <span className="palette-item-sub">{item.subtitle}</span>
                      )}
                    </span>
                    {item.badge && <span className="palette-item-badge">{item.badge}</span>}
                    {item.shortcut && <kbd className="palette-kbd">{item.shortcut}</kbd>}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>

        <div className="palette-footer">
          <div className="palette-footer-hints">
            <span>↑↓ Navigate</span>
            <span>↵ Run</span>
            <span>Esc Close</span>
          </div>
          <span className="palette-footer-tip">Tip: type ssh user@host to quick connect</span>
        </div>
      </section>
    </div>
  );
}
