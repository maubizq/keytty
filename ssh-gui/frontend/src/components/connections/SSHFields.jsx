import { useTranslation } from "react-i18next";
import { Input, Select } from "./ConnectionFields";
import { hasSSH } from "./connectionForm";

export default function SSHFields({ form, set, connections, sshKeys = [], stored }) {
  const { t } = useTranslation();
  const authMode =
    form.authType === "private_key"
      ? form.keyId
        ? `key:${form.keyId}`
        : "disk"
      : "password";

  const handleAuthModeChange = (mode) => {
    if (mode === "password") {
      set("authType", "password");
      set("keyId", null);
    } else if (mode === "disk") {
      set("authType", "private_key");
      set("keyId", null);
    } else if (mode.startsWith("key:")) {
      set("authType", "private_key");
      set("keyId", mode.slice(4));
    }
  };

  return <>
    <div className="form-grid-2">
      <Input label={t("connection.port")} type="number" min="1" max="65535" value={form.port} onChange={v => set("port", Number(v))} />
      <Select label={t("connection.jumpHost")} value={form.jumpHostId} onChange={v => set("jumpHostId", v || null)}>
        <option value="">{t("connection.direct")}</option>
        {connections.filter(c => c.id !== form.id && hasSSH(c)).map(c =>
          <option key={c.id} value={c.id}>{c.name} ({c.username}@{c.host}:{c.port})</option>)}
      </Select>
    </div>
    <div className="form-grid-2">
      <Input label={t("connection.username")} value={form.username} onChange={v => set("username", v)} />
      <Select label={t("connection.keychainLabel", "Keychain (SSH Key)")} value={authMode} onChange={handleAuthModeChange}>
        <option value="password">{t("connection.usePassword", "— None (use password) —")}</option>
        {sshKeys.map(k => (
          <option key={k.id} value={`key:${k.id}`}>
            {k.name} ({k.algorithm})
          </option>
        ))}
        <option value="disk">{t("connection.keyFileOnDisk")}</option>
      </Select>
    </div>
    {authMode === "password" && (
      <Input label={t("connection.password")} type="password" autoComplete="new-password" value={form.password}
        placeholder={stored && form.password == null ? t("connection.access.saved") : ""} onChange={v => set("password", v)} />
    )}
    {authMode === "disk" && <>
      <Input label={t("connection.privateKeyPath")} value={form.privateKeyPath} onChange={v => set("privateKeyPath", v)} placeholder="~/.ssh/id_ed25519" />
      <Input label={t("connection.passphrase")} type="password" autoComplete="new-password" value={form.passphrase}
        onChange={v => set("passphrase", v)} placeholder={stored && form.passphrase == null ? t("connection.access.saved") : t("connection.passphraseOptional")} />
    </>}
  </>;
}
