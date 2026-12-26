import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Terminal, X } from "lucide-react";
import { GetSSHKeys } from "../../../bindings/ssh-gui/app";
import KeyttySelect from "../common/KeyttySelect";

export default function QuickConnectModal({
  target,
  busy = false,
  error = "",
  onClose,
  onSubmit,
}) {
  const { t } = useTranslation();
  const [host, setHost] = useState(target?.host || "");
  const [port, setPort] = useState(String(target?.port || 22));
  const [username, setUsername] = useState(target?.username || "root");
  const [authMode, setAuthMode] = useState("password");
  const [password, setPassword] = useState("");
  const [keyId, setKeyId] = useState("");
  const [keys, setKeys] = useState([]);

  useEffect(() => {
    setHost(target?.host || "");
    setPort(String(target?.port || 22));
    setUsername(target?.username || "root");
    setPassword("");
  }, [target]);

  useEffect(() => {
    GetSSHKeys()
      .then((list) => setKeys(list || []))
      .catch(() => setKeys([]));
  }, []);

  if (!target) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit({
      host: host.trim(),
      port: Number(port) || 22,
      username: username.trim() || "root",
      password: authMode === "password" ? password : "",
      keyId: authMode === "key" ? keyId : "",
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal quick-connect-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-header-title">
            <Terminal size={16} />
            <span>{t("hosts.quickConnectTitle")}</span>
          </div>
          <button type="button" className="host-icon-btn" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="quick-connect-form">
          {error && <div className="workspace-error">{error}</div>}
          <div className="workspace-form-grid">
            <label>
              <span>{t("hosts.hostAddress")}</span>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                required
                autoFocus
              />
            </label>
            <label>
              <span>{t("hosts.port")}</span>
              <input
                type="number"
                min={1}
                max={65535}
                value={port}
                onChange={(e) => setPort(e.target.value)}
                required
              />
            </label>
            <label>
              <span>{t("hosts.username")}</span>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </label>
            <label>
              <span>{t("hosts.authType")}</span>
              <KeyttySelect value={authMode} onChange={(val) => setAuthMode(val)}>
                <option value="password">{t("hosts.authPassword")}</option>
                <option value="key">{t("hosts.authVaultKey")}</option>
              </KeyttySelect>
            </label>
          </div>
          {authMode === "password" ? (
            <label className="workspace-form-full">
              <span>{t("hosts.passwordOptional")}</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("hosts.passwordPlaceholder")}
              />
            </label>
          ) : (
            <label className="workspace-form-full">
              <span>{t("nav.keychain")}</span>
              <KeyttySelect value={keyId} onChange={(val) => setKeyId(val)}>
                <option value="">{t("hosts.selectKey")}</option>
                {keys.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name} ({k.algorithm})
                  </option>
                ))}
              </KeyttySelect>
            </label>
          )}
          <div className="workspace-form-actions">
            <button type="button" className="hosts-btn-secondary" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="hosts-btn-primary"
              disabled={busy || (authMode === "key" && !keyId)}
            >
              {busy ? t("connections.connecting") : t("hosts.connect")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
