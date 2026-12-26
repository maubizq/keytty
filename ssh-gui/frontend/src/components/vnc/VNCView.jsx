import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, Maximize2, Unplug } from "lucide-react";
import RFB from "@novnc/novnc";
import { closeVNC } from "../../services/vnc";
import "./VNCView.css";

export default function VNCView({ session, active, setTabs, onDisconnect }) {
  const { t } = useTranslation();
  const screen = useRef(null);
  const viewerRef = useRef(null);
  const [status, setStatus] = useState("connecting");
  const [scaleViewport, setScaleViewport] = useState(true);
  const { id, url, token } = session;

  useEffect(() => {
    let dispose;
    const start = setTimeout(() => {
      let disposed = false;
      let finished = false;
      let viewer;
      let timeout;
      const socket = new WebSocket(url);
      const finish = (state) => {
        if (disposed || finished) return;
        finished = true;
        clearTimeout(timeout);
        setStatus(previous => previous === "error" ? previous : state);
        setTabs(tabs => tabs.map(tab => tab.id === id ? { ...tab, disconnected: true } : tab));
        void closeVNC(id).catch(() => {});
      };
      timeout = setTimeout(() => { socket.close(); finish("error"); }, 20000);
      socket.addEventListener("open", () => {
        if (disposed) return;
        // The ephemeral credential is sent as data, never in the URL.
        socket.send(token);
        try {
          viewer = new RFB(screen.current, socket);
          viewerRef.current = viewer;
          viewer.scaleViewport = scaleViewport;
          viewer.resizeSession = false;
          // Keep a visible pointer when the server sends an empty cursor.
          viewer.showDotCursor = true;
          viewer.addEventListener("connect", () => {
            clearTimeout(timeout);
            if (!disposed) setStatus("connected");
          });
          viewer.addEventListener("disconnect", event => finish(event.detail.clean ? "disconnected" : "error"));
          viewer.addEventListener("securityfailure", () => finish("error"));
        } catch {
          socket.close();
          finish("error");
        }
      }, { once: true });
      socket.addEventListener("error", () => finish("error"));
      socket.addEventListener("close", event => finish(event.wasClean ? "disconnected" : "error"));
      dispose = () => {
        disposed = true;
        clearTimeout(timeout);
        viewer?.disconnect();
        viewerRef.current = null;
        socket.close();
        void closeVNC(id).catch(() => {});
      };
    }, 0);
    return () => { clearTimeout(start); dispose?.(); };
  }, [id, url, token, setTabs]);

  useEffect(() => {
    if (viewerRef.current) {
      viewerRef.current.scaleViewport = scaleViewport;
    }
  }, [scaleViewport]);

  const protoLabel = (session.type || "vnc").toUpperCase();

  return (
    <section className="vnc-view" style={{ display: active ? "flex" : "none" }} aria-label={t(`connection.type.${session.type || "vnc"}`)}>
      <div className="desktop-viewer-toolbar">
        <div className="desktop-viewer-meta">
          <span className="desktop-proto-badge">{protoLabel}</span>
          <span className="desktop-host-label">{session.title}</span>
          <span className="desktop-status-pill">{t(`connection.vnc.${status}`)}</span>
        </div>
        <div className="desktop-viewer-actions">
          <button
            type="button"
            className={`desktop-tool-btn${scaleViewport ? " active" : ""}`}
            onClick={() => setScaleViewport((prev) => !prev)}
          >
            <Maximize2 size={13} />
            <span>{scaleViewport ? "Scale to Fit" : "1:1 Native"}</span>
          </button>
          <button
            type="button"
            className="desktop-tool-btn"
            disabled={status !== "connected"}
            onClick={() => viewerRef.current?.sendCtrlAltDel()}
          >
            <Keyboard size={13} />
            <span>Ctrl+Alt+Del</span>
          </button>
          {onDisconnect && (
            <button
              type="button"
              className="desktop-tool-btn danger"
              onClick={onDisconnect}
            >
              <Unplug size={13} />
              <span>{t("mobile.disconnect")}</span>
            </button>
          )}
        </div>
      </div>

      <div className="vnc-screen" ref={screen} />

      <footer className="desktop-viewer-footer">
        <span>{protoLabel} · WebSocket RFB</span>
        <span>{t(`connection.vnc.${status}`)}</span>
      </footer>
    </section>
  );
}
