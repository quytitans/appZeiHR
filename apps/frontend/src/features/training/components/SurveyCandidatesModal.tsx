import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import {
  getSurvey,
  listCandidateOptions,
  MY_EXAMS_KEY,
  saveSurveyCandidates,
  surveyKey,
  SURVEYS_KEY,
} from "@/api/exams";
import { Button } from "@/components/ui/Button";
import { FilterButton, filterPanelClass } from "@/components/ui/FilterButton";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { checkboxClass, SelectAllCheckbox } from "@/components/ui/SelectAllCheckbox";
import { getErrorDetail } from "@/lib/errors";
import { matchesAllWords } from "@/lib/text";
import { toast } from "@/lib/toast";
import { candidateName, type Candidate, type SurveySummary } from "@/types/exam";
import { POSITION_LEVEL_LABELS, POSITION_LEVELS, STATUS_LABELS } from "@/types/personnel";

const selectClass =
  "w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

const NO_FILTERS = { department: "", position: "", level: "", status: "", seniority: "", picked: "" };
type Filters = typeof NO_FILTERS;

/** Ngày cách đây `months` tháng, dạng yyyy-mm-dd để so sánh thẳng với start_date */
function monthsAgo(months: number): string {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Thâm niên; chưa nhập ngày vào làm thì không thuộc nhóm nào */
const SENIORITY: Record<string, { label: string; match: (start: string) => boolean }> = {
  new: { label: "Dưới 3 tháng", match: (s) => s > monthsAgo(3) },
  mid: { label: "Từ 3 tháng đến 1 năm", match: (s) => s <= monthsAgo(3) && s > monthsAgo(12) },
  old: { label: "Từ 1 năm trở lên", match: (s) => s <= monthsAgo(12) },
};

/** Các giá trị có thật trong danh sách tài khoản, kèm số người */
function groupBy(people: Candidate[], id: (c: Candidate) => number | null, label: (c: Candidate) => string | null) {
  const groups = new Map<number, { id: number; label: string; count: number }>();
  for (const person of people) {
    const key = id(person);
    if (key === null) continue;
    const group = groups.get(key) ?? { id: key, label: label(person) ?? "", count: 0 };
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label, "vi"));
}

