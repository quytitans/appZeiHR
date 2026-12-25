import { apiClient } from "@/api/client";

export type StatusLevel = "good" | "warning" | "bad";
/** [từ mức này là "cần chú ý", từ mức này là "kém"] */
export type StatusLimits = [number, number];

export interface StatusCheck {
  level: StatusLevel;
  /** Giải thích + việc nên làm, chỉ có khi không tốt */
  note: string | null;
}

export interface LatencyCheck extends StatusCheck {
  ms: number;
  limits: StatusLimits;
}

export interface UsageCheck extends StatusCheck {
  total: number;
  used: number;
  free: number;
  percent: number;
  limits: StatusLimits;
}

export interface ServerStatus {
  env: string;
  uptime_seconds: number;
  disk: UsageCheck;
  memory: UsageCheck;
  cpu: StatusCheck & { percent: number; limits: StatusLimits; cores: number };
  database: LatencyCheck & { size: number };
}

export interface DriveStatus {
  connection: StatusCheck;
  latency: LatencyCheck | null;
  account: string | null;
  /** null = không giới hạn */
  token_expires_at: string | null;
  /** total / free / percent = null: tài khoản không giới hạn dung lượng */
  storage: (StatusCheck & {
    total: number | null;
    used: number;
    free: number | null;
    percent: number | null;
    trash: number;
  }) | null;
  /** null = môi trường không có sao lưu tự động (máy dev) */
  backup: (StatusCheck & { items: { taken_at: string; size: number }[] }) | null;
}

export async function getServerStatus(): Promise<ServerStatus> {
  return (await apiClient.get<ServerStatus>("/system-status/server")).data;
}

export async function getDriveStatus(): Promise<DriveStatus> {
  return (await apiClient.get<DriveStatus>("/system-status/drive")).data;
}

const PING_LIMITS: StatusLimits = [300, 1000];
const PING_COUNT = 5;

/** Đo từ thiết bị đang mở trang tới máy chủ: trung vị của vài lần gọi 1 API rất nhẹ. Dùng fetch trần vì header riêng
 *  của apiClient làm trình duyệt gọi thêm 1 lượt kiểm tra CORS khi chạy local. */
export async function measureConnection(): Promise<LatencyCheck> {
  const url = apiClient.getUri({ url: "/meta" });
  const ping = async () => {
    const started = performance.now();
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`Máy chủ trả ${response.status}`);
    await response.text();
    return performance.now() - started;
  };
  await ping(); // lần đầu tính cả thời gian mở kết nối
  const times: number[] = [];
  for (let i = 0; i < PING_COUNT; i++) times.push(await ping());
  const ms = Math.round(times.sort((a, b) => a - b)[Math.floor(PING_COUNT / 2)]);
  const level = ms >= PING_LIMITS[1] ? "bad" : ms >= PING_LIMITS[0] ? "warning" : "good";
  return {
    level,
    ms,
    limits: PING_LIMITS,
    note: level === "good" ? null : "Mạng từ thiết bị của bạn tới máy chủ đang chậm. Thử đổi Wi-Fi / 4G rồi bấm Làm mới.",
  };
}
