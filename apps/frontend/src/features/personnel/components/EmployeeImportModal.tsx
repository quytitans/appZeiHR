import { useMutation, useQueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";

import {
  importEmployeeFiles,
  importEmployeeRow,
  previewEmployeeImport,
  readEmployeeImportColumns,
} from "@/api/personnel";
import { BlockingLoader } from "@/components/ui/BlockingLoader";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { ImportColumnMapping } from "@/features/personnel/components/ImportColumnMapping";
import { REQUIRED_EMPLOYEE_FIELDS } from "@/features/personnel/employeeValidation";
import { reportError } from "@/lib/errorReporter";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";
import {
  POSITION_LEVEL_LABELS,
  type EmployeeImportColumns,
  type EmployeeImportMapping,
  type EmployeeImportPreview,
  type EmployeeImportPreviewRow,
} from "@/types/personnel";

const MAX_MB = 5;
/** Số lần gửi lại khi rớt mạng / máy chủ bận */
const RETRIES = 3;
/** Rớt mạng liên tiếp bấy nhiêu người thì dừng hẳn, không chạy tiếp vô ích */
const MAX_NETWORK_FAILURES = 1;

/** Kết quả ghi của 1 dòng; skipped = lúc xem trước chưa có nhưng lúc ghi đã có người trùng */
interface RowResult {
  status: "created" | "skipped" | "failed";
  message: string;
  employeeId?: number;
  /** File chưa sao chép được / không hỗ trợ */
  fileNotes?: string[];
  /** Còn file lỗi, bấm nhập lại để thử tiếp */
  retryFiles?: boolean;
}

type BadgeKey = EmployeeImportPreviewRow["status"] | RowResult["status"];
const BADGES: Record<BadgeKey, { label: string; className: string }> = {
  new: { label: "Sẽ thêm", className: "bg-brand-50 text-brand-700" },
  exists: { label: "Đã có, bỏ qua", className: "bg-slate-100 text-slate-500" },
  error: { label: "Lỗi, không nhập", className: "bg-red-50 text-red-700" },
  created: { label: "Đã thêm", className: "bg-brand-700 text-white" },
  skipped: { label: "Đã có", className: "bg-slate-100 text-slate-500" },
  failed: { label: "Chưa thêm được", className: "bg-red-50 text-red-700" },
};

const isTemporary = (err: unknown) => isAxiosError(err) && (!err.response || err.response.status >= 502);

/** Gọi API, tự gửi lại khi rớt mạng / máy chủ bận. uncertain = lần trước có thể đã ghi xong mà mất phản hồi */
async function withRetry<T>(call: () => Promise<T>): Promise<{ data: T; uncertain: boolean }> {
  let uncertain = false;
  for (let attempt = 1; ; attempt++) {
    try {
      return { data: await call(), uncertain };
    } catch (err) {
      if (!isTemporary(err) || attempt >= RETRIES) throw err;
      uncertain ||= isAxiosError(err) && err.response?.status !== 503;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
    }
  }
}

const errorText = (err: unknown) => {
  const detail = getErrorDetail(err);
  return typeof detail === "string" ? detail : "Lỗi kết nối tới máy chủ";
};

/** Thêm hồ sơ + tài khoản của 1 người */
async function createEmployee(row: EmployeeImportPreviewRow): Promise<RowResult> {
  const { data, uncertain } = await withRetry(() => importEmployeeRow(row.data!));
  const employeeId = data.employee_id ?? undefined;
  if (data.created) return { status: "created", message: `Tài khoản: ${data.employee_code}`, employeeId };
  // Lần gửi trước đã ghi xong nhưng mất phản hồi -> lần này trùng với chính người đó
  if (uncertain && employeeId) return { status: "created", message: "Đã thêm (mạng chập chờn, nên kiểm tra lại hồ sơ)", employeeId };
  return { status: "skipped", message: data.message ?? "Đã có trong hệ thống" };
}

/** Sao chép file đính kèm của 1 người. Lỗi file không làm mất kết quả thêm hồ sơ. */
async function attachFiles(row: EmployeeImportPreviewRow, result: RowResult): Promise<RowResult> {
  const { records_url } = row.data!;
  try {
    const { data } = await withRetry(() =>
      importEmployeeFiles(result.employeeId!, { links: row.links, records_url }),
    );
    const files = row.links.length ? `${data.attached + data.existing} file đính kèm` : null;
    return {
      ...result,
      message: [result.message.split(" · ")[0], files].filter(Boolean).join(" · "),
      fileNotes: [...data.failed, ...data.skipped],
      retryFiles: data.failed.length > 0,
    };
  } catch (err) {
    reportError(err);
    return { ...result, fileNotes: [`Chưa lấy được file đính kèm: ${errorText(err)}`], retryFiles: true };
  }
}

/** Kết quả của 1 dòng: nhãn, lý do lỗi, file đính kèm, cảnh báo */
function RowOutcome({ row, result }: { row: EmployeeImportPreviewRow; result?: RowResult }) {
  const badge = BADGES[result?.status ?? row.status];
  const message = result?.message ?? row.message;
  return (
    <>
      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}>
        {badge.label}
      </span>
      {message && (
        <p
          className={`mt-1 text-xs ${["error", "failed"].includes(result?.status ?? row.status) ? "font-medium text-red-700" : "text-slate-500"}`}
        >
          {message}
        </p>
      )}
      {!result && row.status !== "error" && row.links.length > 0 && (
        <p className="mt-1 text-xs text-slate-500">
          File: {row.links.map((link) => link.label).join(", ")}
        </p>
      )}
      {result?.fileNotes?.map((note) => (
        <p key={note} className="mt-1 break-words text-xs text-red-600">
          {note}
        </p>
      ))}
      {row.warnings.map((warning) => (
        <p key={warning} className="mt-1 text-xs text-amber-700">
          {warning}
        </p>
      ))}
    </>
  );
}

