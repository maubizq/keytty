import { useState } from "react";
import ContextMenu from "./ContextMenu";
import { Folder, FolderOpen, ChevronLeft, ChevronDown, Pencil, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

export default function FolderNode({ folder, expanded, onToggle, onEdit, onDelete, children, virtual = false }) {
  const { t } = useTranslation();
  const [ctx, setCtx] = useState(null);

  const handleContextMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setCtx({ x: e.clientX, y: e.clientY });
  };

  const menuItems = [
    { icon: <Pencil size={13} />, label: t("connection.renameFolder"), onClick: () => onEdit(folder) },
    { divider: true },
    { icon: <Trash2 size={13} />, label: t("connection.deleteFolder"), danger: true, onClick: () => onDelete(folder) },
  ];

  return (
    <div style={{ marginBottom: "2px" }}>
      <div
        className="sidebar-item"
        onClick={() => onToggle(folder.id)}
        onContextMenu={virtual ? undefined : handleContextMenu}
      >
        <span style={{ fontSize: "14px", flexShrink: 0 }}>
          {expanded ? <FolderOpen size={14} /> : <Folder size={14} />}
        </span>
        <div className="conn-info">
          <div className="conn-name">{folder.name}</div>
        </div>

        <span style={{ fontSize: "9px", color: "var(--text-muted)", width: "12px", flexShrink: 0 }}>
          {expanded ? <ChevronDown size={12} /> : <ChevronLeft size={12} />}
        </span>
      </div>

      {expanded && <div style={{ paddingLeft: "14px" }}>{children}</div>}

      {ctx && !virtual && (
        <ContextMenu
          x={ctx.x} y={ctx.y}
          items={menuItems}
          onClose={() => setCtx(null)}
        />
      )}
    </div>
  );
}