/** Chọn tài khoản được thi trong kỳ: lọc theo thuộc tính rồi chọn cả nhóm, lọc tiếp nhóm khác thì cộng dồn */
export function SurveyCandidatesModal({ survey, onClose }: { survey: SurveySummary; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  /** null = chưa sửa gì, đang theo danh sách đã lưu */
  const [edited, setEdited] = useState<Set<number> | null>(null);

  const people = useQuery({ queryKey: ["exam-candidate-options"], queryFn: listCandidateOptions, staleTime: 0 });
  const detail = useQuery({ queryKey: surveyKey(survey.id), queryFn: () => getSurvey(survey.id), staleTime: 0 });
  const options = useMemo(() => people.data ?? [], [people.data]);

  // Người đã lưu nhưng nay bị khóa / nghỉ việc không còn trong danh sách chọn -> tự rời danh sách khi lưu lại
  const saved = useMemo(() => {
    const eligible = new Set(options.map((c) => c.id));
    return new Set((detail.data?.candidates ?? []).map((c) => c.id).filter((id) => eligible.has(id)));
  }, [options, detail.data]);
  // Đã làm bài thì không bỏ ra được (backend cũng luôn giữ lại)
  const attempted = useMemo(() => new Set(detail.data?.attempted_user_ids ?? []), [detail.data]);
  const dropped = (detail.data?.candidates ?? []).filter((c) => !saved.has(c.id) && !attempted.has(c.id)).length;
  const fixed = (id: number) => attempted.has(id) && saved.has(id);
  const selected = edited ?? saved;

  const departments = useMemo(() => groupBy(options, (c) => c.department_id, (c) => c.department_name), [options]);
  // Chỉ hiện chức danh có trong phòng ban đang lọc
  const positions = useMemo(
    () =>
      groupBy(
        filters.department ? options.filter((c) => String(c.department_id) === filters.department) : options,
        (c) => c.position_id,
        (c) => c.position_title,
      ),
    [options, filters.department],
  );

  const keyword = search.trim();
  const visible = options.filter(
    (c) =>
      (!filters.department || String(c.department_id) === filters.department) &&
      (!filters.position || String(c.position_id) === filters.position) &&
      (!filters.level || c.level === filters.level) &&
      (!filters.status || c.work_status === filters.status) &&
      (!filters.seniority || (c.start_date !== null && SENIORITY[filters.seniority].match(c.start_date))) &&
      (!filters.picked || selected.has(c.id) === (filters.picked === "yes")) &&
      (!keyword || matchesAllWords(`${c.full_name ?? ""} ${c.username}`, keyword)),
  );
  const visibleSelected = visible.filter((c) => selected.has(c.id)).length;
  const allVisible = visible.length > 0 && visibleSelected === visible.length;
  const activeFilters = Object.values(filters).filter(Boolean).length;

  function setFilter(key: keyof Filters, value: string) {
    setFilters((prev) => ({ ...prev, [key]: value, ...(key === "department" ? { position: "" } : {}) }));
  }

  function toggle(id: number) {
    if (fixed(id)) return;
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    setEdited(next);
  }

  function toggleVisible() {
    const next = new Set(selected);
    for (const c of visible) {
      if (!allVisible) next.add(c.id);
      else if (!fixed(c.id)) next.delete(c.id);
    }
    setEdited(next);
  }

  const mutation = useMutation({
    mutationFn: () => saveSurveyCandidates(survey.id, [...selected]),
    onSuccess: ({ candidate_count }) => {
      queryClient.invalidateQueries({ queryKey: SURVEYS_KEY });
      queryClient.invalidateQueries({ queryKey: surveyKey(survey.id) });
      queryClient.invalidateQueries({ queryKey: MY_EXAMS_KEY });
      toast.success(candidate_count ? `Đã lưu ${candidate_count} người thi` : "Đã bỏ hết người thi");
      onClose();
    },
    onError: (err) => {
      queryClient.invalidateQueries({ queryKey: ["exam-candidate-options"] });
      toast.error(getErrorDetail(err) ?? "Không lưu được danh sách người thi. Vui lòng thử lại.");
    },
  });

  const loading = people.isLoading || detail.isLoading;
  const failed = people.isError || detail.isError;

  const filterSelect = (key: keyof Filters, all: string, items: { value: string; label: string }[]) => (
    <select value={filters[key]} onChange={(e) => setFilter(key, e.target.value)} aria-label={all} className={selectClass}>
      <option value="">{all}</option>
      {items.map((item) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </select>
  );

  return (
    <Modal
      title={`Người thi: ${survey.name}`}
      onClose={onClose}
      size="xl"
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={mutation.isPending}>
            Hủy
          </Button>
          <Button
            type="button"
            onClick={() => mutation.mutate()}
            disabled={loading || failed || (!edited && !dropped) || mutation.isPending}
          >
            {mutation.isPending ? "Đang lưu..." : `Lưu ${selected.size} người`}
          </Button>
        </>
      }
    >
      {loading && <p className="py-10 text-center text-sm text-slate-400">Đang tải...</p>}
      {failed && (
        <p className="py-10 text-center text-sm text-red-600">Không tải được danh sách tài khoản. Vui lòng mở lại.</p>
      )}
      {!loading && !failed && (
        <>
          {dropped > 0 && (
            <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
              {dropped} người đã chọn trước đây nay bị khóa tài khoản hoặc nghỉ việc, bấm Lưu để bỏ khỏi danh sách.
            </p>
          )}
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Icon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo tên, tài khoản"
                aria-label="Tìm theo tên, tài khoản"
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
              />
            </div>
            <FilterButton open={showFilters} count={activeFilters} onClick={() => setShowFilters((v) => !v)} />
          </div>
          <div className={`mt-2 ${filterPanelClass(showFilters).replace("sm:contents", "sm:grid sm:grid-cols-3")}`}>
            {filterSelect(
              "department",
              "Cơ sở, phòng",
              departments.map((d) => ({ value: String(d.id), label: `${d.label} (${d.count})` })),
            )}
            {filterSelect(
              "position",
              "Chức danh",
              positions.map((p) => ({ value: String(p.id), label: `${p.label} (${p.count})` })),
            )}
            {filterSelect(
              "level",
              "Zei Level",
              POSITION_LEVELS.map((l) => ({ value: l, label: POSITION_LEVEL_LABELS[l] })),
            )}
            {filterSelect("status", "Trạng thái", [
              { value: "active", label: STATUS_LABELS.active },
              { value: "probation", label: STATUS_LABELS.probation },
            ])}
            {filterSelect(
              "seniority",
              "Thâm niên",
              Object.entries(SENIORITY).map(([value, { label }]) => ({ value, label })),
            )}
            {filterSelect("picked", "Đã / chưa chọn", [
              { value: "yes", label: "Đã chọn" },
              { value: "no", label: "Chưa chọn" },
            ])}
          </div>

          <div className="mt-3 rounded-xl border border-slate-200">
            <div className="flex min-h-[2.75rem] items-center gap-3 border-b border-slate-200 bg-brand-50/70 px-3 text-sm">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 font-medium text-slate-800">
                <SelectAllCheckbox
                  checked={allVisible}
                  indeterminate={visibleSelected > 0 && !allVisible}
                  disabled={visible.length === 0}
                  onChange={toggleVisible}
                  label={`Chọn cả ${visible.length} người đang hiện`}
                />
                Chọn cả {visible.length} người
              </label>
              {activeFilters > 0 && (
                <button
                  type="button"
                  onClick={() => setFilters(NO_FILTERS)}
                  className="min-h-[2.5rem] shrink-0 rounded-lg px-2 text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  Bỏ lọc
                </button>
              )}
            </div>
            <ul className="divide-y divide-slate-100 sm:max-h-[42vh] sm:overflow-y-auto">
              {visible.length === 0 && (
                <li className="px-3 py-8 text-center text-sm text-slate-400">Không có tài khoản phù hợp.</li>
              )}
              {visible.map((c) => (
                <li key={c.id}>
                  <label className="flex min-h-[2.75rem] cursor-pointer items-center gap-3 px-3 py-2 hover:bg-brand-50/40">
                    <input
                      type="checkbox"
                      checked={selected.has(c.id)}
                      onChange={() => toggle(c.id)}
                      disabled={fixed(c.id)}
                      className={`${checkboxClass} shrink-0`}
                    />
                    <span className="min-w-0 flex-1 sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-3">
                      <span className="block truncate text-sm text-slate-900">
                        {candidateName(c)}
                        {c.full_name && <span className="text-slate-400"> · {c.username}</span>}
                        {fixed(c.id) && <span className="text-xs text-slate-500"> · Đã làm bài</span>}
                      </span>
                      <span className="hidden truncate text-sm text-slate-600 sm:block">{c.position_title ?? "—"}</span>
                      <span className="hidden truncate text-sm text-slate-600 sm:block">{c.department_name ?? "—"}</span>
                      <span className="block truncate text-xs text-slate-500 sm:hidden">
                        {[c.position_title, c.department_name].filter(Boolean).join(" · ") || "Chưa có hồ sơ nhân sự"}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </Modal>
  );
}
