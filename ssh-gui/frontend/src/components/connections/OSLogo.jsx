import ProtocolIcon from "./ProtocolIcon";

const OS_META = {
  ubuntu: {
    label: "Ubuntu",
    color: "#f97316",
    bg: "rgba(233, 84, 32, 0.16)",
    border: "rgba(233, 84, 32, 0.38)",
  },
  debian: {
    label: "Debian",
    color: "#ec4899",
    bg: "rgba(215, 10, 83, 0.16)",
    border: "rgba(215, 10, 83, 0.38)",
  },
  rhel: {
    label: "Red Hat",
    color: "#ef4444",
    bg: "rgba(238, 0, 0, 0.15)",
    border: "rgba(238, 0, 0, 0.35)",
  },
  centos: {
    label: "CentOS",
    color: "#f59e0b",
    bg: "rgba(245, 158, 11, 0.15)",
    border: "rgba(245, 158, 11, 0.35)",
  },
  rocky: {
    label: "Rocky Linux",
    color: "#10b981",
    bg: "rgba(16, 185, 129, 0.16)",
    border: "rgba(16, 185, 129, 0.36)",
  },
  almalinux: {
    label: "AlmaLinux",
    color: "#38bdf8",
    bg: "rgba(56, 189, 248, 0.16)",
    border: "rgba(56, 189, 248, 0.36)",
  },
  ol: {
    label: "Oracle Linux",
    color: "#ef4444",
    bg: "rgba(239, 68, 68, 0.15)",
    border: "rgba(239, 68, 68, 0.35)",
  },
  fedora: {
    label: "Fedora",
    color: "#60a5fa",
    bg: "rgba(60, 110, 180, 0.18)",
    border: "rgba(96, 165, 250, 0.38)",
  },
  arch: {
    label: "Arch Linux",
    color: "#38bdf8",
    bg: "rgba(23, 147, 209, 0.16)",
    border: "rgba(56, 189, 248, 0.38)",
  },
  manjaro: {
    label: "Manjaro",
    color: "#34d399",
    bg: "rgba(52, 211, 153, 0.16)",
    border: "rgba(52, 211, 153, 0.36)",
  },
  alpine: {
    label: "Alpine Linux",
    color: "#38bdf8",
    bg: "rgba(13, 89, 127, 0.22)",
    border: "rgba(56, 189, 248, 0.36)",
  },
  kali: {
    label: "Kali Linux",
    color: "#60a5fa",
    bg: "rgba(38, 139, 238, 0.18)",
    border: "rgba(96, 165, 250, 0.38)",
  },
  opensuse: {
    label: "openSUSE",
    color: "#84cc16",
    bg: "rgba(115, 186, 37, 0.16)",
    border: "rgba(132, 204, 22, 0.36)",
  },
  suse: {
    label: "SUSE",
    color: "#84cc16",
    bg: "rgba(115, 186, 37, 0.16)",
    border: "rgba(132, 204, 22, 0.36)",
  },
  nixos: {
    label: "NixOS",
    color: "#818cf8",
    bg: "rgba(82, 119, 195, 0.18)",
    border: "rgba(129, 140, 248, 0.38)",
  },
  windows: {
    label: "Windows",
    color: "#38bdf8",
    bg: "rgba(0, 120, 212, 0.18)",
    border: "rgba(56, 189, 248, 0.38)",
  },
  darwin: {
    label: "macOS",
    color: "#e2e8f0",
    bg: "rgba(148, 163, 184, 0.16)",
    border: "rgba(148, 163, 184, 0.35)",
  },
  linux: {
    label: "Linux",
    color: "#fbbf24",
    bg: "rgba(234, 179, 8, 0.15)",
    border: "rgba(251, 191, 36, 0.35)",
  },
  unix: {
    label: "Unix",
    color: "#a78bfa",
    bg: "rgba(167, 139, 250, 0.15)",
    border: "rgba(167, 139, 250, 0.35)",
  },
};

function normalizeOS(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (!s || s === "unknown") return "";
  if (s.includes("opensuse")) return "opensuse";
  if (s === "macos") return "darwin";
  if (OS_META[s]) return s;
  if (s.includes("ubuntu")) return "ubuntu";
  if (s.includes("debian")) return "debian";
  if (s.includes("rocky")) return "rocky";
  if (s.includes("alma")) return "almalinux";
  if (s.includes("centos")) return "centos";
  if (s.includes("rhel") || s.includes("red hat")) return "rhel";
  if (s.includes("fedora")) return "fedora";
  if (s.includes("arch")) return "arch";
  if (s.includes("alpine")) return "alpine";
  if (s.includes("kali")) return "kali";
  if (s.includes("win")) return "windows";
  return "linux";
}

