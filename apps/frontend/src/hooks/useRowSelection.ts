import { useState } from "react";

/**
 * Chọn nhiều dòng trong bảng để thao tác hàng loạt (dùng chung cho các bảng có cột ô tick).
 * Chỉ tính các dòng đã tick CÒN nằm trong `rows` (trang / bộ lọc hiện tại): dòng vừa bị xóa, chuyển trang
 * hay lọc đi thì tự rơi khỏi danh sách đã chọn, không thao tác nhầm lên dòng người dùng không còn thấy.
 */
export function useRowSelection<T, K extends string | number>(rows: T[], getId: (row: T) => K) {
  const [ids, setIds] = useState<Set<K>>(new Set());
  const selected = rows.filter((row) => ids.has(getId(row)));
  const allSelected = rows.length > 0 && selected.length === rows.length;

  return {
    selected,
    allSelected,
    /** Mới chọn 1 phần: ô "chọn tất cả" hiện gạch ngang */
    partlySelected: selected.length > 0 && !allSelected,
    isSelected: (row: T) => ids.has(getId(row)),
    toggle: (row: T) =>
      setIds((prev) => {
        const next = new Set(prev);
        const id = getId(row);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    toggleAll: () => setIds(allSelected ? new Set() : new Set(rows.map(getId))),
    clear: () => setIds(new Set()),
  };
}
