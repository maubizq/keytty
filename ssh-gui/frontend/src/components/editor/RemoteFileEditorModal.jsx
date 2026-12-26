import { useCallback, useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { registerEnvLanguage } from "./envLanguage";
import RemoteMarkdownPreview from "./RemoteMarkdownPreview";
import "./RemoteFileEditor.css";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Save, X } from "lucide-react";
import { getResolvedTheme } from "../../services/theme";

const getExtension = (path = "") => {
  return path.split(".").pop()?.toLowerCase();
};

const getLanguage = (path = "") => {
  const fileName = path.split(/[\\/]/).pop().toLowerCase();
  if (fileName.startsWith(".env.") || fileName === ".env") return "dotenv";
  const ext = getExtension(path);
  const map = {
    js: "javascript",
    jsx: "javascript",
    ts: "typescript",
    tsx: "typescript",
    json: "json",
    html: "html",
    css: "css",
    go: "go",
    py: "python",
    java: "java",
    sh: "shell",
    yaml: "yaml",
    yml: "yaml",
    md: "markdown",
    markdown: "markdown",
    sql: "sql",
    xml: "xml",
    env: "dotenv",
    log: "plaintext",
    txt: "plaintext",
  };
  return map[ext] || "plaintext";
};

const isImage = (path) => {
  const ext = getExtension(path);
  return ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"].includes(ext);
};

