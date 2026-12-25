import { useQuery } from "@tanstack/react-query";

import { getSystemLog, type SystemLogDetail as LogDetail } from "@/api/systemLogs";
import { formatLogTime, LEVELS, SOURCES, whereOf, who } from "@/features/system-logs/shared";
import { copyText } from "@/lib/clipboard";
import { getErrorDetail } from "@/lib/errors";
import { toast } from "@/lib/toast";

/** Các dòng key: value - dùng chung cho màn hình và nút copy */
function factsOf(log: LogDetail): [string, string][] {
  const facts: [string, string | number | null | undefined | false][] = [
    ["code", log.code],
    ["level", LEVELS[log.level].tag],
    ["source", `${SOURCES[log.source].tag} (${SOURCES[log.source].label})`],
    ["feature", log.feature],
    ["time", formatLogTime(log.created_at)],
    ["last_seen", log.occurrences > 1 && `${formatLogTime(log.last_seen_at)} (x${log.occurrences})`],
    ["message", log.message],
    ["hint", log.hint],
    ["request", log.path && whereOf(log)],
    ["page", log.page],
    ["user", who(log)],
    ["exception", log.error_type],
    ["at", log.location],
    ["ip", log.ip],
    ["user_agent", log.user_agent],
  ];
  return facts.filter(([, value]) => value).map(([key, value]) => [key, String(value)]);
}

function toText(log: LogDetail) {
  return [
    ...factsOf(log).map(([key, value]) => `${key}: ${value}`),
    log.details && `details: ${JSON.stringify(log.details, null, 2)}`,
    log.traceback && `traceback:\n${log.traceback}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** details dạng danh sách dễ đọc; phần không nhận ra thì in JSON */
function detailLines({ details }: LogDetail): string[] {
  if (!details) return [];
  if (details.fields) return details.fields.map((f) => `${f.field}: ${f.error} [${f.type}]`);
  if (details.problems) {
    return [
      `file=${details.file ?? "?"} sheet=${details.sheet ?? "?"} error_rows=${details.error_rows}/${details.total_rows}`,
      ...details.problems.map((p) => `${p.message}  → dòng [${p.row_numbers.join(", ")}]`),
    ];
  }
  if (details.failed || details.skipped) {
    return [
      ...(details.failed ?? []).map((text) => `failed: ${text}`),
      ...(details.skipped ?? []).map((text) => `skipped: ${text}`),
    ];
  }
  return JSON.stringify(details, null, 2).split("\n");
}

const VALUE_CLASS: Record<string, string> = { message: "text-white", hint: "text-brand-300", at: "text-amber-300" };

/** Chi tiết 1 dòng log, bung ngay dưới dòng đó */
export function SystemLogDetail({ id }: { id: number }) {
  const query = useQuery({ queryKey: ["system-log", id], queryFn: () => getSystemLog(id), staleTime: 0 });
  const log = query.data;

  if (query.isLoading) return <p className="border-l-2 border-slate-700 px-4 py-2 text-slate-500">loading...</p>;
  if (!log) {
    return (
      <p className="border-l-2 border-red-500 px-4 py-2 text-red-400">
        {getErrorDetail(query.error) ?? "Không tải được chi tiết, thử lại."}
      </p>
    );
  }

  const details = detailLines(log);
  return (
    <div className={`border-l-2 bg-black/40 px-4 py-3 ${log.level === "error" ? "border-red-500" : "border-amber-500"}`}>
      <div className="flex justify-end sm:float-right">
        <button
          type="button"
          onClick={async () => {
            if (await copyText(toText(log))) toast.success("Đã copy chi tiết lỗi");
            else toast.error("Không copy được");
          }}
          className="border border-slate-600 px-2 py-0.5 text-slate-300 hover:border-slate-400 hover:text-white focus:outline-none focus-visible:ring-1 focus-visible:ring-brand-300"
        >
          [copy]
        </button>
      </div>
      <dl>
        {factsOf(log).map(([key, value]) => (
          <div key={key} className="flex gap-2">
            <dt className="w-[11ch] shrink-0 text-slate-500">{key}</dt>
            <dd className={`min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] ${VALUE_CLASS[key] ?? "text-slate-300"}`}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {details.length > 0 && (
        <>
          <p className="mt-3 text-slate-500"># details</p>
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap text-slate-200 [overflow-wrap:anywhere]">{details.join("\n")}</pre>
        </>
      )}
      {log.traceback && (
        <>
          <p className="mt-3 text-slate-500"># traceback</p>
          <pre className="max-h-96 overflow-auto text-slate-400">{log.traceback}</pre>
        </>
      )}
    </div>
  );
}