/**
 * Nhập danh sách nhân sự từ file Excel: chọn file -> ghép cột trong file với trường nhân sự (file chuẩn thì tự ghép đủ)
 * -> backend kiểm tra từng dòng, xem trước -> thêm lần lượt từng người kèm file đính kèm
 * (xong người này mới tới người khác). Trong lúc thêm, BlockingLoader chặn thao tác và cảnh báo khi rời trang.
 * Dừng giữa chừng thì chọn lại file: người đã thêm được tự bỏ qua.
 */
export function EmployeeImportModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState<EmployeeImportColumns | null>(null);
  const [mapping, setMapping] = useState<EmployeeImportMapping>({});
  const [preview, setPreview] = useState<EmployeeImportPreview | null>(null);
  const [results, setResults] = useState<Record<number, RowResult>>({});
  const [progress, setProgress] = useState<{ done: number; total: number; step: string } | null>(null);
  /** Bổ sung file, link hồ sơ còn thiếu cho người đã có */
  const [fillExisting, setFillExisting] = useState(false);
  const [finished, setFinished] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function showReadError(err: unknown) {
    const detail = getErrorDetail(err);
    toast.error(typeof detail === "string" ? detail : "Không đọc được file. Vui lòng chọn lại file rồi thử lại.");
  }

  const columnsMutation = useMutation({
    mutationFn: ({ file, sheet }: { file: File; sheet?: string }) => readEmployeeImportColumns(file, sheet),
    onSuccess: (data) => {
      setSource(data);
      setMapping(data.mapping);
    },
    onError: showReadError,
  });

  const previewMutation = useMutation({
    mutationFn: ({ file, sheet }: { file: File; sheet: string }) => previewEmployeeImport(file, sheet, mapping),
    onSuccess: setPreview,
    onError: showReadError,
  });
  const reading = columnsMutation.isPending || previewMutation.isPending;

  function readFile(nextFile: File, sheet?: string) {
    setFile(nextFile);
    // Đổi trang tính: giữ màn ghép cột tới khi đọc xong trang mới
    if (!sheet) setSource(null);
    setPreview(null);
    setResults({});
    setFinished(false);
    columnsMutation.mutate({ file: nextFile, sheet });
  }

  const missingFields = source?.fields.filter(({ field, required }) => required && mapping[field] == null) ?? [];
  const mappingError = missingFields.length ? `Chưa chọn cột cho: ${missingFields.map(({ label }) => label).join(", ")}` : null;

  function pickFile(picked: File | undefined) {
    if (!picked) return;
    if (!picked.name.toLowerCase().endsWith(".xlsx")) return void toast.error("Chỉ nhận file Excel định dạng .xlsx");
    if (picked.size > MAX_MB * 1024 * 1024) return void toast.error(`File vượt quá ${MAX_MB}MB`);
    readFile(picked);
  }

  const rows = preview?.rows ?? [];
  const existing = rows.filter(
    (row) => row.status === "exists" && row.employee_id && row.data && (row.links.length > 0 || row.data.records_url),
  );
  const pending = rows.filter((row) => {
    const result = results[row.row_number];
    if (result && result.status !== "failed") return !!result.retryFiles;
    return row.status === "new" || (fillExisting && existing.includes(row));
  });
  const count = (status: BadgeKey) => rows.filter((row) => (results[row.row_number]?.status ?? row.status) === status).length;

  async function run() {
    const queue = pending;
    let created = 0;
    let filled = 0;
    let fileErrors = 0;
    let networkFailures = 0;
    let stopped: string | null = null;
    const save = (row: EmployeeImportPreviewRow, result: RowResult) =>
      setResults((prev) => ({ ...prev, [row.row_number]: result }));

    for (const [index, row] of queue.entries()) {
      // Bị đăng xuất / màn đã đóng: không ghi tiếp âm thầm
      if (!mounted.current) return;
      const step = (text: string) => setProgress({ done: index, total: queue.length, step: `${text} ${row.full_name}` });
      try {
        // Nhập lại chỉ vì còn file lỗi thì không thêm hồ sơ lần nữa
        let result = results[row.row_number];
        if (row.status === "exists") {
          result = { status: "skipped", message: "Đã bổ sung", employeeId: row.employee_id! };
        } else if (result?.status !== "created") {
          step("Đang thêm:");
          result = await createEmployee(row);
          if (result.status === "created") created += 1;
          save(row, result);
        }
        if (result.employeeId && (row.links.length || row.status === "exists")) {
          step("Đang lấy file đính kèm của:");
          result = await attachFiles(row, result);
          if (result.retryFiles) fileErrors += 1;
          else if (row.status === "exists") filled += 1;
          save(row, result);
        }
      } catch (err) {
        reportError(err);
        save(row, { status: "failed", message: errorText(err) });
        const code = isAxiosError(err) ? err.response?.status : undefined;
        if (code === 401 || code === 403) stopped = "Tài khoản không còn quyền nhập nhân sự";
        else if (isTemporary(err) && ++networkFailures >= MAX_NETWORK_FAILURES) stopped = "Mất kết nối tới máy chủ";
        if (stopped) break;
      }
    }

    for (const key of ["employees", "employee", "employee-stats", "positions"]) queryClient.invalidateQueries({ queryKey: [key] });
    if (!mounted.current) return;
    setProgress(null);
    setFinished(true);
    const done = [created && `thêm ${created} người`, filled && `bổ sung ${filled} người đã có`].filter(Boolean).join(", ");
    const text = done ? `Đã ${done}` : "Chưa thêm được ai";
    if (stopped) toast.error(`${stopped}. ${text}, bấm nhập lại để tiếp tục.`);
    else if (fileErrors) toast.warning(`${text}. Còn ${fileErrors} người có file chưa lấy được, bấm nhập lại để thử tiếp.`);
    else if (created + filled < queue.length) toast.warning(`${text}. Xem kết quả ở từng dòng.`);
    else toast.success(text);
  }

  const summary: [string, number, string][] = finished
    ? [
        ["Đã thêm", count("created"), "text-brand-700"],
        ["Đã có, bỏ qua", count("exists") + count("skipped"), "text-slate-600"],
        ["Lỗi / chưa thêm", count("error") + count("failed") + count("new"), "text-red-600"],
      ]
    : [
        ["Sẽ thêm", count("new"), "text-brand-700"],
        ["Đã có, bỏ qua", count("exists"), "text-slate-600"],
        ["Lỗi, không nhập", count("error"), "text-red-600"],
      ];

  return (
    <Modal
      title="Nhập danh sách nhân sự từ file"
      onClose={() => !progress && onClose()}
      size="xl"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onClose} disabled={!!progress}>
            {finished ? "Đóng" : "Hủy"}
          </Button>
          {source && !preview && (
            <Button
              type="button"
              onClick={() => file && previewMutation.mutate({ file, sheet: source.sheet })}
              disabled={reading || !!mappingError}
            >
              {previewMutation.isPending ? "Đang kiểm tra..." : "Tiếp tục"}
              <Icon name="arrow-right" className="h-4 w-4" />
            </Button>
          )}
          {preview && !finished && (
            <Button type="button" variant="ghost" onClick={() => setPreview(null)} disabled={!!progress}>
              Quay lại ghép cột
            </Button>
          )}
          {preview && (!finished || pending.length > 0) && (
            <Button type="button" onClick={run} disabled={!pending.length || !!progress}>
              <Icon name="upload" className="h-4 w-4" />
              {finished ? `Nhập lại ${pending.length} người` : `Nhập ${pending.length || ""} nhân sự`}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <label
          className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 px-4 text-center hover:border-brand-500 hover:bg-brand-50/50 ${
            file ? "py-4" : "py-10"
          }`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!reading) pickFile(e.dataTransfer.files[0]);
          }}
        >
          <Icon
            name={reading ? "spinner" : "upload"}
            className={`h-7 w-7 text-brand-700 ${reading ? "animate-spin" : ""}`}
          />
          <span className="break-all text-sm font-medium text-slate-700">
            {reading ? "Đang đọc và kiểm tra file..." : file ? file.name : "Bấm hoặc kéo thả file Excel (.xlsx) vào đây"}
          </span>
          <span className="text-xs text-slate-400">
            {file ? "Bấm để chọn file khác" : `Mỗi dòng là một nhân sự, tối đa ${MAX_MB}MB`}
          </span>
          <input
            type="file"
            accept=".xlsx"
            className="sr-only"
            disabled={reading}
            onChange={(e) => {
              pickFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>

        {!source && (
          <div className="rounded-lg bg-brand-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
            <p>
              <span className="font-semibold text-slate-700">Cấu trúc file:</span> theo file danh sách nhân sự của công ty thì các
              cột tự ghép đủ. Tên cột khác cũng được, chọn lại ở bước sau.
            </p>
            <p className="mt-1">
              <span className="font-semibold text-slate-700">Bắt buộc có:</span> {Object.values(REQUIRED_EMPLOYEE_FIELDS).join(", ")}. Zei
              Level tự lấy theo chức danh. Dòng thiếu hoặc sai các mục này sẽ không được nhập và báo rõ lý do.
            </p>
            <p className="mt-1">
              Người trùng số điện thoại, CCCD hoặc trùng cả họ tên và ngày sinh sẽ được bỏ qua. Mã NV
              (tài khoản đăng nhập) do hệ thống tự sinh. File ở các cột HĐ thử việc, HĐLĐ, Cam kết/bảo mật, Link hồ sơ (link Google Drive)
              được sao chép vào hồ sơ từng người.
            </p>
          </div>
        )}

        {source && !preview && (
          <>
            {source.sheets.length > 1 && (
              <label className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-600">
                Trang tính
                <select
                  value={source.sheet}
                  disabled={reading}
                  onChange={(e) => file && readFile(file, e.target.value)}
                  className="max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-normal focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                >
                  {source.sheets.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <ImportColumnMapping source={source} mapping={mapping} onChange={setMapping} />
            {mappingError && <p className="text-sm font-medium text-red-600">{mappingError}</p>}
          </>
        )}

        {preview && (
          <>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {summary.map(([label, value, className]) => (
                <div key={label}>
                  <p className={`text-xl font-bold tabular-nums ${className}`}>{value}</p>
                  <p className="text-xs text-slate-500">{label}</p>
                </div>
              ))}
            </div>

            {preview.problems.length > 0 && (
              <div className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800" role="alert">
                <p className="flex items-center gap-2 font-semibold">
                  <Icon name="alert" className="h-4 w-4 shrink-0" />
                  {rows.filter((row) => row.status === "error").length} dòng lỗi, không nhập được. Lý do:
                </p>
                <ul className="mt-1.5 max-h-40 list-disc space-y-1 overflow-y-auto pl-9">
                  {preview.problems.map(({ message, row_numbers }) => (
                    <li key={message}>
                      <span className="font-medium">{message}</span>{" "}
                      <span className="text-xs text-red-700">
                        ({row_numbers.length > 10 ? `${row_numbers.length} dòng: ${row_numbers.slice(0, 10).join(", ")}...` : `dòng ${row_numbers.join(", ")}`})
                      </span>
                    </li>
                  ))}
                </ul>
                {preview.problems.some(({ message }) => /^(Chưa có (phòng ban|chức danh)|Chức danh mới)/.test(message)) && (
                  <p className="mt-2 text-xs">
                    Thêm phòng ban / chức danh còn thiếu ở nút <strong>Phòng ban &amp; chức danh</strong> trên trang Hồ sơ nhân
                    sự (chỉ Quản trị hệ thống; chức danh kèm Zei Level), hoặc sửa tên trong file, rồi nhập lại.
                  </p>
                )}
              </div>
            )}

            {!finished && preview.new_positions.length > 0 && (
              <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <Icon name="alert" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Chức danh chưa có, sẽ được tạo thêm: <strong>{preview.new_positions.join(", ")}</strong>. Nếu là viết sai
                  tên, hãy sửa trong file rồi chọn lại.
                </span>
              </p>
            )}

            {!finished && existing.length > 0 && (
              <label className="flex cursor-pointer items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={fillExisting}
                  onChange={(e) => setFillExisting(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-brand-700"
                />
                <span>
                  Bổ sung file đính kèm, link hồ sơ còn thiếu cho {existing.length} người đã có (không sửa thông tin
                  khác)
                </span>
              </label>
            )}

            {/* Điện thoại, máy tính bảng: danh sách gọn, thấy ngay lý do lỗi mà không phải kéo ngang */}
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 lg:hidden">
              {rows.map((row) => (
                <li key={row.row_number} className="px-3 py-2.5 text-sm">
                  <p className="font-medium text-slate-800">
                    {row.full_name || "(Chưa có họ tên)"}{" "}
                    <span className="text-xs font-normal text-slate-400">dòng {row.row_number}</span>
                  </p>
                  <p className="mb-1.5 mt-0.5 text-xs text-slate-500">
                    {[
                      row.position,
                      row.position_level && POSITION_LEVEL_LABELS[row.position_level],
                      row.department,
                      row.phone,
                      row.national_id && `CCCD ${row.national_id}`,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                  <RowOutcome row={row} result={results[row.row_number]} />
                </li>
              ))}
            </ul>
            <div className="hidden max-h-[45vh] overflow-auto rounded-lg border border-slate-200 lg:block">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-brand-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    {["Dòng", "Họ và tên", "SĐT / CCCD", "Phòng ban", "Chức danh", "Kết quả"].map((label) => (
                      <th key={label} className="whitespace-nowrap px-3 py-2 font-semibold">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => {
                    const result = results[row.row_number];
                    return (
                      <tr key={row.row_number} className="align-top">
                        <td className="px-3 py-2 tabular-nums text-slate-400">{row.row_number}</td>
                        <td className="min-w-[9rem] px-3 py-2 font-medium text-slate-800">{row.full_name || "—"}</td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums text-slate-500">
                          <p>{row.phone ?? "—"}</p>
                          <p className="text-xs text-slate-400">{row.national_id ?? "Chưa có CCCD"}</p>
                        </td>
                        <td className="min-w-[8rem] px-3 py-2 text-slate-500">{row.department ?? "—"}</td>
                        <td className="min-w-[7rem] px-3 py-2 text-slate-500">{row.position ?? "—"}
                          {row.position_level && <p className="text-xs text-slate-400">{POSITION_LEVEL_LABELS[row.position_level]}</p>}
                        </td>
                        <td className="min-w-[13rem] px-3 py-2">
                          <RowOutcome row={row} result={result} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {progress && (
        <BlockingLoader
          title="Đang nhập nhân sự"
          message={`${progress.step}. Vui lòng không đóng, tải lại hoặc rời khỏi màn này cho tới khi xong.`}
          icon="personnel"
          progress={progress}
          unit="nhân sự"
        />
      )}
    </Modal>
  );
}
