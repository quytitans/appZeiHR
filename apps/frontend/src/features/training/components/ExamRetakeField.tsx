const OPTIONS = [
  { value: false, label: "Thi 1 lần", hint: "Mỗi người chỉ làm bài 1 lần." },
  {
    value: true,
    label: "Được thi lại",
    hint: "Làm lại tới khi hết hạn, lấy kết quả cao nhất. Mỗi lần thi lại nhận 1 đề khác trong kỳ (hết đề thì quay vòng), xáo lại câu hỏi và đáp án. Xem lại bài rồi thì không thi lại được nữa.",
  },
];

/** Số lần thi của kỳ khảo sát, dùng ở form tạo kỳ và trang chi tiết kỳ */
export function ExamRetakeField({
  value,
  onChange,
  disabled,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1 text-sm font-medium text-slate-700">Số lần thi</legend>
      <div role="radiogroup" aria-label="Số lần thi" className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 sm:max-w-xs">
        {OPTIONS.map((option) => (
          <button
            key={option.label}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            onClick={() => onChange(option.value)}
            className={`min-h-[2.5rem] rounded-lg px-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 disabled:cursor-not-allowed ${
              value === option.value ? "bg-white text-brand-700 shadow-sm" : "text-slate-600 enabled:hover:text-brand-700"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs text-slate-500">{OPTIONS.find((o) => o.value === value)?.hint}</p>
    </fieldset>
  );
}
