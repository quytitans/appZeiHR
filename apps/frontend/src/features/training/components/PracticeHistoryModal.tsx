import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { formatDateTime } from "@/features/documents/format";
import { OutcomeBadge } from "@/features/training/components/OutcomeBadge";
import { formatPercent, formatPoints } from "@/types/exam";
import type { PracticeRow } from "@/types/practice";

/** Mọi lượt chấm thực hành của 1 người, mới nhất trước; bấm 1 lượt để xem từng tiêu chí đạt / không đạt. */
export function PracticeHistoryModal({ row, onClose }: { row: PracticeRow; onClose: () => void }) {
  const [openId, setOpenId] = useState<number | null>(row.evaluations.length === 1 ? row.evaluations[0].id : null);
  const bestId = row.result.id;
  return (
    <Modal title={`Lịch sử đánh giá: ${row.person_name}`} onClose={onClose} footer={<Button onClick={onClose}>Đóng</Button>}>
      <p className="text-sm text-slate-600">
        {[row.position_title, row.department_name].filter(Boolean).join(" · ") || (row.user ? row.user.username : "Nhập tay")}
        {" · "}
        {row.evaluations.length} lần đánh giá, kết quả ghi nhận là lần tốt nhất (
        <strong className="text-slate-900">{formatPercent(row.result.percent)}</strong>).
      </p>
      <ol className="mt-3 space-y-2">
        {[...row.evaluations].reverse().map((evaluation, index) => {
          const number = row.evaluations.length - index;
          const open = openId === evaluation.id;
          const isBest = evaluation.id === bestId;
          return (
            <li
              key={evaluation.id}
              className={`overflow-hidden rounded-xl border ${isBest ? "border-brand-300 bg-brand-50/60" : "border-slate-200"}`}
            >
              <button
                type="button"
                onClick={() => setOpenId(open ? null : evaluation.id)}
                aria-expanded={open}
                className="block w-full px-3 py-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500"
              >
                <span className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-slate-900">Lần {number}</span>
                  {isBest && <span className="rounded-full bg-brand-700 px-2 py-0.5 text-xs font-medium text-white">Được tính</span>}
                  <span className="ml-auto text-base font-bold tabular-nums text-slate-900">{formatPercent(evaluation.percent)}</span>
                  <OutcomeBadge passed={evaluation.passed} />
                  <Icon
                    name="chevron-right"
                    className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? "-rotate-90" : "rotate-90"}`}
                  />
                </span>
                <span className="mt-1 block text-xs text-slate-500">
                  {formatDateTime(evaluation.created_at)}
                  {evaluation.evaluator_name && ` · Người chấm: ${evaluation.evaluator_name}`} ·{" "}
                  {formatPoints(evaluation.score)}/{formatPoints(evaluation.total_points)} điểm · đạt{" "}
                  {evaluation.items.filter((i) => i.achieved).length}/{evaluation.items.length} tiêu chí
                </span>
              </button>
              {open && (
                <div className="border-t border-slate-200 bg-white px-3 py-2">
                  <ul className="space-y-1.5">
                    {evaluation.items.map((item, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm">
                        <Icon
                          name={item.achieved ? "check" : "close"}
                          className={`mt-0.5 h-4 w-4 shrink-0 ${item.achieved ? "text-emerald-600" : "text-red-500"}`}
                        />
                        <span className={`min-w-0 flex-1 [overflow-wrap:anywhere] ${item.achieved ? "text-slate-800" : "text-slate-500"}`}>
                          {item.content}
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-slate-500">
                          {item.achieved ? formatPoints(item.points) : 0}/{formatPoints(item.points)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {evaluation.note && (
                    <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                      {evaluation.note}
                    </p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </Modal>
  );
}
