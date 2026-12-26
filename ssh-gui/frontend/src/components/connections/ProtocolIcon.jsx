import { Monitor, Terminal, MonitorCog } from "lucide-react";

export default function ProtocolIcon({ protocol = "ssh" }) {
  const Icon = protocol === "rdp" ? MonitorCog : ["vnc", "novnc"].includes(protocol) ? Monitor : Terminal;
  return <Icon size={13} aria-label={protocol.toUpperCase()} role="img" />;
}
