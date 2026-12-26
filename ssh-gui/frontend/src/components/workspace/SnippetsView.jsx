import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  Code2,
  Copy,
  FileUp,
  GripVertical,
  Pencil,
  Play,
  Plus,
  Search,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import {
  CreateSnippet,
  DeleteSnippet,
  GetSnippets,
  UpdateSnippet,
} from "../../../bindings/ssh-gui/app";

const ORDER_KEY = "keytty-snippet-order";

const STARTER_SNIPPETS = [
  { name: "Disk Usage", category: "System", command: "df -h" },
  { name: "Docker Containers", category: "Docker", command: "docker ps --format \"table {{.Names}}\\t{{.Status}}\\t{{.Ports}}\"" },
  { name: "Failed Services", category: "Systemd", command: "systemctl --failed" },
];

function readOrder() {
  try {
    const raw = localStorage.getItem(ORDER_KEY);
    return Array.isArray(JSON.parse(raw)) ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function SnippetsView({
  terminalTabs = [],
  activeTerminalTab = null,
  onRunSnippet,
  onLog,
}) {
  const { t } = useTranslation();
  const [snippets, setSnippets] = useState([]);
  const [order, setOrder] = useState(readOrder);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [copiedId, setCopiedId] = useState("");
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: "", category: "", command: "" });
  const [fileDropActive, setFileDropActive] = useState(false);
  const [dragSnippetId, setDragSnippetId] = useState("");
  const [overSnippetId, setOverSnippetId] = useState("");
  const [overTermId, setOverTermId] = useState("");

  const loadSnippets = useCallback(async () => {
    try {
      const list = (await GetSnippets()) || [];
      setSnippets(list);
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to load snippets");
    }
  }, []);

  useEffect(() => {
    loadSnippets();
  }, [loadSnippets]);

  const categories = useMemo(() => {
    const set = new Set(snippets.map((s) => (s.category || "").trim()).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [snippets]);

  const orderedSnippets = useMemo(() => {
    const rank = new Map(order.map((id, idx) => [id, idx]));
    return [...snippets].sort((a, b) => {
      const ra = rank.has(a.id) ? rank.get(a.id) : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.id) ? rank.get(b.id) : Number.MAX_SAFE_INTEGER;
      return ra - rb;
    });
  }, [snippets, order]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orderedSnippets.filter((s) => {
      if (categoryFilter !== "all" && (s.category || "").trim() !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return [s.name, s.command, s.category].some((v) =>
        String(v || "").toLowerCase().includes(q),
      );
    });
  }, [orderedSnippets, search, categoryFilter]);

  const openCreate = (preset = null) => {
    setEditing(null);
    setForm({
      name: preset?.name || "",
      category: preset?.category || "",
      command: preset?.command || "",
    });
    setFormOpen(true);
    setError("");
  };

  const openEdit = (snippet) => {
    setEditing(snippet);
    setForm({
      name: snippet.name || "",
      category: snippet.category || "",
      command: snippet.command || "",
    });
    setFormOpen(true);
    setError("");
  };

  const handleFileDrop = async (e) => {
    setFileDropActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    try {
      const content = await file.text();
      openCreate({
        name: file.name.replace(/\.(sh|bash|zsh|txt)$/i, ""),
        category: "Script",
        command: content.trim(),
      });
    } catch {
      setError("Could not read dropped file");
    }
  };

  const handleSnippetReorderDrop = (targetId) => {
    if (!dragSnippetId || dragSnippetId === targetId) {
      setDragSnippetId("");
      setOverSnippetId("");
      return;
    }
    const ids = orderedSnippets.map((s) => s.id);
    const fromIdx = ids.indexOf(dragSnippetId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(toIdx, 0, ids.splice(fromIdx, 1)[0]);
    setOrder(ids);
    try {
      localStorage.setItem(ORDER_KEY, JSON.stringify(ids));
    } catch {}
    setDragSnippetId("");
    setOverSnippetId("");
  };

  const handleDropOnTerminal = (e, tab) => {
    e.preventDefault();
    setOverTermId("");
    const id = e.dataTransfer.getData("application/x-keytty-snippet") || dragSnippetId;
    const target = snippets.find((s) => s.id === id);
    if (target) {
      onRunSnippet?.(target, tab);
    }
    setDragSnippetId("");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    try {
      if (editing) {
        await UpdateSnippet(editing.id, form.name, form.command, form.category);
        onLog?.("info", "Snippets", `Updated snippet "${form.name}"`);
      } else {
        await CreateSnippet(form.name, form.command, form.category);
        onLog?.("info", "Snippets", `Created snippet "${form.name}"`);
      }
      setFormOpen(false);
      await loadSnippets();
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to save snippet");
    }
  };

  const handleDelete = async (snippet) => {
    setError("");
    try {
      await DeleteSnippet(snippet.id);
      onLog?.("info", "Snippets", `Deleted snippet "${snippet.name}"`);
      await loadSnippets();
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to delete snippet");
    }
  };

  const handleCopy = async (snippet) => {
    try {
      await navigator.clipboard.writeText(snippet.command || "");
      setCopiedId(snippet.id);
      setTimeout(() => setCopiedId((id) => (id === snippet.id ? "" : id)), 1500);
    } catch {}
  };

  return (
    <div
      className={`workspace-page${fileDropActive ? " is-file-drop" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) {
          e.preventDefault();
          setFileDropActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setFileDropActive(false);
        }
      }}
      onDrop={handleFileDrop}
    >
      <div className="workspace-header">
        <div className="workspace-title-group">
          <Code2 size={18} />
          <h1>{t("nav.snippets")}</h1>
          <span className="hosts-count">{snippets.length}</span>
        </div>
        <div className="hosts-search workspace-search">
          <Search size={14} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("snippets.searchPlaceholder")}
          />
        </div>
        <button type="button" className="hosts-btn-primary" onClick={() => openCreate()}>
          <Plus size={14} />
          <span>{t("snippets.newSnippet")}</span>
        </button>
      </div>

      {terminalTabs.length > 0 && (
        <div className="workspace-dropzone">
          <div className="workspace-dropzone-head">
            <span className="workspace-dropzone-hint">{t("snippets.dragToRunHint")}</span>
          </div>
          <div className="workspace-drag-chips">
            {terminalTabs.map((tab) => (
              <div
                key={tab.id}
                className={`workspace-drop-target${overTermId === tab.id ? " is-over" : ""}`}
                onDragOver={(e) => {
                  if (dragSnippetId || e.dataTransfer.types.includes("application/x-keytty-snippet")) {
                    e.preventDefault();
                    setOverTermId(tab.id);
                  }
                }}
                onDragLeave={() => setOverTermId("")}
                onDrop={(e) => handleDropOnTerminal(e, tab)}
              >
                <Terminal size={12} />
                <span>{tab.title}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {categories.length > 0 && (
        <div className="hosts-groups">
          <button
            type="button"
            className={`hosts-group-chip${categoryFilter === "all" ? " active" : ""}`}
            onClick={() => setCategoryFilter("all")}
          >
            {t("hosts.allGroups")}
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`hosts-group-chip${categoryFilter === cat ? " active" : ""}`}
              onClick={() => setCategoryFilter(cat)}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {error && <div className="workspace-error">{error}</div>}

      {formOpen && (
        <form className="workspace-form-card" onSubmit={handleSave}>
          <div className="workspace-form-head">
            <strong>{editing ? t("snippets.editSnippet") : t("snippets.newSnippet")}</strong>
            <button type="button" className="host-icon-btn" onClick={() => setFormOpen(false)}>
              <X size={14} />
            </button>
          </div>
          <div className="workspace-form-grid">
            <label>
              <span>{t("snippets.name")}</span>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Docker stats"
                required
              />
            </label>
            <label>
              <span>{t("snippets.category")}</span>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                placeholder="e.g. Docker"
              />
            </label>
          </div>
          <label className="workspace-form-full">
            <span>{t("snippets.command")}</span>
            <textarea
              rows={3}
              value={form.command}
              onChange={(e) => setForm((p) => ({ ...p, command: e.target.value }))}
              placeholder="docker ps -a"
              required
            />
          </label>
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
        {filtered.length === 0 ? (
          <div className={`workspace-empty-card${fileDropActive ? " is-over" : ""}`}>
            <div className="workspace-empty-badge">
              {fileDropActive ? <FileUp size={24} /> : <Code2 size={24} />}
            </div>
            <strong>{t("snippets.emptyTitle")}</strong>
            <p>{t("snippets.emptySubtitle")}</p>
            <p className="workspace-empty-hint">{t("snippets.dropFileHint")}</p>
            <div className="workspace-empty-actions">
              <button type="button" className="hosts-btn-primary" onClick={() => openCreate()}>
                <Plus size={14} />
                <span>{t("snippets.newSnippet")}</span>
              </button>
            </div>
            <div className="workspace-preset-row">
              {STARTER_SNIPPETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  className="workspace-preset-chip"
                  onClick={() => openCreate(preset)}
                >
                  + {preset.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          filtered.map((snippet) => (
            <div
              key={snippet.id}
              draggable
              onDragStart={(e) => {
                setDragSnippetId(snippet.id);
                e.dataTransfer.setData("application/x-keytty-snippet", snippet.id);
                e.dataTransfer.effectAllowed = "copyMove";
              }}
              onDragEnd={() => {
                setDragSnippetId("");
                setOverSnippetId("");
                setOverTermId("");
              }}
              onDragOver={(e) => {
                if (!dragSnippetId) return;
                e.preventDefault();
                setOverSnippetId(snippet.id);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleSnippetReorderDrop(snippet.id);
              }}
              className={`workspace-row${overSnippetId === snippet.id ? " is-drag-over" : ""}`}
            >
              <span className="workspace-drag-handle" aria-hidden="true">
                <GripVertical size={14} />
              </span>
              <div className="workspace-row-main">
                <div className="workspace-row-title">
                  <strong>{snippet.name}</strong>
                  {snippet.category && (
                    <span className="workspace-status-pill">{snippet.category}</span>
                  )}
                </div>
                <pre className="workspace-code-preview">{snippet.command}</pre>
              </div>
              <div className="workspace-row-actions">
                <button
                  type="button"
                  className="hosts-btn-secondary"
                  disabled={!activeTerminalTab}
                  title={
                    activeTerminalTab
                      ? t("snippets.runIn", { target: activeTerminalTab.title })
                      : t("snippets.noActiveTerminal")
                  }
                  onClick={() => onRunSnippet?.(snippet, activeTerminalTab)}
                >
                  <Play size={12} />
                  <span>{t("snippets.run")}</span>
                </button>
                <button
                  type="button"
                  className="host-icon-btn"
                  title={t("app.copy")}
                  onClick={() => handleCopy(snippet)}
                >
                  {copiedId === snippet.id ? <Check size={13} /> : <Copy size={13} />}
                </button>
                <button
                  type="button"
                  className="host-icon-btn"
                  title={t("common.edit")}
                  onClick={() => openEdit(snippet)}
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  className="host-icon-btn danger"
                  title={t("common.delete")}
                  onClick={() => handleDelete(snippet)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
