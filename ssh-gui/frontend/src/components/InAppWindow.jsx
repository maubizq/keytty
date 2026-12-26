import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { FileText, X, Home } from "lucide-react";
import { useInAppWindows, activateInAppWindow, closeInAppWindow } from "../inAppWindow";

export function InAppWindowTabs({ sessionNames = {} }) {
  const { t } = useTranslation();
  const { windows, activeId } = useInAppWindows();
  useEffect(() => {
    document.querySelector(".inapp-tab.active")?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [activeId, windows.length]);
  if (!windows.length) return null;
  return (
    <div className="inapp-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        aria-selected={activeId === null}
        className={`inapp-tab${activeId === null ? " active" : ""}`}
        onClick={() => activateInAppWindow(null)}
      >
        <Home size={13} />
        <span className="inapp-tab-label">{t("windows.main")}</span>
      </button>
      {windows.map((w) => (
        <div key={w.id} className={`inapp-tab${activeId === w.id ? " active" : ""}`}>
          <button type="button" role="tab" aria-selected={activeId === w.id} onClick={() => activateInAppWindow(w.id)}>
            <FileText size={13} />
            <span className="inapp-tab-text">
              <span className="inapp-tab-label">{w.title}</span>
              {sessionNames[w.sessionID] && <small className="inapp-tab-sub">{sessionNames[w.sessionID]}</small>}
            </span>
          </button>
          <button type="button" className="inapp-tab-close" aria-label={t("windows.close")} onClick={() => closeInAppWindow(w.id)}>
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

export default function InAppWindowHost() {
  const { windows, activeId } = useInAppWindows();
  if (!windows.length) return null;
  return (
    <>
      {windows.map((w) => (
        <div key={w.id} className="inapp-window" hidden={activeId !== w.id}>
          {w.kind === "url" && <iframe title={w.title} src={w.url} />}
        </div>
      ))}
    </>
  );
}
