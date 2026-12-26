import { THEMES, getThemeById } from "./themes";

const KEY = "keytty-theme";
const LEGACY_KEY = "condui-theme";
const system = window.matchMedia("(prefers-color-scheme: dark)");
const validIds = new Set(["system", "light", "dark", ...THEMES.map((t) => t.id)]);
let preference = "keytty-dark";
const appliedInlineKeys = new Set();

try {
  const saved = localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY);
  if (validIds.has(saved)) {
    preference = saved;
  }
} catch (_) {}

export function getResolvedTheme(pref = preference) {
  if (pref === "system") {
    return getThemeById(system.matches ? "keytty-dark" : "keytty-light");
  }
  return getThemeById(pref);
}

export function getTerminalTheme() {
  return getResolvedTheme().terminal;
}

function applyTheme() {
  const preset = getResolvedTheme();
  const root = document.documentElement;
  root.dataset.theme = preset.mode;
  root.dataset.themePreset = preset.id;
  root.classList.toggle("dark", preset.mode === "dark");
  root.style.colorScheme = preset.mode;

  for (const key of appliedInlineKeys) {
    root.style.removeProperty(key);
  }
  appliedInlineKeys.clear();

  const setVar = (k, v) => {
    root.style.setProperty(k, v);
    appliedInlineKeys.add(k);
  };

  Object.entries(preset.vars).forEach(([k, v]) => setVar(k, v));

  // Keep Material 3 surface/accent tokens synced when using non-keytty color presets.
  if (preset.id !== "keytty-dark" && preset.id !== "keytty-light") {
    setVar("--surface", preset.vars["--bg-base"]);
    setVar("--surface-dim", preset.vars["--bg-base"]);
    setVar("--surface-bright", preset.vars["--bg-hover"]);
    setVar("--surface-lowest", preset.vars["--bg-base"]);
    setVar("--surface-low", preset.vars["--bg-surface"]);
    setVar("--surface-container", preset.vars["--bg-elevated"]);
    setVar("--surface-high", preset.vars["--bg-hover"]);
    setVar("--surface-highest", preset.vars["--bg-hover"]);
    setVar("--surface-variant", preset.vars["--border"]);
    setVar("--on-surface", preset.vars["--text-primary"]);
    setVar("--on-surface-variant", preset.vars["--text-secondary"]);
    setVar("--outline", preset.vars["--text-muted"]);
    setVar("--outline-variant", preset.vars["--border"]);
    setVar("--primary", preset.vars["--accent"]);
    setVar("--primary-hover", preset.vars["--accent-hover"]);
    setVar("--on-primary", preset.vars["--accent-ink"]);
    setVar("--primary-container", preset.vars["--accent-hover"]);
    setVar("--on-primary-container", preset.vars["--accent-ink"]);
    setVar("--primary-rgb", preset.vars["--accent-rgb"]);
    setVar("--secondary", preset.vars["--text-secondary"]);
    setVar("--on-secondary", preset.vars["--bg-base"]);
    setVar("--secondary-container", preset.vars["--accent-dim"]);
    setVar("--on-secondary-container", preset.vars["--accent"]);
    setVar("--tertiary", preset.vars["--accent"]);
    setVar("--on-tertiary", preset.vars["--accent-ink"]);
    setVar("--tertiary-container", preset.vars["--accent-dim"]);
    setVar("--on-tertiary-container", preset.vars["--accent"]);
    setVar("--accent-soft", preset.vars["--accent-dim"]);
    setVar("--accent-border", `rgba(${preset.vars["--accent-rgb"]}, 0.35)`);
  }
}

export function getTheme() {
  return preference;
}

export function setTheme(value) {
  if (!validIds.has(value)) return;
  preference = value;
  try {
    localStorage.setItem(KEY, value);
  } catch (_) {}
  applyTheme();
  window.dispatchEvent(new Event("themechange"));
}

export function toggleLightDark() {
  const current = getResolvedTheme();
  setTheme(current.mode === "dark" ? "keytty-light" : "keytty-dark");
}

export { THEMES };

system.addEventListener("change", () => {
  applyTheme();
  window.dispatchEvent(new Event("themechange"));
});

window.addEventListener("storage", (event) => {
  if (event.key !== KEY && event.key !== LEGACY_KEY && event.key !== null) return;
  const val = event.newValue;
  preference = validIds.has(val) ? val : "keytty-dark";
  applyTheme();
  window.dispatchEvent(new Event("themechange"));
});

applyTheme();
