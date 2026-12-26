import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Events } from "@wailsio/runtime";
import {
  CloseSession,
  ConnectSFTP,
  CreateLocalDirectory,
  DeleteLocalFile,
  DownloadRemoteFileToLocal,
  ListLocalDirectory,
  RenameLocalFile,
  UploadDroppedFile,
  UploadFile,
} from "../../../bindings/ssh-gui/app";
import { hasSSH } from "../connections/connectionForm";
import RemoteFileTree from "./RemoteFileTree";
import TransferList from "../TransferList";
import Modal from "../common/Modal";
import KeyttySelect from "../common/KeyttySelect";
import ResponseMessage from "../common/ResponseMessage";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  CornerLeftUp,
  Folder,
  FolderPlus,
  HardDrive,
  Home,
  Pencil,
  Plug,
  RefreshCw,
  Server,
  Trash2,
  Unplug,
  Upload,
} from "lucide-react";
import { fmtDate, fmtSize, getFileIcon } from "./fileFormat";

function errMessage(err) {
  return typeof err === "string" ? err : err?.message || String(err);
}

export default function SFTPWorkspace({
  connections = [],
  initialConnectionId = "",
  onClearInitialConnection,
  visible = false,
}) {
  const { t, i18n } = useTranslation();

  // Local PC pane state
  const [localPath, setLocalPath] = useState("");
  const [localParent, setLocalParent] = useState("");
  const [localDrives, setLocalDrives] = useState([]);
  const [localItems, setLocalItems] = useState([]);
  const [localSort, setLocalSort] = useState({ key: "name", dir: "asc" });
  const [localBusy, setLocalBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const [localPrompt, setLocalPrompt] = useState(null);
  const [localDeleteTarget, setLocalDeleteTarget] = useState(null);

  // Remote VM pane state
  const sshHosts = useMemo(
    () => connections.filter((c) => hasSSH(c) && !c.shareRevoked),
    [connections],
  );
  const [selectedConnId, setSelectedConnId] = useState("");
  const [sftpSessionId, setSftpSessionId] = useState("");
  const [remoteHomePath, setRemoteHomePath] = useState("/");
  const [remotePath, setRemotePath] = useState("/");
  const [remoteConnecting, setRemoteConnecting] = useState(false);
  const [remoteError, setRemoteError] = useState("");

  // Transfer bar state
  const [transfers, setTransfers] = useState({});
  const [transfersOpen, setTransfersOpen] = useState(true);

  const remoteTreeRef = useRef(null);
  const activeSessionRef = useRef("");
  const localPathRef = useRef("");
  const remotePathRef = useRef("/");
  localPathRef.current = localPath;
  remotePathRef.current = remotePath;
  activeSessionRef.current = sftpSessionId;

  const sortOptions = [
    { key: "name", label: t("files.name") },
    { key: "size", label: t("files.size") },
    { key: "modTime", label: t("files.modified") },
    { key: "type", label: t("files.type") },
  ];

  const loadLocal = async (dir = "") => {
    setLocalBusy(true);
    setLocalError("");
    try {
      const res = await ListLocalDirectory(dir);
      setLocalPath(res?.path || "");
      setLocalParent(res?.parent || "");
      setLocalDrives(res?.drives || []);
      setLocalItems(res?.items || []);
    } catch (err) {
      setLocalError(errMessage(err));
    } finally {
      setLocalBusy(false);
    }
  };

  useEffect(() => {
    loadLocal("");
    return () => {
      if (activeSessionRef.current) {
        CloseSession(activeSessionRef.current).catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    const offTransfer = Events.On("transfer-status", (event) => {
      const data = event?.data;
      if (!data?.id) return;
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
    const offDrop = Events.On("remote-files-dropped", async (event) => {
      const payload = event?.data || {};
      const attrs = payload.details?.Attributes || payload.details?.attributes || {};
      if (attrs["data-sftp-drop-target"] !== "true") return;
      const sid = activeSessionRef.current;
      if (!sid) return;
      const paths = (payload.files || []).filter(Boolean);
      if (paths.length === 0) return;
      setRemoteError("");
      try {
        for (const p of paths) {
          await UploadDroppedFile(sid, remotePathRef.current || "/", p);
        }
        remoteTreeRef.current?.refresh();
      } catch (err) {
        setRemoteError(errMessage(err));
      }
    });
    return () => {
      if (offDrop) offDrop();
    };
  }, []);

  const connectToHost = async (connId) => {
    if (!connId) return;
    setSelectedConnId(connId);
    setRemoteError("");
    setRemoteConnecting(true);

    if (activeSessionRef.current) {
      const prevId = activeSessionRef.current;
      activeSessionRef.current = "";
      setSftpSessionId("");
      await CloseSession(prevId).catch(() => {});
    }

    try {
      const result = await ConnectSFTP(connId);
      const nextSession = result?.sessionId || result?.SessionID || "";
      const nextHome = result?.homePath || result?.HomePath || "/";
      setSftpSessionId(nextSession);
      setRemoteHomePath(nextHome);
      setRemotePath(nextHome);
    } catch (err) {
      const msg = errMessage(err);
      if (!/cancel/i.test(msg)) setRemoteError(msg);
    } finally {
      setRemoteConnecting(false);
    }
  };

  const disconnectRemote = async () => {
    const sid = activeSessionRef.current;
    activeSessionRef.current = "";
    setSftpSessionId("");
    setRemotePath("/");
    setRemoteError("");
    if (sid) {
      await CloseSession(sid).catch(() => {});
    }
  };

  useEffect(() => {
    if (!initialConnectionId) return;
    connectToHost(initialConnectionId);
    onClearInitialConnection?.();
  }, [initialConnectionId]);

  const toggleLocalSort = (key) => {
    setLocalSort((prev) =>
      prev.key === key ? { key, dir: prev.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" },
    );
  };

  const sortedLocalItems = useMemo(() => {
    if (!localItems.length) return localItems;
    return [...localItems].sort((a, b) => {
      let cmp = 0;
      switch (localSort.key) {
        case "name":
          if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
          cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
          break;
        case "size":
          if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
          cmp = a.size - b.size;
          break;
        case "modTime": {
          const ta = a.modTime ? new Date(a.modTime).getTime() : 0;
          const tb = b.modTime ? new Date(b.modTime).getTime() : 0;
          cmp = ta - tb;
          break;
        }
        case "type": {
          if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
          const extA = a.name.includes(".") ? a.name.split(".").pop().toLowerCase() : "";
          const extB = b.name.includes(".") ? b.name.split(".").pop().toLowerCase() : "";
          cmp = extA.localeCompare(extB);
          if (cmp === 0) cmp = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
          break;
        }
      }
      return localSort.dir === "asc" ? cmp : -cmp;
    });
  }, [localItems, localSort]);

  const confirmLocalPrompt = async () => {
    if (!localPrompt) return;
    const name = localPrompt.value.trim();
    if (!name) {
      setLocalPrompt(null);
      return;
    }
    setLocalError("");
    try {
      if (localPrompt.mode === "newFolder") {
        await CreateLocalDirectory(localPath, name);
      } else if (localPrompt.mode === "rename" && localPrompt.item) {
        await RenameLocalFile(localPrompt.item.path, name);
      }
      setLocalPrompt(null);
      await loadLocal(localPath);
    } catch (err) {
      setLocalError(errMessage(err));
      setLocalPrompt(null);
    }
  };

  const confirmLocalDelete = async () => {
    if (!localDeleteTarget) return;
    const target = localDeleteTarget;
    setLocalDeleteTarget(null);
    setLocalError("");
    try {
      await DeleteLocalFile(target.path);
      await loadLocal(localPath);
    } catch (err) {
      setLocalError(errMessage(err));
    }
  };

  const uploadLocalItem = async (item) => {
    if (!sftpSessionId) return;
    setRemoteError("");
    try {
      await UploadDroppedFile(sftpSessionId, remotePathRef.current || "/", item.path);
      remoteTreeRef.current?.refresh();
    } catch (err) {
      setRemoteError(errMessage(err));
    }
  };

  const handleDownloadToLocal = async (item) => {
    if (!sftpSessionId || !localPathRef.current) return;
    setRemoteError("");
    try {
      await DownloadRemoteFileToLocal(sftpSessionId, item.path, localPathRef.current);
      await loadLocal(localPathRef.current);
    } catch (err) {
      setRemoteError(errMessage(err));
    }
  };

  const handleBrowseUpload = async () => {
    if (!sftpSessionId) return;
    setRemoteError("");
    try {
      await UploadFile(sftpSessionId, remotePathRef.current || "/");
      remoteTreeRef.current?.refresh();
    } catch (err) {
      const msg = errMessage(err);
      if (!/cancel/i.test(msg)) setRemoteError(msg);
    }
  };

  const transferEntries = Object.values(transfers);
  const activeTransferCount = transferEntries.filter((tr) => tr.status === "active").length;
  const completedTransferCount = transferEntries.filter((tr) => tr.status !== "active").length;
  const activeDrive = localDrives.find((d) =>
    localPath.toUpperCase().startsWith(d.slice(0, 2).toUpperCase()),
  ) || "";
  const activeHostObj = sshHosts.find((c) => c.id === selectedConnId) || null;

  const clearCompletedTransfers = () => {
    setTransfers((prev) => {
      const next = {};
      Object.entries(prev).forEach(([k, v]) => {
        if (v.status === "active") next[k] = v;
      });
      return next;
    });
  };

  return (
    <div className="sftp-workspace" style={{ display: visible ? "flex" : "none" }}>
      <div className="sftp-top-header">
        <div className="sftp-top-title">
          <h1>SFTP File Transfer</h1>
          {activeHostObj && (
            <div className="sftp-conn-badge">
              <span>{activeHostObj.name}</span>
              <span className={`host-pill-status${sftpSessionId ? " online" : ""}`}>
                <span className="host-pill-dot" />
                <span>{sftpSessionId ? "Connected" : remoteConnecting ? t("sftp.connecting") : "Disconnected"}</span>
              </span>
            </div>
          )}
        </div>
        <div className="sftp-top-actions">
          <button
            type="button"
            className="btn-secondary hosts-action-btn"
            disabled={localBusy}
            onClick={() => setLocalPrompt({ mode: "newFolder", value: "" })}
          >
            <FolderPlus size={14} />
            <span>{t("files.newFolder")}</span>
          </button>
          {sftpSessionId && (
            <button
              type="button"
              className="btn-primary hosts-action-btn"
              onClick={handleBrowseUpload}
            >
              <Upload size={14} />
              <span>{t("app.uploadHere")}</span>
            </button>
          )}
        </div>
      </div>

      <div className="sftp-panes">
        {/* LEFT PANE: LOCAL PC */}
        <section className="sftp-pane">
          <div className="sftp-pane-header">
            <div className="sftp-pane-title">
              <HardDrive size={14} />
              <span>{t("sftp.localTitle")}</span>
            </div>
            <div className="sftp-pane-actions">
              {localDrives.length > 0 && (
                <KeyttySelect
                  className="sftp-host-select sftp-drive-select"
                  value={activeDrive}
                  onChange={(val) => loadLocal(val)}
                  disabled={localBusy}
                >
                  {localDrives.map((drive) => (
                    <option key={drive} value={drive}>
                      {drive}
                    </option>
                  ))}
                </KeyttySelect>
              )}
              <button
                type="button"
                className="files-header-btn"
                title="Home"
                onClick={() => loadLocal("")}
                disabled={localBusy}
              >
                <Home size={13} />
              </button>
              <button
                type="button"
                className="files-header-btn"
                title={t("app.parentDirectory")}
                onClick={() => localParent && loadLocal(localParent)}
                disabled={localBusy || !localParent}
              >
                <CornerLeftUp size={13} />
              </button>
              <button
                type="button"
                className="files-header-btn"
                title={t("files.newFolder")}
                onClick={() => setLocalPrompt({ mode: "newFolder", value: "" })}
                disabled={localBusy}
              >
                <FolderPlus size={13} />
              </button>
              <button
                type="button"
                className="files-header-btn"
                title={t("common.refresh")}
                onClick={() => loadLocal(localPath)}
                disabled={localBusy}
              >
                <RefreshCw size={13} />
              </button>
            </div>
          </div>

          <div className="sftp-pathbar" title={localPath}>
            <code>{localPath || "~"}</code>
          </div>

          <div className="files-sort-bar">
            {sortOptions.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={"files-sort-btn" + (localSort.key === opt.key ? " active" : "")}
                onClick={() => toggleLocalSort(opt.key)}
              >
                {opt.label}
                {localSort.key === opt.key && (
                  <span className="sort-arrow">
                    {localSort.dir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
                  </span>
                )}
              </button>
            ))}
          </div>

          {localError && (
            <div style={{ padding: "8px 10px 0" }}>
              <ResponseMessage severity="error" message={localError} />
            </div>
          )}

          <div className="files-list">
            {sortedLocalItems.length === 0 ? (
              <div className="sftp-folder-empty">{t("sftp.emptyFolder")}</div>
            ) : (
              sortedLocalItems.map((item) => {
                const Icon = item.isDirectory ? Folder : getFileIcon(item.name);
                return (
                  <div
                    key={item.path}
                    className={"file-node" + (item.name.startsWith(".") ? " is-hidden" : "")}
                    onDoubleClick={() => {
                      if (item.isDirectory) loadLocal(item.path);
                    }}
                  >
                    <div className={"file-node-icon" + (item.isDirectory ? " dir" : "")}>
                      <Icon size={14} strokeWidth={1.75} />
                    </div>
                    <div className="file-node-info">
                      <span className="file-node-name">{item.name}</span>
                      <span className="file-node-meta">
                        {fmtSize(item.size, item.isDirectory, t("files.folder"))}
                        {item.modTime && <span className="file-node-meta-sep">·</span>}
                        {item.modTime && fmtDate(item.modTime, i18n.language)}
                      </span>
                    </div>
                    <div className="sftp-row-actions">
                      {sftpSessionId && (
                        <button
                          type="button"
                          className="file-transfer-btn"
                          title={t("sftp.uploadToRemote")}
                          aria-label={t("sftp.uploadToRemote")}
                          onClick={(e) => {
                            e.stopPropagation();
                            uploadLocalItem(item);
                          }}
                        >
                          <ArrowRight size={13} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="files-header-btn"
                        title={t("files.rename")}
                        onClick={(e) => {
                          e.stopPropagation();
                          setLocalPrompt({ mode: "rename", item, value: item.name });
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                      <button
                        type="button"
                        className="files-header-btn"
                        title={t("files.delete")}
                        onClick={(e) => {
                          e.stopPropagation();
                          setLocalDeleteTarget(item);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT PANE: REMOTE VM */}
        <section
          className="sftp-pane sftp-pane-remote"
          data-file-drop-target={sftpSessionId ? "true" : undefined}
          data-sftp-drop-target="true"
        >
          <div className="sftp-pane-header">
            <div className="sftp-pane-title">
              <Server size={14} />
              <span>{t("sftp.remoteTitle")}</span>
            </div>
            <div className="sftp-pane-actions">
              <KeyttySelect
                className="sftp-host-select"
                value={selectedConnId}
                disabled={remoteConnecting}
                onChange={(id) => {
                  setSelectedConnId(id);
                  if (id) connectToHost(id);
                }}
              >
                <option value="">{t("sftp.selectHost")}</option>
                {sshHosts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.host})
                  </option>
                ))}
              </KeyttySelect>

              {sftpSessionId ? (
                <>
                  <button
                    type="button"
                    className="files-header-btn"
                    title={t("app.parentDirectory")}
                    onClick={() => remoteTreeRef.current?.goParent()}
                  >
                    <CornerLeftUp size={13} />
                  </button>
                  <button
                    type="button"
                    className="files-header-btn"
                    title={t("app.uploadHere")}
                    onClick={handleBrowseUpload}
                  >
                    <Upload size={13} />
                  </button>
                  <button
                    type="button"
                    className="files-header-btn"
                    title={t("common.refresh")}
                    onClick={() => remoteTreeRef.current?.refresh()}
                  >
                    <RefreshCw size={13} />
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-sm sftp-conn-btn"
                    onClick={disconnectRemote}
                  >
                    <Unplug size={12} />
                    <span>{t("sftp.disconnect")}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn-primary btn-sm sftp-conn-btn"
                  disabled={!selectedConnId || remoteConnecting}
                  onClick={() => connectToHost(selectedConnId)}
                >
                  <Plug size={12} />
                  <span>{remoteConnecting ? t("sftp.connecting") : t("sftp.connect")}</span>
                </button>
              )}
            </div>
          </div>

          {remoteError && (
            <div style={{ padding: "8px 10px 0" }}>
              <ResponseMessage severity="error" message={remoteError} />
            </div>
          )}

          {sftpSessionId ? (
            <RemoteFileTree
              ref={remoteTreeRef}
              sessionId={sftpSessionId}
              initialPath={remoteHomePath}
              onPathChange={(_, p) => setRemotePath(p)}
              onDownloadToLocal={handleDownloadToLocal}
            />
          ) : (
            <div className="sftp-empty-picker">
              <Server size={24} />
              <h3>{t("sftp.pickHostTitle")}</h3>
              <p>{t("sftp.pickHostSubtitle")}</p>
              {sshHosts.length === 0 ? (
                <span className="sftp-no-hosts">{t("sftp.noSshHosts")}</span>
              ) : (
                <div className="sftp-host-chips">
                  {sshHosts.map((host) => (
                    <button
                      key={host.id}
                      type="button"
                      className="btn-secondary btn-sm sftp-quick-host"
                      disabled={remoteConnecting}
                      onClick={() => connectToHost(host.id)}
                    >
                      <Server size={12} />
                      <span>{host.name}</span>
                      <code>{host.username ? `${host.username}@${host.host}` : host.host}</code>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {transferEntries.length > 0 && (
        <div className="sftp-transfers-bar">
          <div className="sftp-transfers-head">
            <button
              type="button"
              className="sftp-transfers-toggle"
              onClick={() => setTransfersOpen((v) => !v)}
            >
              <span>
                {t("sftp.transfers")} ({transferEntries.length})
                {activeTransferCount > 0 ? ` · ${activeTransferCount} active` : ""}
              </span>
              {transfersOpen ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
            </button>
            {completedTransferCount > 0 && (
              <button
                type="button"
                className="sftp-clear-transfers"
                onClick={clearCompletedTransfers}
              >
                Clear completed
              </button>
            )}
          </div>
          {transfersOpen && (
            <div className="sftp-transfers-body">
              <TransferList transfers={transfers} />
            </div>
          )}
        </div>
      )}

      <Modal open={!!localPrompt} onClose={() => setLocalPrompt(null)}>
        <div>
          <div className="modal-header">
            <h2>{localPrompt?.mode === "rename" ? t("files.newName") : t("files.folderName")}</h2>
          </div>
          <div className="modal-body">
            <div className="form-group">
              <input
                autoFocus
                className="modern-input"
                value={localPrompt?.value || ""}
                onChange={(e) => setLocalPrompt((p) => ({ ...p, value: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") confirmLocalPrompt();
                }}
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={() => setLocalPrompt(null)}>
              {t("common.cancel")}
            </button>
            <button type="button" className="btn-primary" onClick={confirmLocalPrompt}>
              {t("common.save")}
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={!!localDeleteTarget} onClose={() => setLocalDeleteTarget(null)}>
        <div>
          <div className="modal-header">
            <h2>{t("files.delete")}</h2>
          </div>
          <div className="modal-body">
            <ResponseMessage
              severity="warning"
              message={t(
                localDeleteTarget?.isDirectory ? "files.deleteDirectoryConfirm" : "files.deleteConfirm",
                { name: localDeleteTarget?.name },
              )}
            />
          </div>
          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={() => setLocalDeleteTarget(null)}>
              {t("common.cancel")}
            </button>
            <button type="button" className="btn-primary" onClick={confirmLocalDelete}>
              {t("common.delete")}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
