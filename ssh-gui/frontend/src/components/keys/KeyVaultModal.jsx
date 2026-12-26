import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Events } from "@wailsio/runtime";
import {
  Check,
  Copy,
  FileInput,
  KeyRound,
  Play,
  Plus,
  Search,
  Square,
  Trash2,
  X,
} from "lucide-react";
import KeyttySelect from "../common/KeyttySelect";
import {
  DeleteSSHKey,
  GenerateSSHKey,
  GetAgentStatus,
  GetSSHKeys,
  ImportSSHKeyContent,
  ImportSSHKeyFile,
  LoadKeyToAgent,
  UnloadAllAgentKeys,
  UnloadKeyFromAgent,
} from "../../../bindings/ssh-gui/app";

export default function KeyVaultModal({ inline = false, onClose }) {
  const { t } = useTranslation();
  const [tab, setTab] = useState("list");
  const [keys, setKeys] = useState([]);
  const [agentStatus, setAgentStatus] = useState(null);
  const [selectedKeyId, setSelectedKeyId] = useState("");
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [copiedId, setCopiedId] = useState("");

  const [importName, setImportName] = useState("");
  const [importPassphrase, setImportPassphrase] = useState("");
  const [importContent, setImportContent] = useState("");
  const [needPassphrase, setNeedPassphrase] = useState(false);

  const [genName, setGenName] = useState("");
  const [genType, setGenType] = useState("ed25519");
  const [genComment, setGenComment] = useState("");

  const loadKeys = async () => {
    try {
      const list = await GetSSHKeys();
      setKeys(list || []);
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to load SSH keys");
    }
  };

  const loadAgentStatus = async () => {
    try {
      const status = await GetAgentStatus();
      setAgentStatus(status);
    } catch (_) {}
  };

  useEffect(() => {
    loadKeys();
    loadAgentStatus();
    const unsub = Events.On("agent-changed", (event) => {
      if (event?.data) setAgentStatus(event.data);
      else loadAgentStatus();
    });
    return () => unsub();
  }, []);

  const loadedSet = useMemo(
    () => new Set((agentStatus?.loadedKeys || []).map((k) => k.keyId)),
    [agentStatus],
  );

  const filteredKeys = useMemo(() => {
    const q = search.trim().toLowerCase();
    return keys.filter((k) => {
      if (filterMode === "loaded" && !loadedSet.has(k.id)) return false;
      if (filterMode === "ed25519" && !String(k.algorithm || "").toLowerCase().includes("ed25519")) return false;
      if (filterMode === "rsa" && !String(k.algorithm || "").toLowerCase().includes("rsa")) return false;
      if (!q) return true;
      return [k.name, k.algorithm, k.fingerprint, k.sourceFormat].some((v) =>
        String(v || "").toLowerCase().includes(q),
      );
    });
  }, [keys, loadedSet, filterMode, search]);

  const selectedKey = useMemo(() => {
    if (selectedKeyId) {
      const match = keys.find((k) => k.id === selectedKeyId);
      if (match) return match;
    }
    return filteredKeys[0] || keys[0] || null;
  }, [keys, filteredKeys, selectedKeyId]);

  const runAgentAction = async (fn) => {
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      await fn();
      await loadAgentStatus();
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Agent operation failed");
    } finally {
      setBusy(false);
    }
  };

  const handleBrowseFile = async () => {
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      await ImportSSHKeyFile(importName, needPassphrase ? importPassphrase : "");
      setImportName("");
      setImportPassphrase("");
      setImportContent("");
      setNeedPassphrase(false);
      await loadKeys();
      setSuccess(t("keys.importedMsg"));
      setTab("list");
    } catch (err) {
      const msg = typeof err === "string" ? err : err?.message || "";
      if (/passphrase|encrypted/i.test(msg)) setNeedPassphrase(true);
      if (msg && !/cancel/i.test(msg)) setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleImportContent = async (e) => {
    e.preventDefault();
    if (!importContent.trim()) return;
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      await ImportSSHKeyContent(importName, importContent, needPassphrase ? importPassphrase : "");
      setImportName("");
      setImportPassphrase("");
      setImportContent("");
      setNeedPassphrase(false);
      await loadKeys();
      setSuccess(t("keys.importedMsg"));
      setTab("list");
    } catch (err) {
      const msg = typeof err === "string" ? err : err?.message || "Failed to import key";
      if (/passphrase|encrypted/i.test(msg)) setNeedPassphrase(true);
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      await GenerateSSHKey(genName, genType, genComment);
      setGenName("");
      setGenComment("");
      await loadKeys();
      setSuccess(t("keys.generatedMsg"));
      setTab("list");
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to generate key");
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id) => {
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      await DeleteSSHKey(id);
      if (selectedKeyId === id) setSelectedKeyId("");
      await loadKeys();
      await loadAgentStatus();
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || "Failed to delete key");
    } finally {
      setBusy(false);
    }
  };

  const copyValue = (id, value) => {
    navigator.clipboard.writeText(value || "").then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((cur) => (cur === id ? "" : cur)), 1500);
    }).catch(() => {});
  };

  if (inline) {
    const selectedInAgent = selectedKey ? loadedSet.has(selectedKey.id) : false;

    return (
      <div className="keychain-shell">
        <div className="keychain-main">
          <div className="keychain-header">
            <div>
              <h1>{t("keys.title")}</h1>
              <p>{t("keys.subtitle")}</p>
            </div>
            <div className="keychain-header-actions">
              <button
                type="button"
                className="btn-secondary hosts-action-btn"
                onClick={() => { setTab(tab === "import" ? "list" : "import"); setError(""); }}
              >
                <FileInput size={14} />
                <span>{t("keys.tabImport")}</span>
              </button>
              <button
                type="button"
                className="btn-primary hosts-action-btn"
                onClick={() => { setTab(tab === "generate" ? "list" : "generate"); setError(""); }}
              >
                <Plus size={14} />
                <span>{t("keys.tabGenerate")}</span>
              </button>
            </div>
          </div>

          {agentStatus && (
            <div className="keyvault-agent-bar">
              <div className="keyvault-agent-info">
                <span className={`keyvault-agent-dot${agentStatus.running ? " running" : ""}`} />
                <strong>{agentStatus.running ? t("keys.agentRunning") : t("keys.agentStopped")}</strong>
                <span className="keyvault-badge">
                  {t("keys.agentLoadedCount", { count: agentStatus.loadedCount || 0 })}
                </span>
                {agentStatus.address && (
                  <button
                    type="button"
                    className="keyvault-addr-btn"
                    title={t("keys.agentCopyAddress")}
                    onClick={() => copyValue("__addr", agentStatus.address)}
                  >
                    <code>{agentStatus.address}</code>
                    {copiedId === "__addr" ? <Check size={12} /> : <Copy size={12} />}
                  </button>
                )}
              </div>
              {(agentStatus.loadedCount || 0) > 0 && (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => runAgentAction(UnloadAllAgentKeys)}
                >
                  {t("keys.agentUnloadAll")}
                </button>
              )}
            </div>
          )}

          {tab === "list" && (
            <>
              <div className="keychain-filter-bar">
                <div className="keychain-filter-tabs" role="tablist">
                  {[
                    { id: "all", label: `All (${keys.length})` },
                    { id: "loaded", label: `Agent Loaded (${loadedSet.size})` },
                    { id: "ed25519", label: "Ed25519" },
                    { id: "rsa", label: "RSA" },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={filterMode === item.id}
                      className={`keychain-filter-tab${filterMode === item.id ? " active" : ""}`}
                      onClick={() => setFilterMode(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="keychain-search-box">
                  <Search size={14} />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter label, fingerprint, algorithm..."
                  />
                </div>
              </div>

              {filteredKeys.length === 0 ? (
                <div className="workspace-empty-card">
                  <div className="workspace-empty-badge"><KeyRound size={22} /></div>
                  <strong>{t("keys.empty")}</strong>
                  <div className="workspace-empty-actions">
                    <button type="button" className="btn-secondary hosts-action-btn" onClick={() => setTab("import")}>
                      <FileInput size={14} />
                      <span>{t("keys.tabImport")}</span>
                    </button>
                    <button type="button" className="btn-primary hosts-action-btn" onClick={() => setTab("generate")}>
                      <Plus size={14} />
                      <span>{t("keys.tabGenerate")}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="hosts-table-card">
                  <table className="hosts-table">
                    <thead>
                      <tr>
                        <th scope="col">Credential</th>
                        <th scope="col">Algorithm</th>
                        <th scope="col">Fingerprint</th>
                        <th scope="col" className="text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredKeys.map((k) => {
                        const inAgent = loadedSet.has(k.id);
                        const isSelected = selectedKey?.id === k.id;
                        return (
                          <tr
                            key={k.id}
                            className={`hosts-table-row${isSelected ? " is-selected" : ""}`}
                            onClick={() => setSelectedKeyId(k.id)}
                          >
                            <td>
                              <div className="hosts-cell-host">
                                <span className={`keychain-icon-box${inAgent ? " loaded" : ""}`}>
                                  <KeyRound size={15} />
                                </span>
                                <div className="hosts-cell-stack">
                                  <span className="hosts-cell-name">{k.name}</span>
                                  <span className="hosts-cell-sub">{k.sourceFormat || "OpenSSH"}</span>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className="hosts-cell-mono">{k.algorithm}</span>
                            </td>
                            <td>
                              <span className="hosts-cell-sub-mono">{k.fingerprint}</span>
                            </td>
                            <td className="text-right">
                              <span className={`host-pill-status${inAgent ? " online" : ""}`}>
                                <span className="host-pill-dot" />
                                <span>{inAgent ? t("keys.agentLoadedBadge") : "Stored"}</span>
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {tab === "import" && (
            <form onSubmit={handleImportContent} className="workspace-form-card">
              <div className="workspace-form-head">
                <strong>{t("keys.tabImport")}</strong>
                <button type="button" className="host-icon-btn" onClick={() => setTab("list")}>
                  <X size={14} />
                </button>
              </div>
              <div className={needPassphrase ? "workspace-form-grid" : "workspace-form-full"}>
                <label className="keyvault-field">
                  <span>{t("keys.name")}</span>
                  <input
                    className="modern-input"
                    value={importName}
                    onChange={(e) => setImportName(e.target.value)}
                    placeholder={t("keys.namePlaceholder")}
                    disabled={busy}
                  />
                </label>
                {needPassphrase && (
                  <label className="keyvault-field">
                    <span>{t("keys.passphrase")}</span>
                    <input
                      className="modern-input"
                      type="password"
                      autoComplete="new-password"
                      value={importPassphrase}
                      onChange={(e) => setImportPassphrase(e.target.value)}
                      placeholder={t("keys.passphrasePlaceholder")}
                      disabled={busy}
                      autoFocus
                    />
                  </label>
                )}
              </div>
              <div>
                <button type="button" className="btn-secondary hosts-action-btn" disabled={busy} onClick={handleBrowseFile}>
                  <FileInput size={14} aria-hidden="true" />
                  <span>{t("keys.browseFile")}</span>
                </button>
              </div>
              <label className="workspace-form-full">
                <span>{t("keys.pasteLabel")}</span>
                <textarea
                  rows={5}
                  value={importContent}
                  onChange={(e) => setImportContent(e.target.value)}
                  placeholder={t("keys.pastePlaceholder")}
                  disabled={busy}
                />
              </label>
              <div className="workspace-form-actions">
                <button type="button" className="btn-secondary hosts-action-btn" onClick={() => setTab("list")}>
                  {t("common.cancel")}
                </button>
                <button type="submit" className="btn-primary hosts-action-btn" disabled={busy || !importContent.trim()}>
                  {busy ? t("keys.importing") : t("keys.importPasted")}
                </button>
              </div>
            </form>
          )}

          {tab === "generate" && (
            <form onSubmit={handleGenerate} className="workspace-form-card">
              <div className="workspace-form-head">
                <strong>{t("keys.tabGenerate")}</strong>
                <button type="button" className="host-icon-btn" onClick={() => setTab("list")}>
                  <X size={14} />
                </button>
              </div>
              <div className="workspace-form-grid">
                <label className="keyvault-field">
                  <span>{t("keys.name")}</span>
                  <input
                    className="modern-input"
                    value={genName}
                    onChange={(e) => setGenName(e.target.value)}
                    placeholder={t("keys.namePlaceholder")}
                    disabled={busy}
                  />
                </label>
                <label className="keyvault-field">
                  <span>{t("keys.keyType")}</span>
                  <KeyttySelect value={genType} onChange={(val) => setGenType(val)} disabled={busy}>
                    <option value="ed25519">Ed25519 (Recommended)</option>
                    <option value="rsa-4096">RSA 4096</option>
                  </KeyttySelect>
                </label>
              </div>
              <label className="workspace-form-full">
                <span>{t("keys.comment")}</span>
                <input
                  className="modern-input"
                  value={genComment}
                  onChange={(e) => setGenComment(e.target.value)}
                  placeholder={t("keys.commentPlaceholder")}
                  disabled={busy}
                />
              </label>
              <div className="workspace-form-actions">
                <button type="button" className="btn-secondary hosts-action-btn" onClick={() => setTab("list")}>
                  {t("common.cancel")}
                </button>
                <button type="submit" className="btn-primary hosts-action-btn" disabled={busy}>
                  {busy ? t("keys.generating") : t("keys.generateBtn")}
                </button>
              </div>
            </form>
          )}

          {error && <div className="vault-error">{error}</div>}
          {success && <div className="vault-success">{success}</div>}
        </div>

        {selectedKey && (
          <aside className="host-inspector" aria-label="Key Inspector">
            <div className="host-inspector-top">
              <div className="host-inspector-header">
                <span className={`keychain-icon-box${selectedInAgent ? " loaded" : ""}`}>
                  <KeyRound size={17} />
                </span>
                <div className="host-card-info">
                  <div className="host-inspector-name">{selectedKey.name}</div>
                  <div className="host-inspector-sub">
                    {selectedKey.algorithm} · {selectedInAgent ? t("keys.agentLoadedBadge") : "Vault Encrypted"}
                  </div>
                </div>
              </div>

              <div className="host-inspector-cta-grid">
                <button
                  type="button"
                  className="btn-primary host-inspector-btn"
                  disabled={busy}
                  onClick={() =>
                    runAgentAction(() =>
                      selectedInAgent ? UnloadKeyFromAgent(selectedKey.id) : LoadKeyToAgent(selectedKey.id),
                    )
                  }
                >
                  {selectedInAgent ? <Square size={13} /> : <Play size={13} />}
                  <span>{selectedInAgent ? t("keys.agentUnload") : t("keys.agentLoad")}</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary host-inspector-btn"
                  onClick={() => copyValue(selectedKey.id, selectedKey.publicKey)}
                >
                  {copiedId === selectedKey.id ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedId === selectedKey.id ? t("keys.copied") : "Public Key"}</span>
                </button>
              </div>

              <div className="host-inspector-section">
                <h3 className="host-inspector-section-title">Key Metadata</h3>
                <dl className="host-inspector-dl">
                  <div>
                    <dt>Algorithm</dt>
                    <dd><code>{selectedKey.algorithm}</code></dd>
                  </div>
                  <div>
                    <dt>Source</dt>
                    <dd><code>{selectedKey.sourceFormat || "OpenSSH"}</code></dd>
                  </div>
                  <div>
                    <dt>Agent</dt>
                    <dd>{selectedInAgent ? "Loaded in Pageant/Pipe" : "Not loaded"}</dd>
                  </div>
                </dl>
              </div>

              <div className="host-inspector-section">
                <h3 className="host-inspector-section-title">SHA-256 Fingerprint</h3>
                <pre className="host-inspector-cmd"><code>{selectedKey.fingerprint}</code></pre>
              </div>

              {selectedKey.publicKey && (
                <div className="host-inspector-section">
                  <div className="host-inspector-cmd-head">
                    <h3 className="host-inspector-section-title">Public Key</h3>
                    <button
                      type="button"
                      className="host-copy-btn"
                      onClick={() => copyValue(selectedKey.id, selectedKey.publicKey)}
                    >
                      {copiedId === selectedKey.id ? <Check size={12} /> : <Copy size={12} />}
                      <span>{copiedId === selectedKey.id ? t("keys.copied") : "Copy"}</span>
                    </button>
                  </div>
                  <pre className="host-inspector-cmd keychain-pub-pre"><code>{selectedKey.publicKey}</code></pre>
                </div>
              )}
            </div>

            <div className="host-inspector-bottom" style={{ gridTemplateColumns: "1fr" }}>
              <button
                type="button"
                className="btn-secondary host-inspector-btn danger"
                disabled={busy}
                onClick={() => handleDelete(selectedKey.id)}
              >
                <Trash2 size={13} />
                <span>{t("common.delete")}</span>
              </button>
            </div>
          </aside>
        )}
      </div>
    );
  }

  return (
    <div className="keyvault-modal">
      <div className="modal-header">
        <h2><KeyRound size={16} />{t("keys.title")}</h2>
        <p>{t("keys.subtitle")}</p>
      </div>

      <div className="keyvault-content">
        {agentStatus && (
          <div className="keyvault-agent-bar">
            <div className="keyvault-agent-info">
              <span className={`keyvault-agent-dot${agentStatus.running ? " running" : ""}`} />
              <strong>{agentStatus.running ? t("keys.agentRunning") : t("keys.agentStopped")}</strong>
              <span className="keyvault-badge">{t("keys.agentLoadedCount", { count: agentStatus.loadedCount || 0 })}</span>
              {agentStatus.address && (
                <button
                  type="button"
                  className="keyvault-addr-btn"
                  title={t("keys.agentCopyAddress")}
                  onClick={() => copyValue("__addr", agentStatus.address)}
                >
                  <code>{agentStatus.address}</code>
                  {copiedId === "__addr" ? <Check size={12} /> : <Copy size={12} />}
                </button>
              )}
            </div>
            {(agentStatus.loadedCount || 0) > 0 && (
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={busy}
                onClick={() => runAgentAction(UnloadAllAgentKeys)}
              >
                {t("keys.agentUnloadAll")}
              </button>
            )}
          </div>
        )}

        <div className="keyvault-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "list"} className={`keyvault-tab${tab === "list" ? " active" : ""}`} onClick={() => { setTab("list"); setError(""); }}>
            {t("keys.tabList")} ({keys.length})
          </button>
          <button type="button" role="tab" aria-selected={tab === "import"} className={`keyvault-tab${tab === "import" ? " active" : ""}`} onClick={() => { setTab("import"); setError(""); }}>
            <FileInput size={14} aria-hidden="true" /> {t("keys.tabImport")}
          </button>
          <button type="button" role="tab" aria-selected={tab === "generate"} className={`keyvault-tab${tab === "generate" ? " active" : ""}`} onClick={() => { setTab("generate"); setError(""); }}>
            <Plus size={14} aria-hidden="true" /> {t("keys.tabGenerate")}
          </button>
        </div>

        <div className="keyvault-body">
          {tab === "list" && (
            keys.length === 0 ? (
              <div className="keyvault-empty">{t("keys.empty")}</div>
            ) : (
              <div className="keyvault-list">
                {keys.map((k) => {
                  const inAgent = loadedSet.has(k.id);
                  return (
                    <div key={k.id} className="keyvault-row">
                      <div className="keyvault-row-main">
                        <div className="keyvault-row-title">
                          <strong>{k.name}</strong>
                          <span className="keyvault-badge">{k.algorithm}</span>
                          <span className="keyvault-badge source">{k.sourceFormat}</span>
                          {inAgent && <span className="keyvault-badge loaded">{t("keys.agentLoadedBadge")}</span>}
                        </div>
                        <div className="keyvault-fp">{k.fingerprint}</div>
                      </div>
                      <div className="keyvault-row-actions">
                        <button
                          type="button"
                          className="btn-secondary btn-sm security-icon-btn"
                          disabled={busy}
                          onClick={() => runAgentAction(() => (inAgent ? UnloadKeyFromAgent(k.id) : LoadKeyToAgent(k.id)))}
                        >
                          {inAgent ? <Square size={13} /> : <Play size={13} />}
                          <span>{inAgent ? t("keys.agentUnload") : t("keys.agentLoad")}</span>
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm security-icon-btn"
                          onClick={() => copyValue(k.id, k.publicKey)}
                          title={t("keys.copyPublic")}
                        >
                          {copiedId === k.id ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedId === k.id ? t("keys.copied") : t("keys.copyPublic")}</span>
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() => handleDelete(k.id)}
                          title={t("keys.deleteConfirm")}
                          aria-label={t("keys.deleteConfirm")}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {tab === "import" && (
            <form onSubmit={handleImportContent} className="keyvault-form">
              <div className={needPassphrase ? "form-grid-2" : undefined}>
                <label className="keyvault-field">
                  <span>{t("keys.name")}</span>
                  <input
                    className="modern-input"
                    value={importName}
                    onChange={(e) => setImportName(e.target.value)}
                    placeholder={t("keys.namePlaceholder")}
                    disabled={busy}
                  />
                </label>
                {needPassphrase && (
                  <label className="keyvault-field">
                    <span>{t("keys.passphrase")}</span>
                    <input
                      className="modern-input"
                      type="password"
                      autoComplete="new-password"
                      value={importPassphrase}
                      onChange={(e) => setImportPassphrase(e.target.value)}
                      placeholder={t("keys.passphrasePlaceholder")}
                      disabled={busy}
                      autoFocus
                    />
                  </label>
                )}
              </div>
              <div>
                <button type="button" className="btn-secondary security-icon-btn" disabled={busy} onClick={handleBrowseFile}>
                  <FileInput size={14} aria-hidden="true" />
                  <span>{t("keys.browseFile")}</span>
                </button>
              </div>
              <label className="keyvault-field">
                <span>{t("keys.pasteLabel")}</span>
                <textarea
                  className="modern-input keyvault-textarea"
                  rows={5}
                  value={importContent}
                  onChange={(e) => setImportContent(e.target.value)}
                  placeholder={t("keys.pastePlaceholder")}
                  disabled={busy}
                />
              </label>
              <div>
                <button type="submit" className="btn-primary" disabled={busy || !importContent.trim()}>
                  {busy ? t("keys.importing") : t("keys.importPasted")}
                </button>
              </div>
            </form>
          )}

          {tab === "generate" && (
            <form onSubmit={handleGenerate} className="keyvault-form">
              <div className="form-grid-2">
                <label className="keyvault-field">
                  <span>{t("keys.name")}</span>
                  <input
                    className="modern-input"
                    value={genName}
                    onChange={(e) => setGenName(e.target.value)}
                    placeholder={t("keys.namePlaceholder")}
                    disabled={busy}
                  />
                </label>
                <label className="keyvault-field">
                  <span>{t("keys.keyType")}</span>
                  <KeyttySelect value={genType} onChange={(val) => setGenType(val)} disabled={busy}>
                    <option value="ed25519">Ed25519 (Recommended)</option>
                    <option value="rsa-4096">RSA 4096</option>
                  </KeyttySelect>
                </label>
              </div>
              <label className="keyvault-field">
                <span>{t("keys.comment")}</span>
                <input
                  className="modern-input"
                  value={genComment}
                  onChange={(e) => setGenComment(e.target.value)}
                  placeholder={t("keys.commentPlaceholder")}
                  disabled={busy}
                />
              </label>
              <div>
                <button type="submit" className="btn-primary" disabled={busy}>
                  {busy ? t("keys.generating") : t("keys.generateBtn")}
                </button>
              </div>
            </form>
          )}

          {error && <div className="vault-error" style={{ marginTop: 12 }}>{error}</div>}
          {success && <div className="vault-success" style={{ marginTop: 12 }}>{success}</div>}
        </div>
      </div>

      <div className="modal-footer">
        <button type="button" className="btn-primary" onClick={onClose}>{t("common.done")}</button>
      </div>
    </div>
  );
}