export function getOSMeta(os) {
  const id = normalizeOS(os);
  if (!id) return null;
  const meta = OS_META[id] || OS_META.linux;
  return { id, ...meta };
}

export default function OSLogo({ os, protocol = "ssh", size = 16 }) {
  const meta = getOSMeta(os);
  if (!meta) {
    return <ProtocolIcon protocol={protocol} />;
  }

  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-label": meta.label,
    role: "img",
  };

  switch (meta.id) {
    case "ubuntu":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="5.4" stroke="currentColor" strokeWidth="2.3" />
          <circle cx="12" cy="4.2" r="2.1" fill="currentColor" />
          <circle cx="5.2" cy="15.8" r="2.1" fill="currentColor" />
          <circle cx="18.8" cy="15.8" r="2.1" fill="currentColor" />
        </svg>
      );
    case "debian":
      return (
        <svg {...common}>
          <path
            d="M12.6 4.2c4.4.1 7.4 3.4 7.1 7.6-.3 4-3.7 7-7.8 6.8-3.5-.2-5.9-2.8-5.7-6 .2-2.6 2.3-4.5 4.9-4.3 2 .1 3.4 1.6 3.3 3.5-.1 1.5-1.4 2.6-2.9 2.5-1.1-.1-1.9-.9-1.8-2"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <path
            d="M11 19.6c-4-.9-6.6-4.5-6.2-8.7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case "fedora":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="2" />
          <path
            d="M14.8 8.3a2.4 2.4 0 0 0-3.8 1.9V14a2.4 2.4 0 0 1-2.4 2.4c-1 0-1.8-.6-2.1-1.4M9 12h4.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case "arch":
    case "manjaro":
    case "alpine":
      return (
        <svg {...common}>
          <path
            d="M12 4.2 5.2 19.2c2-1.1 3.9-1.5 5.4-1.5l1.4-2.8 1.4 2.8c1.5 0 3.4.4 5.4 1.5L12 4.2Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "centos":
    case "rhel":
    case "rocky":
    case "almalinux":
    case "ol":
      return (
        <svg {...common}>
          <path
            d="M12 3.5 19.5 7.7v8.6L12 20.5l-7.5-4.2V7.7L12 3.5Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path d="m8.2 12 2.5 2.5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "windows":
      return (
        <svg {...common}>
          <path
            d="M4 5.8 11.2 4.7v6.6H4V5.8Zm8.4-1.3L20 3.4v7.9h-7.6V4.5ZM4 12.6h7.2v6.7L4 18.2v-5.6Zm8.4 0H20v8l-7.6-1.1v-6.9Z"
            fill="currentColor"
          />
        </svg>
      );
    case "darwin":
      return (
        <svg {...common}>
          <path
            d="M15.4 12.4c0-2.1 1.7-3.1 1.8-3.2-1-1.4-2.5-1.6-3-1.7-1.3-.1-2.5.8-3.1.8-.6 0-1.6-.8-2.7-.7-1.4 0-2.7.8-3.4 2.1-1.5 2.6-.4 6.4 1 8.5.7 1 1.5 2.1 2.6 2.1 1 0 1.4-.7 2.7-.7 1.3 0 1.6.7 2.7.7 1.1 0 1.8-1 2.5-2 .8-1.2 1.1-2.3 1.1-2.4-.1 0-2.2-.8-2.2-3.5ZM13.3 5.8c.6-.7 1-1.7.9-2.7-.8 0-1.9.6-2.5 1.3-.5.6-1 1.6-.9 2.6.9.1 1.9-.5 2.5-1.2Z"
            fill="currentColor"
          />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path
            d="M12 4c-2.5 0-4 2-4 4.8v2.4c-1.5 1.5-2.3 3.4-2.1 5.2.2 1.8 1.5 2.8 3.2 2.8h5.8c1.7 0 3-.9 3.2-2.8.2-1.8-.6-3.7-2.1-5.2V8.8C16 6 14.5 4 12 4Z"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <circle cx="10.4" cy="8.5" r="0.9" fill="currentColor" />
          <circle cx="13.6" cy="8.5" r="0.9" fill="currentColor" />
        </svg>
      );
  }
}
