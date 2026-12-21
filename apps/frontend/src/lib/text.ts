/** Bỏ dấu tiếng Việt + về chữ thường để so sánh không phân biệt dấu/hoa thường */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
}

/** Tìm gần đúng: khớp khi MỌI từ của từ khóa đều xuất hiện trong text, thứ tự bất kỳ, không cần dấu */
export function matchesAllWords(text: string, keyword: string): boolean {
  const haystack = normalizeText(text);
  return normalizeText(keyword)
    .split(/\s+/)
    .every((word) => haystack.includes(word));
}