export default function RemoteFileEditorModal({
  open,
  sessionId,
  path,
  content,
  modified,
  onChange,
  onClose,
  onSave,
}) {
  const { t } = useTranslation();
  const image = isImage(path);
  const markdown = ["md", "markdown"].includes(getExtension(path));
  const [viewMode, setViewMode] = useState("split");
  const [saveStatus, setSaveStatus] = useState("idle");
  const [isDark, setIsDark] = useState(() => getResolvedTheme().mode === "dark");
  const saveContext = useRef({ saving: false });

  useEffect(() => {
    const sync = () => setIsDark(getResolvedTheme().mode === "dark");
    window.addEventListener("themechange", sync);
    return () => window.removeEventListener("themechange", sync);
  }, []);

  useEffect(() => {
    saveContext.current = { saving: false };
    setSaveStatus("idle");
    return () => { saveContext.current = { saving: false }; };
  }, [open, path, sessionId]);

  useEffect(() => {
    if (saveStatus !== "saved") return;
    const timer = setTimeout(() => setSaveStatus("idle"), 3000);
    return () => clearTimeout(timer);
  }, [saveStatus]);

  const handleSave = useCallback(async () => {
    const context = saveContext.current;
    if (!open || image || !modified || context.saving) return;
    context.saving = true;
    setSaveStatus("saving");
    try {
      await onSave();
      if (saveContext.current === context) setSaveStatus("saved");
    } catch {
      if (saveContext.current === context) setSaveStatus("error");
    } finally {
      context.saving = false;
    }
  }, [open, image, modified, onSave]);

  useEffect(() => {
    setViewMode("split");
  }, [open, path, sessionId]);

  useEffect(() => {
    if (!open) return;

    const handleKey = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) handleSave();
    };

    document.addEventListener("keydown", handleKey, true);
    return () => document.removeEventListener("keydown", handleKey, true);
  }, [open, handleSave, onClose]);

  if (!open) return null;
  const fileName = path?.split("/").pop();
  const language = getLanguage(path);
  const status = saveStatus === "saving" || saveStatus === "error"
    ? saveStatus
    : modified ? "unsaved" : saveStatus;
  const statusLabels = {
    saving: "files.savingChanges",
    saved: "files.changesSaved",
    unsaved: "files.unsavedChanges",
    error: "files.saveChangesFailed",
  };

  return createPortal(
    <div className="remote-editor-backdrop">
      <div className="remote-editor-window">
        <div className="remote-editor-header">
          <div className="remote-editor-title-wrap">
            <button type="button" className="remote-editor-back" onClick={onClose}>
              <ArrowLeft size={14} />
              <span>{t("sftp.tab")}</span>
            </button>
            <span className="remote-editor-sep">/</span>
            <div>
              <div className="remote-editor-title">
                <span>{fileName}</span>
                {modified && !image && (
                  <span className="remote-editor-modified-badge">Modified</span>
                )}
              </div>
              <div className="remote-editor-path">{path}</div>
            </div>
          </div>

          <div className="remote-editor-header-actions">
            {markdown && !image && (
              <div className="remote-editor-mode-group" role="group" aria-label="Editor view mode">
                {["code", "split", "preview"].map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={viewMode === mode}
                    className={`remote-editor-mode-btn${viewMode === mode ? " active" : ""}`}
                    onClick={() => setViewMode(mode)}
                  >
                    {mode === "code" ? "Code" : mode === "split" ? "Split" : t("files.preview")}
                  </button>
                ))}
              </div>
            )}

            {!image && (
              <span className="remote-editor-lang-badge">{language}</span>
            )}

            {!image && (
              <button
                type="button"
                className="btn-primary remote-editor-save-btn"
                disabled={!modified || saveStatus === "saving"}
                onClick={handleSave}
              >
                <Save size={13} />
                <span>{t("common.save")}</span>
              </button>
            )}

            <button
              type="button"
              className="remote-editor-close"
              aria-label={t("common.close")}
              onClick={onClose}
            >
              <X size={15} />
            </button>
          </div>
        </div>

        <div className={`remote-editor-body${markdown && viewMode === "split" && !image ? " is-split" : ""}`}>
          {image ? (
            <div className="remote-image-viewer">
              <img src={`data:image/*;base64,${content}`} alt={fileName} />
            </div>
          ) : markdown ? (
            <>
              {viewMode !== "preview" && (
                <div className="remote-editor-pane">
                  <div className="remote-editor-pane-bar">
                    <span>Editor · Monaco</span>
                    <span>UTF-8</span>
                  </div>
                  <div className="remote-editor-monaco">
                    <Editor
                      height="100%"
                      theme={isDark ? "vs-dark" : "light"}
                      language={language}
                      beforeMount={registerEnvLanguage}
                      value={content}
                      options={{
                        minimap: { enabled: false },
                        fontSize: 13.5,
                        fontFamily: '"Fira Code", "JetBrains Mono", Consolas, monospace',
                        automaticLayout: true,
                        scrollBeyondLastLine: false,
                        wordWrap: "on",
                        padding: { top: 12 },
                      }}
                      onChange={(v) => {
                        if (!saveContext.current.saving) setSaveStatus("idle");
                        onChange(v ?? "");
                      }}
                    />
                  </div>
                </div>
              )}
              {viewMode !== "code" && (
                <div className="remote-editor-pane remote-preview-pane">
                  <div className="remote-editor-pane-bar">
                    <span>Markdown Preview</span>
                    <span className="remote-preview-synced">Synced</span>
                  </div>
                  <RemoteMarkdownPreview content={content} path={path} sessionId={sessionId} />
                </div>
              )}
            </>
          ) : (
            <Editor
              height="100%"
              theme={isDark ? "vs-dark" : "light"}
              language={language}
              beforeMount={registerEnvLanguage}
              value={content}
              options={{
                minimap: { enabled: false },
                fontSize: 13.5,
                fontFamily: '"Fira Code", "JetBrains Mono", Consolas, monospace',
                automaticLayout: true,
                scrollBeyondLastLine: false,
                wordWrap: "on",
                padding: { top: 12 },
              }}
              onChange={(v) => {
                if (!saveContext.current.saving) setSaveStatus("idle");
                onChange(v ?? "");
              }}
            />
          )}
        </div>

        <div className="remote-editor-footer">
          {!image && (
            <span className="remote-editor-save-status" data-state={status} role="status" aria-live="polite">
              {statusLabels[status] ? t(statusLabels[status]) : ""}
            </span>
          )}
          <span className="remote-editor-shortcuts">Ctrl+S Save · Esc Close</span>
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
