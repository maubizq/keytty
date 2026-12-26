import "./ConnectionModal.css";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Cable } from "lucide-react";
import { GetSSHKeys, TestConnectionParams } from "../../../bindings/ssh-gui/app";
import { testRDP } from "../../services/rdp";
import { testVNC, testNoVNC } from "../../services/vnc";
import useResponseAction from "../../hooks/useResponseAction";
import ResponseMessage from "../common/ResponseMessage";
import ProtocolIcon from "./ProtocolIcon";
import { Input, Select } from "./ConnectionFields";
import SSHFields from "./SSHFields";
import DesktopFields from "./DesktopFields";
import ConnectionTest from "./ConnectionTest";
import ConnectionTunnels from "./ConnectionTunnels";
import { connectionForm, protocols, defaultProtocol, hasAccess } from "./connectionForm";

const modalTabs = [...protocols, "tunnels"];

export default function ConnectionModal({ initialValue, folders, connections = [], onSave, onCancel, onBusyChange }) {
  const { t } = useTranslation();
  const id = useId();
  const [form, setForm] = useState(() => connectionForm(initialValue));
  const [context, setContext] = useState(() => initialValue ? defaultProtocol(initialValue) : "ssh");
  const [success, setSuccess] = useState({});
  const saveAction = useResponseAction();
  const sshAction = useResponseAction();
  const vncAction = useResponseAction();
  const rdpAction = useResponseAction();
  const novncAction = useResponseAction();
  const [tunnelsBusy, setTunnelsBusy] = useState(false);
  const [sshKeys, setSshKeys] = useState([]);
  useEffect(() => {
    GetSSHKeys().then(list => setSshKeys(list || [])).catch(() => {});
  }, []);
  const actions = { ssh: sshAction, vnc: vncAction, novnc: novncAction, rdp: rdpAction };
  const busy = tunnelsBusy || saveAction.busy || Object.values(actions).some(action => action.busy);
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  const invalidate = (protocol) => {
    setSuccess(previous => ({ ...previous, [protocol]: false }));
    actions[protocol].setResponse(null);
  };
  const set = (key, value) => {
    setForm(previous => {
      const next = { ...previous, [key]: value };
      for (const protocol of ["vnc", "rdp"]) {
        if (key === "sshEnabled" && !value) next[protocol] = { ...previous[protocol], reuse: { user: false, pass: false } };
        if (key === "authType" && value === "private_key") next[protocol] = { ...previous[protocol], reuse: { ...previous[protocol].reuse, pass: false } };
      }
      return next;
    });
    saveAction.setResponse(null);
    if (["host", "port", "username", "authType", "password", "keyId", "privateKeyPath", "passphrase", "jumpHostId", "sshEnabled"].includes(key)) invalidate("ssh");
    for (const protocol of ["vnc", "rdp"]) if (key === "host" || key === "sshEnabled" || key === "authType" || (key === "username" && form[protocol].reuse.user) || (key === "password" && form[protocol].reuse.pass)) invalidate(protocol);
  };
  const setDesktop = (protocol, key, value) => {
    setForm(previous => ({ ...previous, [protocol]: { ...previous[protocol], [key]: value } }));
    invalidate(protocol); saveAction.setResponse(null);
  };
  const validate = (protocol) => {
    if (protocol === "novnc") {
      let url;
      try { url = new URL(form.novnc.url); } catch { throw new Error(t("connection.novnc.invalid")); }
      if (!["http:", "https:", "ws:", "wss:"].includes(url.protocol) || !url.hostname || url.username || url.password || url.hash) throw new Error(t("connection.novnc.invalid"));
      return;
    }
    const port = protocol === "ssh" ? form.port : form[protocol].port;
    if (!form.host.trim() || !Number.isInteger(Number(port)) || Number(port) < 1 || Number(port) > 65535) throw new Error(t("connection.access.invalid"));
    if (protocol === "rdp" && !(form.rdp.reuse.user ? form.username : form.rdp.username).trim()) throw new Error(t("connection.rdp.required"));
    if (protocol === "rdp" && !form.rdp.disableTLS && !form.rdp.allowUntrusted && form.rdp.certificateFingerprint && !/^[a-f0-9]{64}$/i.test(form.rdp.certificateFingerprint.replaceAll(":", "").trim())) throw new Error(t("connection.rdp.invalidFingerprint"));
    if (protocol === "ssh" && (!form.username.trim() || (form.authType === "private_key" && !form.keyId && !form.privateKeyPath?.trim()))) throw new Error(t("connection.access.sshRequired"));
  };
  const test = protocol => {
    const action = actions[protocol];
    return action.run(async () => {
      validate(protocol);
      setSuccess(previous => ({ ...previous, [protocol]: false }));
      if (protocol === "rdp") await testRDP(form);
      else if (protocol === "vnc") await testVNC(form);
      else if (protocol === "novnc") await testNoVNC({ ...form, vnc: { ...form.vnc, websocket: form.novnc } });
      else await TestConnectionParams(form.host, Number(form.port), form.username, form.authType,
        form.authType === "password" ? form.password ?? (form.id ? `__stored_connection_password__:${form.id}` : "") : "",
        form.privateKeyPath || "", form.authType === "private_key" && !form.keyId ? form.passphrase ?? (form.id ? `__stored_connection_password__:${form.id}` : "") : "", form.keyId || "", form.jumpHostId || "");
      setSuccess(previous => ({ ...previous, [protocol]: true }));
    }, t("connection.testing"), t("connection.access.failed", { protocol: protocol.toUpperCase() }), [form.password, form.passphrase, form.vnc.password, form.rdp.password]);
  };
  const save = () => saveAction.run(async () => {
    if (!form.name.trim() || !form.host.trim() || !protocols.some(protocol => hasAccess(form, protocol))) throw new Error(t("connection.access.required"));
    for (const protocol of protocols) if (hasAccess(form, protocol)) validate(protocol);
    await onSave({ ...form, vnc: { ...form.vnc, websocket: form.novnc }, tunnels: form.id ? null : form.tunnels || [], protocol: defaultProtocol(form) });
  }, t("common.response.saving"), t("connection.response.saveFailed"), [form.password, form.passphrase, form.vnc.password, form.rdp.password]);
  const chooseTab = event => {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const direction = event.key === "ArrowUp" ? -1 : 1;
    const next = event.key === "Home" ? modalTabs[0] : event.key === "End" ? modalTabs.at(-1) : modalTabs[(modalTabs.indexOf(context) + direction + modalTabs.length) % modalTabs.length];
    setContext(next); document.getElementById(`${id}-${next}-tab`)?.focus();
  };
    const jumpHostName = form.jumpHostId
      ? connections.find(c => c.id === form.jumpHostId)?.name || form.jumpHostId
      : "";
    const selectedKey = form.keyId ? sshKeys.find(k => k.id === form.keyId) : null;
    const sshConfigPreview = context === "ssh"
      ? [
          `Host ${form.name.trim() || "new-host"}`,
          `  HostName ${form.host.trim() || "127.0.0.1"}`,
          `  User ${form.username.trim() || "root"}`,
          `  Port ${form.port || 22}`,
          jumpHostName ? `  ProxyJump ${jumpHostName}` : null,
          selectedKey
            ? `  IdentityFile ~/.ssh/${selectedKey.name}`
            : form.privateKeyPath
              ? `  IdentityFile ${form.privateKeyPath}`
              : null,
        ].filter(Boolean).join("\n")
      : `[${context.toUpperCase()} Session: ${form.name.trim() || "new-host"}]\n  Host = ${form.host.trim() || "127.0.0.1"}${context === "novnc" ? `\n  URL = ${form.novnc.url || "-"}` : `\n  Port = ${form[context]?.port || "-"}\n  Resolution = ${form.rdp.resolution || "1920x1080"}`}`;

  return <div className="connection-editor">
    <div className="modal-header">
      <h2>{t(initialValue ? "connection.editTitle" : "connection.newTitle")}</h2>
      <p>{t("connection.subtitle", "Configure SSH, RDP, or VNC connection details and Vault credentials.")}</p>
    </div>
    <div className="connection-body-grid">
      <div className="connection-main-col">
        <div className="connection-shared">
          <fieldset className="response-fields" disabled={busy}>
            <div className="connection-identity">
              <Input label={t("connection.name")} value={form.name} onChange={v => set("name", v)} placeholder={t("connection.namePlaceholder")} />
              <Select label={t("connection.folder")} value={form.folderId} onChange={v => set("folderId", v || null)}>
                <option value="">{t("connection.noFolder")}</option>{folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
              </Select>
              <Input label={t("connection.color")} type="color" value={form.color || "#005C55"} onChange={v => set("color", v)} />
            </div>
            <Input label={t("connection.access.host")} value={form.host} onChange={v => set("host", v)} placeholder="192.0.2.14" />
          </fieldset>
        </div>
        <div className="connection-layout">
          <div className="connection-tabs" role="tablist" aria-label={t("connection.access.label")} aria-orientation="vertical">
            {protocols.map(protocol => <button key={protocol} type="button" role="tab" id={`${id}-${protocol}-tab`}
              aria-controls={`${id}-${protocol}-panel`} aria-selected={context === protocol} tabIndex={context === protocol ? 0 : -1}
              onClick={() => setContext(protocol)} onKeyDown={chooseTab}>
              <ProtocolIcon protocol={protocol} /><span>{t(`connection.type.${protocol}`)}</span>
              <small>{t(hasAccess(form, protocol) ? "connection.access.enabled" : "connection.access.disabled")}</small>
            </button>)}
            <button type="button" role="tab" id={`${id}-tunnels-tab`}
              aria-controls={`${id}-tunnels-panel`} aria-selected={context === "tunnels"} tabIndex={context === "tunnels" ? 0 : -1}
              onClick={() => setContext("tunnels")} onKeyDown={chooseTab}>
              <Cable size={14} aria-hidden="true" /><span>{t("panel.tunnels")}</span>
            </button>
          </div>
          <div className="connection-panels">
            {protocols.map(protocol => {
              const enabled = hasAccess(form, protocol);
              const action = actions[protocol];
              return <section key={protocol} role="tabpanel" id={`${id}-${protocol}-panel`} aria-labelledby={`${id}-${protocol}-tab`} hidden={context !== protocol}>
                <div className="connection-enable"><h3>{t(`connection.access.${protocol}`)}</h3>
                  <label><input type="checkbox" checked={enabled} disabled={busy}
                    onChange={e => protocol === "ssh" ? set("sshEnabled", e.target.checked) : setDesktop(protocol, "enabled", e.target.checked)} />
                    {t("connection.access.enable", { protocol: protocol.toUpperCase() })}</label>
                </div>
                <fieldset className="response-fields" disabled={!enabled || busy}>
                  {protocol === "novnc" ? <>
                    <Input label={t("connection.novnc.url")} value={form.novnc.url} onChange={v => setDesktop("novnc", "url", v)} placeholder="http://192.0.2.14:8006/" />
                    <p className="form-hint">{t("connection.novnc.description")}</p>
                  </> : protocol === "ssh" ? <SSHFields form={form} set={set} connections={connections} sshKeys={sshKeys} stored={!!initialValue} /> :
                    <DesktopFields form={form} protocol={protocol} set={(key, value) => setDesktop(protocol, key, value)} stored={!!initialValue?.[protocol]} />}
                </fieldset>
                <ConnectionTest protocol={protocol} action={action} success={success[protocol]} disabled={!enabled || busy} onTest={() => test(protocol)} />
              </section>;
            })}
            <section role="tabpanel" id={`${id}-tunnels-panel`} aria-labelledby={`${id}-tunnels-tab`} hidden={context !== "tunnels"}>
              <ConnectionTunnels connectionId={form.id} value={form.tunnels} onChange={value => set("tunnels", value)}
                disabled={saveAction.busy || Object.values(actions).some(action => action.busy)} onBusyChange={setTunnelsBusy} />
            </section>
          </div>
        </div>
      </div>

      <aside className="connection-preview-aside" aria-label="Connection Preview">
        <div className="connection-preview-label">Connection Preview</div>
        <h3 className="connection-preview-title">{form.name.trim() || "new-host"}</h3>
        <p className="connection-preview-sub">
          {context.toUpperCase()} · {(folders.find(f => f.id === form.folderId)?.name) || t("connection.noFolder")}
        </p>
        <div className="connection-preview-block">
          <span>{context === "ssh" ? "~/.ssh/config Entry" : "Session Summary"}</span>
          <pre>{sshConfigPreview}</pre>
        </div>
      </aside>
    </div>
    <ResponseMessage {...saveAction.response} />
    <div className="modal-footer">
      <button type="button" className="btn-secondary" disabled={busy} onClick={onCancel}>{t("common.cancel")}</button>
      <button type="button" className="btn-primary" disabled={busy} onClick={save}>{t("connection.save")}</button>
    </div>
  </div>;
}
