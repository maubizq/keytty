import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Events } from "@wailsio/runtime";
import { Maximize2, Unplug } from "lucide-react";
import { closeRDP, getRDPFrame } from "../../services/rdp";
import { bindRDPInput } from "./rdpInput";
import "./RDPView.css";

export default function RDPView({ session, active, setTabs, onDisconnect }) {
  const { t } = useTranslation();
  const canvas = useRef(null);
  const input = useRef(null);
  const [ready, setReady] = useState(false);
  const [scaleToFit, setScaleToFit] = useState(true);
  const [dimensions, setDimensions] = useState({ width: 1280, height: 720 });
  const id = session.id;

  useEffect(() => {
    let cleanup;
    const start = setTimeout(() => {
      let disposed = false, finished = false, drawing = false, isReady = false, pending, sequence = 0;
      const target = canvas.current;
      const finish = () => {
        if (disposed || finished) return;
        finished = true;
        setTabs(tabs => tabs.map(tab => tab.id === id ? { ...tab, disconnected: true } : tab));
        void closeRDP(id).catch(() => {});
      };
      const draw = () => {
        if (disposed || drawing || !pending) return;
        const frame = pending; pending = undefined; drawing = true;
        const image = new Image();
        image.onload = () => {
          if (disposed) return;
          if (target.width !== frame.width || target.height !== frame.height) {
            target.width = frame.width;
            target.height = frame.height;
            setDimensions({ width: frame.width, height: frame.height });
          }
          target.getContext("2d").drawImage(image, 0, 0);
          if (!isReady) {
            isReady = true;
            setReady(true);
          }
          drawing = false;
          draw();
        };
        image.onerror = finish;
        image.src = `data:${frame.mime || "image/png"};base64,${frame.image}`;
      };
      const receive = frame => {
        if (disposed || finished || !frame || frame.sessionId !== id) return;
        if (frame.cursor) target.style.cursor = frame.cursor;
        if (!frame.image || frame.sequence <= sequence) return;
        sequence = frame.sequence; pending = frame; draw();
      };
      const offFrame = Events.On("rdp-frame", event => receive(event.data));
      const offCursor = Events.On("rdp-cursor", event => {
        if (event.data?.sessionId === id && !disposed) target.style.cursor = event.data.cursor || "default";
      });
      input.current = bindRDPInput(target, id, finish);
      getRDPFrame(id).then(receive).catch(finish);
      cleanup = () => {
        disposed = true; offFrame(); offCursor(); input.current?.dispose(); input.current = null;
        void closeRDP(id).catch(() => {});
      };
    }, 0);
    return () => { clearTimeout(start); cleanup?.(); };
  }, [id, setTabs]);

  useEffect(() => {
    if (!active) { input.current?.release(); canvas.current?.blur(); }
  }, [active]);

  return (
    <section className="rdp-view" style={{ display: active ? "flex" : "none" }} aria-label={t("connection.type.rdp")}>
      <div className="desktop-viewer-toolbar">
        <div className="desktop-viewer-meta">
          <span className="desktop-proto-badge">RDP</span>
          <span className="desktop-host-label">{session.title}</span>
          <span className="desktop-status-pill">
            {ready ? `${dimensions.width}×${dimensions.height}` : t("connection.rdp.connecting")}
          </span>
        </div>
        <div className="desktop-viewer-actions">
          <button
            type="button"
            className={`desktop-tool-btn${scaleToFit ? " active" : ""}`}
            onClick={() => setScaleToFit((prev) => !prev)}
          >
            <Maximize2 size={13} />
            <span>{scaleToFit ? "Scale to Fit" : "1:1 Native"}</span>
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

      <div className={`desktop-canvas-stage${scaleToFit ? "" : " native-scroll"}`}>
        {!ready && <div className="rdp-status" role="status">{t("connection.rdp.connecting")}</div>}
        <canvas ref={canvas} width="1280" height="720" tabIndex={0} aria-label={t("connection.rdp.screen")} />
      </div>

      <footer className="desktop-viewer-footer">
        <span>RDP · TLS + NLA</span>
        <span>{dimensions.width}×{dimensions.height} · 32-bit</span>
      </footer>
    </section>
  );
}
