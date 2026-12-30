import { useState } from "react";

import { Icon, type IconName } from "@/components/ui/Icon";

export interface Guide {
  /** Đối tượng đọc, là tên tab khi có từ 2 hướng dẫn */
  tab: string;
  steps: { icon: IconName; title: string; text: string }[];
  notes: string[];
}

/** Khung "Hướng dẫn sử dụng" dưới tiêu đề trang 1 chức năng: luồng 4 bước + lưu ý, mỗi vai trò 1 tab (chỉ có 1 hướng
 *  dẫn thì không hiện tab). Mỗi lần vào trang đều thu gọn, nút trắng nổi bật để mở. */
export function UsageGuide({ guides }: { guides: Guide[] }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<string | null>(null);
  const guide = guides.find((g) => g.tab === tab) ?? guides[0];

  return (
    <section className="mb-4 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 to-brand-900 text-white shadow-sm sm:mb-6">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="group flex min-h-[3.5rem] w-full items-center gap-3 px-4 py-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-300 sm:px-6"
      >
        <Icon name="lightbulb" className="h-5 w-5 shrink-0 text-brand-200" />
        <h2 className="min-w-0 flex-1 text-base font-semibold">Hướng dẫn sử dụng</h2>
        <span
          className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full pl-4 pr-3 text-sm transition-colors ${
            open
              ? "bg-white/10 font-medium text-brand-100 group-hover:bg-white/20"
              : "bg-white font-semibold text-brand-700 shadow-sm group-hover:bg-brand-100"
          }`}
        >
          {open ? (
            "Thu gọn"
          ) : (
            <span>
              Xem<span className="hidden sm:inline"> hướng dẫn</span>
            </span>
          )}
          <Icon
            name="chevron-right"
            className={`h-4 w-4 shrink-0 transition-transform ${open ? "-rotate-90" : "rotate-90"}`}
          />
        </span>
      </button>

      {open && (
        <div className="px-4 pb-4 sm:px-6 sm:pb-6">
          {guides.length > 1 && (
            <div role="group" aria-label="Chọn hướng dẫn" className="mb-4 flex gap-1 rounded-xl bg-white/10 p-1 sm:max-w-lg">
              {guides.map((g) => (
                <button
                  key={g.tab}
                  type="button"
                  aria-pressed={guide === g}
                  onClick={() => setTab(g.tab)}
                  className={`min-h-[2.5rem] flex-auto whitespace-nowrap rounded-lg px-1 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 ${
                    guide === g ? "bg-white text-brand-700" : "text-brand-100 hover:bg-white/10"
                  }`}
                >
                  {g.tab}
                </button>
              ))}
            </div>
          )}

          {/* Điện thoại: dòng thời gian dọc. Máy tính: 4 bước ngang nối bằng đường kẻ */}
          <ol className="lg:grid lg:grid-cols-4 lg:gap-6">
            {guide.steps.map((step, index) => {
              const last = index === guide.steps.length - 1;
              return (
                <li key={step.title} className="relative flex gap-3 pb-4 last:pb-0 lg:block lg:pb-0">
                  {!last && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-5 top-10 w-px bg-white/25 lg:bottom-auto lg:left-12 lg:right-[-1.25rem] lg:top-5 lg:h-px lg:w-auto"
                    />
                  )}
                  <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-brand-700">
                    <Icon name={step.icon} className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 lg:mt-3 lg:block">
                    <strong className="block text-sm font-semibold">
                      {index + 1}. {step.title}
                    </strong>
                    <span className="mt-0.5 block text-sm text-brand-100">{step.text}</span>
                  </span>
                </li>
              );
            })}
          </ol>

          <ul className="mt-4 grid gap-x-6 gap-y-2 border-t border-white/15 pt-4 text-sm text-brand-100 lg:grid-cols-3">
            {guide.notes.map((note) => (
              <li key={note} className="flex gap-2">
                <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-300" />
                {note}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
