import { ArrowLeft, Folder } from "lucide-react";
import { isPhone } from "../../platform";
import { useTranslation } from "react-i18next";
import { fmtDate, fmtSize, getFileIcon } from "./fileFormat";

export default function RemoteFileNode({
  item,
  onOpen,
  onOpenFile,
  onContextMenu,
  onDownloadToLocal,
}) {
  const { t, i18n } = useTranslation();
  const isDir = item.isDirectory;
  const Icon = isDir ? Folder : getFileIcon(item.name);
  const openItem = () => {
    if (isDir) onOpen(item);
    else onOpenFile(item);
  };

  return (
    <div
      className={"file-node" + (item.name.startsWith(".") ? " is-hidden" : "")}
      onDoubleClick={openItem}
      onClick={isPhone() ? openItem : undefined}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu?.(item, e.clientX, e.clientY);
      }}
    >
      <div className={"file-node-icon" + (isDir ? " dir" : "")}>
        <Icon size={14} strokeWidth={1.75} />
      </div>
      <div className="file-node-info">
        <span className="file-node-name">{item.name}</span>
        <span className="file-node-meta">
          {fmtSize(item.size, isDir, t("files.folder"))}
          {item.modTime && <span className="file-node-meta-sep">·</span>}
          {item.modTime && fmtDate(item.modTime, i18n.language)}
        </span>
      </div>
      {onDownloadToLocal && !isDir && (
        <button
          type="button"
          className="file-transfer-btn"
          title={t("sftp.downloadToLocal")}
          aria-label={t("sftp.downloadToLocal")}
          onClick={(e) => {
            e.stopPropagation();
            onDownloadToLocal(item);
          }}
        >
          <ArrowLeft size={13} />
        </button>
      )}
    </div>
  );
}
