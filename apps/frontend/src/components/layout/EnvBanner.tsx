import { useQuery } from "@tanstack/react-query";

import { apiClient } from "@/api/client";

/**
 * Dải cảnh báo ở môi trường dev (dev.hkmedione.com) để không nhầm với product. Môi trường đọc từ backend LÚC
 * CHẠY (GET /meta, theo APP_ENV trong .env) - không phải lúc build - vì dev và product dùng chung 1 image.
 */
export function EnvBanner() {
  const { data } = useQuery({
    queryKey: ["app-meta"],
    queryFn: async () => (await apiClient.get<{ env: string }>("/meta")).data,
    staleTime: Infinity,
    retry: false,
  });
  if (data?.env !== "dev") return null;
  return (
    <div className="bg-amber-500 px-4 py-1 text-center text-xs font-semibold uppercase tracking-wide text-white">
      Môi trường DEV · dữ liệu thử nghiệm, không phải hệ thống thật
    </div>
  );
}
