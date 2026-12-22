/** Loại file theo đuôi - dùng cho icon, nhãn và quyết định có xem trước được không. */
export type FileKind = "pdf" | "word" | "excel" | "powerpoint" | "image" | "other";

const KIND_BY_EXTENSION: Record<string, FileKind> = {
  pdf: "pdf",
  doc: "word",
  docx: "word",
  xls: "excel",
  xlsx: "excel",
  ppt: "powerpoint",
  pptx: "powerpoint",
  jpg: "image",
  jpeg: "image",
  png: "image",
};

/** Nhãn ngắn in trên icon file */
export const KIND_LABELS: Record<FileKind, string> = {
  pdf: "PDF",
  word: "DOC",
  excel: "XLS",
  powerpoint: "PPT",
  image: "ẢNH",
  other: "FILE",
};

/** Tên đầy đủ, dùng trong câu chữ (tooltip, dòng phụ) */
export const KIND_NAMES: Record<FileKind, string> = {
  pdf: "PDF",
  word: "Word",
  excel: "Excel",
  powerpoint: "PowerPoint",
  image: "Ảnh",
  other: "File",
};

export function getFileKind(fileName: string): FileKind {
  const extension = fileName.includes(".") ? fileName.split(".").pop()!.toLowerCase() : "";
  return KIND_BY_EXTENSION[extension] ?? "other";
}

/** Word/Excel/PowerPoint phải chờ backend chuyển sang PDF (lần đầu mất vài giây) */
export function needsConversion(kind: FileKind): boolean {
  return kind === "word" || kind === "excel" || kind === "powerpoint";
}

export function canPreview(fileName: string): boolean {
  return getFileKind(fileName) !== "other";
}

/** 2,4 MB · 860 KB · 512 B - dấu phẩy thập phân kiểu Việt Nam */
export function formatFileSize(bytes: number | null | undefined): string | null {
  if (bytes == null) return null;
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${value.toLocaleString("vi-VN", { maximumFractionDigits: digits })} ${units[unit]}`;
}
