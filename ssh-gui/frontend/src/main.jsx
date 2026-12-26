import React, { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./platform";
import "./services/theme";
import "./style.css";
import "./components/Layout.css";
import "./styles/tokens.css";
import "./styles/new-ui.css";
import "./mobile.css";
import "./i18n";

const App = lazy(() => import("./App"));

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Suspense
      fallback={
        <div
          role="status"
          style={{
            width: "100vw",
            height: "100vh",
            display: "grid",
            placeItems: "center",
            background: "var(--bg-base, #090b0d)",
            color: "var(--accent, #6ee7c8)",
            fontFamily: "var(--font-mono, monospace)",
            fontSize: 13,
            letterSpacing: "0.04em",
          }}
        >
          keytty
        </div>
      }
    >
      <App />
    </Suspense>
  </React.StrictMode>
);
