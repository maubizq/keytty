import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Folder, Pencil, Trash2, Download, FilePenLine, FolderPlus } from "lucide-react";
import { useTranslation } from "react-i18next";

export default function FileContextMenu({
  x,
  y,
  visible,
  item,
  onDownload,
  onDownloadToLocal,
  onDelete,
  onRename,
  onNewFolder,
  onOpenFile,
  onClose,
}) {
  const { t } = useTranslation();
  const ref = useRef(null);

  useEffect(() => {
    if (!visible) return;

    const handleDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        onClose?.();
      }
    };

    const handleEsc = (e) => {
      if (e.key === "Escape") {
        onClose?.();
      }
    };

    const handleScroll = () => {
      onClose?.();
    };

    document.addEventListener("mousedown", handleDown);
    document.addEventListener("keydown", handleEsc);
    document.addEventListener("scroll", handleScroll, true);

    return () => {
      document.removeEventListener("mousedown", handleDown);
      document.removeEventListener("keydown", handleEsc);
      document.removeEventListener("scroll", handleScroll, true);
    };
  }, [visible, onClose]);

  if (!visible || !item) {
    return null;
  }

  const items = [];

  if (item.isBackground) {
    items.push({
      icon: <Folder size={13} />,
      label: t("files.newFolder"),
      onClick: () => onNewFolder(item),
    });
  } else if (!item.isDirectory) {
    items.push({
      icon: <FilePenLine size={13} />,
      label: t("files.openEdit"),
      onClick: () => onOpenFile(item),
    });
    if (onDownloadToLocal) {
      items.push({
        icon: <ArrowLeft size={13} />,
        label: t("sftp.downloadToLocal"),
        onClick: () => onDownloadToLocal(item),
      });
    }
    items.push({
      icon: <Download size={13} />,
      label: t("files.download"),
      onClick: () => onDownload(item),
    });
    items.push({
      icon: <Pencil size={13} />,
      label: t("files.rename"),
      onClick: () => onRename(item),
    });
    items.push({ divider: true });
    items.push({
      icon: <Trash2 size={13} />,
      label: t("files.delete"),
      danger: true,
      onClick: () => onDelete(item),
    });
  } else {
    items.push({
      icon: <FolderPlus size={13} />,
      label: t("files.newFolder"),
      onClick: () => onNewFolder(item),
    });
    items.push({
      icon: <Pencil size={13} />,
      label: t("files.rename"),
      onClick: () => onRename(item),
    });
    items.push({ divider: true });
    items.push({
      icon: <Trash2 size={13} />,
      label: t("files.delete"),
      danger: true,
      onClick: () => onDelete(item),
    });
  }

  const menuWidth = 200;
  const menuHeight = items.length * 34;

  const adjustedX =
    x + menuWidth > window.innerWidth
      ? x - menuWidth
      : x;

  const adjustedY =
    y + menuHeight > window.innerHeight
      ? y - menuHeight
      : y;

  return createPortal(
    <div
      ref={ref}
      className="ctx-menu"
      style={{ left: adjustedX, top: adjustedY }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((menuItem, i) =>
        menuItem.divider ? (
          <div key={i} className="ctx-divider" />
        ) : (
          <button
            key={i}
            className={`ctx-item${menuItem.danger ? " danger" : ""}`}
            onClick={() => {
              menuItem.onClick();
              onClose?.();
            }}
          >
            <span className="ctx-icon">{menuItem.icon}</span>
            {menuItem.label}
          </button>
        )
      )}
    </div>,
    document.body
  );
}
