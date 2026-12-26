import {
  File,
  FileAudio,
  FileArchive,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
} from "lucide-react";

const fileIcons = Object.fromEntries([
  [FileImage, "jpg jpeg png gif webp svg ico bmp tiff tif avif heic"],
  [FileAudio, "mp3 wav ogg flac aac m4a wma opus aiff"],
  [FileVideo, "mp4 mkv avi mov webm m4v wmv mpeg mpg"],
  [FileArchive, "zip rar 7z tar gz bz2 xz tgz zst"],
  [FileText, "pdf doc docx odt rtf ppt pptx odp txt md markdown log rst"],
  [FileSpreadsheet, "xls xlsx ods csv tsv"],
  [FileCode, "js jsx ts tsx mjs cjs html htm css scss sass less json jsonc xml yaml yml toml ini conf cfg env py go rs java c h cpp hpp cs php rb sh bash zsh fish ps1 bat cmd sql vue svelte dockerfile"],
].flatMap(([Icon, extensions]) => extensions.split(" ").map((ext) => [ext, Icon])));

export function getFileIcon(name) {
  const normalizedName = String(name || "").toLowerCase();
  if (["dockerfile", "makefile", "jenkinsfile"].includes(normalizedName)) return FileCode;
  return fileIcons[normalizedName.split(".").pop()] || File;
}

export function fmtSize(bytes, isDir, folderLabel) {
  if (isDir) return folderLabel;
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log2(Math.max(bytes, 1)) / 10);
  const idx = Math.min(i, units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return (idx === 0 ? val.toFixed(0) : val.toFixed(1)) + " " + units[idx];
}

export function fmtDate(iso, locale) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(locale, { day: "2-digit", month: "short", year: "numeric" });
}
