import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Download, Fingerprint, Lock, Search } from "lucide-react";
import {
  CheckForUpdates,
  DisableVaultLock,
  DisableVaultPIN,
  DisableWindowsHello,
  EnableVaultLock,
  EnableVaultPIN,
  EnableWindowsHello,
  GetAppVersion,
  GetSecurityStatus,
  LockVault,
  SetAutoLockMinutes,
} from "../../../bindings/ssh-gui/app";
import KeyttySelect from "../common/KeyttySelect";
import LanguageSwitcher from "../common/LanguageSwitcher";
import ThemeSwitcher from "../common/ThemeSwitcher";
import SettingsSidebar from "./SettingsSidebar";
import { THEMES, getResolvedTheme, getTheme, setTheme } from "../../services/theme";

export default function AccountModal({ inline = false, onClose, onLock }) {
  const { t } = useTranslation();
  const [section, setSection] = useState("appearance");
  const [appVersion, setAppVersion] = useState("");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState("");

  const [currentTheme, setCurrentTheme] = useState(getTheme);
  const [resolvedTheme, setResolvedTheme] = useState(getResolvedTheme);
  const [themeQuery, setThemeQuery] = useState("");
  const [polarityFilter, setPolarityFilter] = useState("all");

  const [security, setSecurity] = useState(null);
  const [lockPassword, setLockPassword] = useState("");
  const [lockConfirm, setLockConfirm] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityError, setSecurityError] = useState("");
  const [securitySuccess, setSecuritySuccess] = useState("");

  const refreshSecurity = async () => {
    try {
      const status = await GetSecurityStatus();
      setSecurity(status);
    } catch (_) {}
  };

  useEffect(() => {
    GetAppVersion().then(setAppVersion).catch(() => {});
    refreshSecurity();
  }, []);

  useEffect(() => {
    const sync = () => {
      setCurrentTheme(getTheme());
      setResolvedTheme(getResolvedTheme());
    };
    window.addEventListener("themechange", sync);
    return () => window.removeEventListener("themechange", sync);
  }, []);

  useEffect(() => {
    if (section === "security") {
      refreshSecurity();
    }
  }, [section]);

  const filteredThemes = useMemo(() => {
    const q = themeQuery.trim().toLowerCase();
    return THEMES.filter((preset) => {
      if (polarityFilter !== "all" && preset.mode !== polarityFilter) return false;
      if (!q) return true;
      return preset.name.toLowerCase().includes(q) || preset.id.toLowerCase().includes(q);
    });
  }, [themeQuery, polarityFilter]);

  const handleUpdates = async () => {
    setUpdateMsg("");
    setCheckingUpdate(true);
    try {
      await CheckForUpdates();
    } catch (err) {
      setUpdateMsg(t("account.updateCheckFailed", { error: typeof err === "string" ? err : err?.message }));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const runSecurityAction = async (fn, successKey) => {
    setSecurityError("");
    setSecuritySuccess("");
    setSecurityBusy(true);
    try {
      await fn();
      await refreshSecurity();
      if (successKey) setSecuritySuccess(t(successKey));
    } catch (err) {
      setSecurityError(typeof err === "string" ? err : err?.message || t("vault.setupFailed"));
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleSavePIN = async (e) => {
    e.preventDefault();
    setSecurityError("");
    setSecuritySuccess("");
    if (!/^\d{4,12}$/.test(pin)) {
      setSecurityError(t("settings.security.pinInvalid"));
      return;
    }
    if (pin !== confirmPin) {
      setSecurityError(t("settings.security.pinMismatch"));
      return;
    }
    await runSecurityAction(async () => {
      await EnableVaultPIN(pin);
      setPin("");
      setConfirmPin("");
    }, "settings.security.pinUpdated");
  };

  const handleLockNow = async () => {
    await LockVault();
    onLock?.();
  };

  const handleEnableLock = async (e) => {
    e.preventDefault();
    setSecurityError("");
    setSecuritySuccess("");
    if (lockPassword.length < 8) {
      setSecurityError(t("vault.passwordMinError"));
      return;
    }
    if (lockPassword !== lockConfirm) {
      setSecurityError(t("vault.passwordMismatch"));
      return;
    }
    await runSecurityAction(async () => {
      await EnableVaultLock(lockPassword);
      setLockPassword("");
      setLockConfirm("");
    }, "settings.security.vaultLockEnabledMsg");
  };

  const securityContent = (
    <>
      <div className="settings-group">
        <Row
          title={
            <>
              {t("settings.security.vaultLockTitle")}{" "}
              <span className={`security-status-badge${security?.lockEnabled ? " active" : ""}`}>
                {security?.lockEnabled ? t("settings.security.active") : t("settings.security.inactive")}
              </span>
            </>
          }
          text={security?.lockEnabled ? t("settings.security.vaultLockEnabledDesc") : t("settings.security.vaultLockDisabledDesc")}
        >
          {security?.lockEnabled ? (
            <button
              type="button"
              className="btn-secondary btn-sm"
              disabled={securityBusy}
              onClick={() => runSecurityAction(DisableVaultLock, "settings.security.vaultLockDisabledMsg")}
            >
              {t("settings.security.vaultLockDisable")}
            </button>
          ) : security?.hasMasterPassword ? (
            <button
              type="button"
              className="btn-primary btn-sm"
              disabled={securityBusy}
              onClick={() => runSecurityAction(() => EnableVaultLock(""), "settings.security.vaultLockEnabledMsg")}
            >
              {t("settings.security.vaultLockEnable")}
            </button>
          ) : (
            <form onSubmit={handleEnableLock} className="security-pin-form">
              <div className="security-pin-inputs">
                <input
                  className="modern-input"
                  type="password"
                  placeholder={t("vault.masterPasswordMin")}
                  value={lockPassword}
                  disabled={securityBusy}
                  onChange={(e) => setLockPassword(e.target.value)}
                />
                <input
                  className="modern-input"
                  type="password"
                  placeholder={t("vault.confirmPassword")}
                  value={lockConfirm}
                  disabled={securityBusy}
                  onChange={(e) => setLockConfirm(e.target.value)}
                />
              </div>
              <button type="submit" className="btn-primary btn-sm" disabled={securityBusy || lockPassword.length < 8}>
                {t("settings.security.vaultLockEnable")}
              </button>
            </form>
          )}
        </Row>

        {security?.lockEnabled && (
          <>
            <Row title={t("settings.security.lockNowTitle")} text={t("settings.security.lockNowDescription")}>
              <button type="button" className="btn-secondary btn-sm security-icon-btn" onClick={handleLockNow} disabled={securityBusy}>
                <Lock size={13} aria-hidden="true" />
                <span>{t("settings.security.lockNowBtn")}</span>
              </button>
            </Row>

            <Row title={t("settings.security.autoLockTitle")} text={t("settings.security.autoLockDescription")}>
              <KeyttySelect
                className="security-auto-lock-select"
                value={security?.autoLockMinutes ?? 15}
                disabled={securityBusy}
                onChange={(val) => runSecurityAction(() => SetAutoLockMinutes(Number(val)))}
              >
                <option value={0}>{t("settings.security.autoLockOff")}</option>
                <option value={1}>{t("settings.security.autoLockMinutes", { count: 1 })}</option>
                <option value={5}>{t("settings.security.autoLockMinutes", { count: 5 })}</option>
                <option value={15}>{t("settings.security.autoLockMinutes", { count: 15 })}</option>
                <option value={30}>{t("settings.security.autoLockMinutes", { count: 30 })}</option>
                <option value={60}>{t("settings.security.autoLockHour")}</option>
              </KeyttySelect>
            </Row>

            <Row
              title={
                <>
                  {t("settings.security.pinTitle")}{" "}
                  <span className={`security-status-badge${security?.pinEnabled ? " active" : ""}`}>
                    {security?.pinEnabled ? t("settings.security.active") : t("settings.security.inactive")}
                  </span>
                </>
              }
              text={security?.pinEnabled ? t("settings.security.pinEnabledDescription") : t("settings.security.pinDisabledDescription")}
            >
              <form onSubmit={handleSavePIN} className="security-pin-form">
                <div className="security-pin-inputs">
                  <input
                    className="modern-input"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={12}
                    placeholder={t("settings.security.pinPlaceholder")}
                    value={pin}
                    disabled={securityBusy}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                  />
                  <input
                    className="modern-input"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={12}
                    placeholder={t("settings.security.pinConfirmPlaceholder")}
                    value={confirmPin}
                    disabled={securityBusy}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
                  />
                </div>
                <div className="security-row-actions">
                  <button type="submit" className="btn-primary btn-sm" disabled={securityBusy || pin.length < 4}>
                    {security?.pinEnabled ? t("settings.security.pinUpdate") : t("settings.security.pinSet")}
                  </button>
                  {security?.pinEnabled && (
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      disabled={securityBusy}
                      onClick={() => runSecurityAction(DisableVaultPIN, "settings.security.pinDisabled")}
                    >
                      {t("settings.security.pinDisable")}
                    </button>
                  )}
                </div>
              </form>
            </Row>

            <Row
              title={
                <>
                  {t("settings.security.helloTitle")}{" "}
                  <span className={`security-status-badge${security?.windowsHelloEnabled ? " active" : ""}`}>
                    {security?.windowsHelloEnabled ? t("settings.security.active") : t("settings.security.inactive")}
                  </span>
                </>
              }
              text={
                security?.windowsHelloAvailable
                  ? t("settings.security.helloAvailable", { status: security.windowsHelloStatus })
                  : t("settings.security.helloUnavailable", { status: security?.windowsHelloStatus || "Unavailable" })
              }
            >
              {security?.windowsHelloEnabled ? (
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  disabled={securityBusy}
                  onClick={() => runSecurityAction(DisableWindowsHello, "settings.security.helloDisabledMsg")}
                >
                  {t("settings.security.helloDisable")}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-secondary btn-sm security-icon-btn"
                  disabled={securityBusy || !security?.windowsHelloAvailable}
                  onClick={() => runSecurityAction(EnableWindowsHello, "settings.security.helloEnabledMsg")}
                >
                  <Fingerprint size={14} aria-hidden="true" />
                  <span>{t("settings.security.helloEnable")}</span>
                </button>
              )}
            </Row>
          </>
        )}
      </div>

      {securityError && <div className="vault-error" style={{ marginTop: 14 }}>{securityError}</div>}
      {securitySuccess && <div className="vault-success" style={{ marginTop: 14 }}>{securitySuccess}</div>}
    </>
  );

  if (inline) {
    const termPreview = resolvedTheme.terminal;
    return (
      <div className="settings-inline-page">
        <div className="settings-inline-head">
          <div>
            <h1>Settings &amp; Theme Preferences</h1>
            <p>Customize workspace appearance, terminal color schemes, and vault security.</p>
          </div>
          <button type="button" className="btn-primary hosts-action-btn" onClick={onClose}>
            {t("common.done")}
          </button>
        </div>

        <div className="settings-inline-tabs" role="tablist">
          {[
            { id: "appearance", label: t("settings.sections.appearance") },
            { id: "security", label: t("settings.sections.security") },
            { id: "updates", label: t("settings.sections.updates"), badge: appVersion || null },
          ].map((tabItem) => (
            <button
              key={tabItem.id}
              type="button"
              role="tab"
              aria-selected={section === tabItem.id}
              className={`settings-inline-tab${section === tabItem.id ? " active" : ""}`}
              onClick={() => setSection(tabItem.id)}
            >
              <span>{tabItem.label}</span>
              {tabItem.badge && <span className="settings-inline-version">{tabItem.badge}</span>}
            </button>
          ))}
        </div>

        {section === "appearance" && (
          <div className="settings-inline-stack">
            <section className="settings-inline-card">
              <div className="settings-inline-card-head">
                <h2>Workspace Appearance</h2>
                <span>Controls app chrome polarity</span>
              </div>

              <div className="settings-polarity-grid">
                {[
                  { id: "system", label: t("settings.theme.system"), note: "Auto" },
                  { id: "keytty-light", label: t("settings.theme.light"), note: "Mineral Light" },
                  { id: "keytty-dark", label: t("settings.theme.dark"), note: "Slate Dark" },
                ].map((opt) => {
                  const active = currentTheme === opt.id || (opt.id === "keytty-light" && currentTheme === "light") || (opt.id === "keytty-dark" && currentTheme === "dark");
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`settings-polarity-card${active ? " active" : ""}`}
                      onClick={() => setTheme(opt.id)}
                    >
                      <strong>{opt.label}</strong>
                      <span>{active ? t("settings.security.active") : opt.note}</span>
                    </button>
                  );
                })}
              </div>

              <div className="settings-inline-split">
                <div className="settings-inline-row-item">
                  <div>
                    <strong>{t("settings.language")}</strong>
                    <span>{t("settings.languageDescription")}</span>
                  </div>
                  <LanguageSwitcher />
                </div>

                <div className="settings-inline-row-item">
                  <div>
                    <strong>{t("settings.appVersion")}</strong>
                    <span>{appVersion ? t("account.version", { version: appVersion }) : t("common.loading")}</span>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={handleUpdates}
                    disabled={checkingUpdate}
                  >
                    <Download size={13} />
                    <span>{checkingUpdate ? t("account.checkingForUpdates") : t("account.checkForUpdates")}</span>
                  </button>
                </div>
              </div>
              {updateMsg && <div className="vault-error">{updateMsg}</div>}
            </section>

            <section className="settings-inline-card">
              <div className="settings-inline-card-head">
                <div>
                  <h2>Terminal Color Schemes</h2>
                  <span>16-color ANSI presets with live terminal preview · Fira Code</span>
                </div>
              </div>

              <div className="keychain-filter-bar">
                <div className="keychain-search-box">
                  <Search size={14} />
                  <input
                    type="search"
                    value={themeQuery}
                    onChange={(e) => setThemeQuery(e.target.value)}
                    placeholder="Filter themes (e.g. Tokyo, Nord)..."
                  />
                </div>
                <div className="keychain-filter-tabs">
                  {[
                    { id: "all", label: `All (${THEMES.length})` },
                    { id: "dark", label: t("settings.theme.dark") },
                    { id: "light", label: t("settings.theme.light") },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`keychain-filter-tab${polarityFilter === f.id ? " active" : ""}`}
                      onClick={() => setPolarityFilter(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-schemes-split">
                <div className="settings-schemes-grid">
                  {filteredThemes.map((preset) => {
                    const active = resolvedTheme.id === preset.id && currentTheme !== "system";
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={`settings-scheme-btn${active ? " active" : ""}`}
                        onClick={() => setTheme(preset.id)}
                      >
                        <span className="settings-scheme-name">
                          {active && <Check size={13} />}
                          <span>{preset.name}</span>
                        </span>
                        <span className="settings-scheme-dots" aria-hidden="true">
                          <span style={{ background: preset.preview[0] }} />
                          <span style={{ background: preset.preview[1] }} />
                          <span style={{ background: preset.preview[2] }} />
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div
                  className="settings-terminal-preview"
                  style={{
                    backgroundColor: termPreview.background,
                    color: termPreview.foreground,
                    borderColor: resolvedTheme.vars["--border"],
                  }}
                >
                  <div
                    className="settings-terminal-preview-head"
                    style={{ borderColor: resolvedTheme.vars["--border"] }}
                  >
                    <span style={{ color: termPreview.cyan }}>ubuntu@prod-api-01:~</span>
                    <span style={{ color: termPreview.brightBlack }}>{resolvedTheme.name}</span>
                  </div>
                  <p><span style={{ color: termPreview.green }}>$</span> uname -sr &amp;&amp; uptime</p>
                  <p style={{ color: termPreview.brightBlack }}>Linux 6.8.0-45-generic · up 42 days, 11:04</p>
                  <p><span style={{ color: termPreview.green }}>$</span> systemctl is-active keytty-agent</p>
                  <p style={{ color: termPreview.cyan }}>active (running)</p>
                </div>
              </div>
            </section>
          </div>
        )}

        {section === "security" && (
          <section className="settings-inline-card">
            <div className="settings-inline-card-head">
              <h2>{t("settings.sections.security")}</h2>
              <span>{t("settings.securityDescription")}</span>
            </div>
            {securityContent}
          </section>
        )}

        {section === "updates" && (
          <section className="settings-inline-card">
            <div className="settings-inline-card-head">
              <h2>{t("settings.sections.updates")}</h2>
              <span>{t("settings.updatesDescription")}</span>
            </div>
            <div className="settings-group">
              <Row title={t("settings.appVersion")} text={appVersion ? t("account.version", { version: appVersion }) : t("common.loading")}>
                <button className="btn-secondary btn-sm" onClick={handleUpdates} disabled={checkingUpdate}>
                  {checkingUpdate ? t("account.checkingForUpdates") : t("account.checkForUpdates")}
                </button>
              </Row>
            </div>
            {updateMsg && <div className="vault-error">{updateMsg}</div>}
          </section>
        )}
      </div>
    );
  }

  const pages = {
    appearance: (
      <>
        <Header title={t("settings.sections.appearance")} text={t("settings.appearanceDescription")} />
        <div className="settings-group">
          <Row title={t("settings.theme.title")} text={t("settings.theme.description")} className="settings-row-stack">
            <ThemeSwitcher />
          </Row>
          <Row title={t("settings.language")} text={t("settings.languageDescription")}>
            <LanguageSwitcher />
          </Row>
        </div>
      </>
    ),
    security: (
      <>
        <Header title={t("settings.sections.security")} text={t("settings.securityDescription")} />
        {securityContent}
      </>
    ),
    updates: (
      <>
        <Header title={t("settings.sections.updates")} text={t("settings.updatesDescription")} />
        <div className="settings-group">
          <Row title={t("settings.appVersion")} text={appVersion ? t("account.version", { version: appVersion }) : t("common.loading")}>
            <button className="btn-secondary btn-sm" onClick={handleUpdates} disabled={checkingUpdate}>
              {checkingUpdate ? t("account.checkingForUpdates") : t("account.checkForUpdates")}
            </button>
          </Row>
        </div>
        {updateMsg && <div className="vault-error">{updateMsg}</div>}
      </>
    ),
  };

  return (
    <div className="settings-modal">
      <SettingsSidebar activeSection={section} onSelect={setSection} t={t} />
      <section className="settings-content">
        <div className="settings-content-body">{pages[section]}</div>
        <footer className="settings-footer">
          <button className="btn-primary" onClick={onClose}>{t("common.done")}</button>
        </footer>
      </section>
    </div>
  );
}

function Header({ title, text }) {
  return (
    <header className="settings-section-header">
      <h1>{title}</h1>
      <p>{text}</p>
    </header>
  );
}

function Row({ title, text, children, className }) {
  return (
    <div className={`settings-row ${className || ""}`}>
      <div>
        <strong>{title}</strong>
        <span>{text}</span>
      </div>
      {children}
    </div>
  );
}
