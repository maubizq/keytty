import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Fingerprint, KeyRound, Lock, Moon, Sun } from "lucide-react";
import {
  GetSecurityStatus,
  IsVaultSetup,
  SetupMasterPassword,
  UnlockVault,
  UnlockVaultWithPIN,
  UnlockVaultWithWindowsHello,
} from "../../../bindings/ssh-gui/app";
import keyttyIcon from "../../assets/images/keytty-icon.png";
import { getResolvedTheme, toggleLightDark } from "../../services/theme";
import { useTranslation } from "react-i18next";

export default function VaultUnlock({ onUnlocked }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState("loading");
  const [method, setMethod] = useState("password");
  const [security, setSecurity] = useState(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [helloLoading, setHelloLoading] = useState(false);
  const [isDark, setIsDark] = useState(() => getResolvedTheme().mode === "dark");
  const autoHelloRef = useRef(false);

  useEffect(() => {
    const sync = () => setIsDark(getResolvedTheme().mode === "dark");
    window.addEventListener("themechange", sync);
    return () => window.removeEventListener("themechange", sync);
  }, []);

  const loadStatus = async (isCancelled = () => false) => {
    try {
      const status = await GetSecurityStatus();
      if (isCancelled()) return;
      setSecurity(status);
      if (!status?.vaultSetup) {
        setMode("setup");
        return;
      }
      setMode("unlock");
      if (status.pinEnabled && !status.pinLockedOut) {
        setMethod("pin");
      } else {
        setMethod("password");
      }
      if (status.windowsHelloEnabled && status.windowsHelloAvailable && !autoHelloRef.current) {
        autoHelloRef.current = true;
        handleHelloUnlock();
      }
    } catch {
      if (isCancelled()) return;
      IsVaultSetup()
        .then((isSetup) => setMode(isSetup ? "unlock" : "setup"))
        .catch(() => setMode("setup"));
    }
  };

  useEffect(() => {
    let cancelled = false;
    loadStatus(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSetup = async (e) => {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError(t("vault.passwordMinError"));
      return;
    }
    if (password !== confirm) {
      setError(t("vault.passwordMismatch"));
      return;
    }
    setLoading(true);
    try {
      await SetupMasterPassword(password);
      onUnlocked();
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || t("vault.setupFailed"));
    } finally {
      setLoading(false);
    }
  };

  const handleUnlock = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (method === "pin") {
        await UnlockVaultWithPIN(pin);
      } else {
        await UnlockVault(password);
      }
      onUnlocked();
    } catch (err) {
      const message = typeof err === "string" ? err : err?.message || "";
      if (method === "pin") {
        setPin("");
        const nextStatus = await GetSecurityStatus().catch(() => null);
        if (nextStatus) {
          setSecurity(nextStatus);
          if (nextStatus.pinLockedOut) {
            setMethod("password");
          }
        }
        setError(message || t("vault.incorrectPin"));
      } else {
        setError(message || t("vault.incorrectPassword"));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleHelloUnlock = async () => {
    setError("");
    setHelloLoading(true);
    try {
      await UnlockVaultWithWindowsHello();
      onUnlocked();
    } catch (err) {
      setError(typeof err === "string" ? err : err?.message || t("vault.helloFailed"));
    } finally {
      setHelloLoading(false);
    }
  };

  if (mode === "loading") {
    return (
      <div className="vault-screen">
        <div style={{ color: "var(--on-surface-variant)", fontSize: 13 }}>{t("common.loading")}</div>
      </div>
    );
  }

  const busy = loading || helloLoading;
  const showPinSwitch = !!security?.pinEnabled;
  const showHello = !!security?.windowsHelloEnabled && !!security?.windowsHelloAvailable;

  return (
    <div className="vault-screen-shell">
      <header className="vault-topbar">
        <div className="vault-topbar-brand">
          <img src={keyttyIcon} alt="keytty" draggable={false} />
          <span>keytty</span>
        </div>
        <div className="vault-topbar-actions">
          <button
            type="button"
            className="topbar-util-btn"
            aria-label="Toggle dark mode"
            onClick={toggleLightDark}
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <span className="vault-locked-pill">
            <Lock size={13} />
            <span>{mode === "setup" ? "Setup Vault" : "Vault Locked"}</span>
          </span>
        </div>
      </header>

      <div className="vault-screen">
        <section className="vault-card" aria-labelledby="vault-lock-heading">
          <div className="vault-card-brand">
            <div className="vault-avatar-wrap">
              <img src={keyttyIcon} alt="keytty" draggable={false} />
              <span className="vault-avatar-lock" aria-hidden="true">
                <Lock size={12} />
              </span>
            </div>
            <h1 id="vault-lock-heading" className="vault-title">
              {mode === "setup" ? t("vault.createTitle") : t("vault.unlockTitle")}
            </h1>
            <p className="vault-subtitle">
              {mode === "setup" ? (
                <>
                  {t("vault.createDescription")}
                  <strong>{t("vault.cannotRecover")}</strong>
                </>
              ) : method === "pin" ? (
                t("vault.unlockPinDescription")
              ) : (
                t("vault.unlockDescription")
              )}
            </p>
          </div>

          {mode === "setup" ? (
            <form onSubmit={handleSetup} className="vault-form">
              <input
                className="modern-input"
                type="password"
                placeholder={t("vault.masterPasswordMin")}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
              />
              <input
                className="modern-input"
                type="password"
                placeholder={t("vault.confirmPassword")}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
              {error && <div className="vault-error">{error}</div>}
              <button className="btn-primary vault-submit-btn" type="submit" disabled={busy}>
                {loading ? t("vault.settingUp") : t("vault.create")}
              </button>
            </form>
          ) : (
            <>
              {showPinSwitch && (
                <div className="vault-method-tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={method === "password"}
                    className={`vault-method-tab${method === "password" ? " active" : ""}`}
                    disabled={busy}
                    onClick={() => {
                      setMethod("password");
                      setError("");
                    }}
                  >
                    {t("vault.methodPassword")}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={method === "pin"}
                    className={`vault-method-tab${method === "pin" ? " active" : ""}`}
                    disabled={busy || security?.pinLockedOut}
                    onClick={() => {
                      setMethod("pin");
                      setError("");
                    }}
                  >
                    {t("vault.methodPin")}
                  </button>
                </div>
              )}

              <form onSubmit={handleUnlock} className="vault-form">
                {method === "pin" ? (
                  <div className="vault-input-group">
                    <KeyRound size={15} className="vault-input-icon" aria-hidden="true" />
                    <input
                      key="pin-input"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={12}
                      placeholder={t("vault.pinPlaceholder")}
                      value={pin}
                      onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                      autoFocus
                    />
                  </div>
                ) : (
                  <div className="vault-input-group">
                    <KeyRound size={15} className="vault-input-icon" aria-hidden="true" />
                    <input
                      key="password-input"
                      type={showPassword ? "text" : "password"}
                      placeholder={t("vault.masterPassword")}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="vault-vis-btn"
                      aria-label={showPassword ? "Hide passphrase" : "Show passphrase"}
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                )}

                {security?.pinLockedOut && method === "password" && (
                  <div className="vault-error">{t("vault.pinLockedOut")}</div>
                )}
                {error && <div className="vault-error">{error}</div>}

                <button
                  className="btn-primary vault-submit-btn"
                  type="submit"
                  disabled={busy || (method === "pin" ? pin.length < 4 : !password)}
                >
                  {loading ? t("vault.unlocking") : t("vault.unlock")}
                </button>

                {showHello && (
                  <button
                    type="button"
                    className="btn-secondary vault-hello-btn"
                    disabled={busy}
                    onClick={handleHelloUnlock}
                  >
                    <Fingerprint size={15} aria-hidden="true" />
                    <span>{helloLoading ? t("vault.helloWaiting") : t("vault.unlockWithHello")}</span>
                  </button>
                )}
              </form>
            </>
          )}

          <div className="vault-meta-footer">
            <span>Argon2id + AES-GCM · Local</span>
            <span>
              {security?.autoLockMinutes > 0
                ? `Auto-locks in ${security.autoLockMinutes}m`
                : "Auto-lock off"}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
