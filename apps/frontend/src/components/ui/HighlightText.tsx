import { Fragment } from "react";

import { normalizeText } from "@/lib/text";

/**
 * Tô đậm các từ của từ khóa tìm kiếm trong text. So khớp giống ô tìm kiếm: không phân biệt hoa/
 * thường và dấu tiếng Việt, từng từ riêng lẻ ("noi quy" tô "Nội" và "quy" trong "Nội quy lao động").
 */
export function HighlightText({ text, query }: { text: string; query: string | null | undefined }) {
  const words = normalizeText(query ?? "")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return <>{text}</>;

  // Bỏ dấu từng ký tự để vị trí trong chuỗi đã chuẩn hóa khớp 1-1 với chuỗi gốc
  const chars = Array.from(text);
  const normalized = chars.map((c) => normalizeText(c).charAt(0) || c).join("");
  const marked = new Array<boolean>(chars.length).fill(false);
  for (const word of words) {
    for (let at = normalized.indexOf(word); at !== -1; at = normalized.indexOf(word, at + 1)) {
      for (let i = at; i < at + word.length; i++) marked[i] = true;
    }
  }

  // Gộp các ký tự liền nhau cùng trạng thái thành từng đoạn
  const parts: { text: string; hit: boolean }[] = [];
  chars.forEach((c, i) => {
    const last = parts[parts.length - 1];
    if (last && last.hit === marked[i]) last.text += c;
    else parts.push({ text: c, hit: marked[i] });
  });

  return (
    <>
      {parts.map((part, i) =>
        part.hit ? (
          <mark key={i} className="rounded-sm bg-brand-100 font-semibold text-brand-800">
            {part.text}
          </mark>
        ) : (
          <Fragment key={i}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}
