import axios from "axios";

import { uploadDocument, type UploadConfig, type UploadDocumentInput } from "@/api/documents";
import { reportError } from "@/lib/errorReporter";
import { getErrorDetail } from "@/lib/errors";

const RETRY_DELAYS_MS = [2000, 4000, 8000];

/** Mã chống tạo trùng khi gửi lại. Không dùng crypto.randomUUID vì chỉ có trên https/localhost. */
export function createUploadKey(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Lý do file không hợp lệ, null nếu dùng được. Backend vẫn kiểm tra lại. */
export function getFileProblem(file: File, config: UploadConfig): string | null {
  const extension = file.name.includes(".") ? file.name.split(".").pop()!.toLowerCase() : "";
  if (!config.extensions.includes(extension)) return "định dạng không được hỗ trợ";
  if (file.size === 0) return "file rỗng";
  if (file.size > config.max_size_mb * 1024 * 1024) return `vượt quá ${config.max_size_mb}MB`;
  return null;
}

/** Rớt mạng hoặc server đang bận (429) thì tự gửi lại; lỗi khác báo ngay. */
async function uploadWithRetry(input: UploadDocumentInput): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await uploadDocument(input);
      return;
    } catch (error) {
      const temporary = axios.isAxiosError(error) && (!error.response || error.response.status === 429);
      if (!temporary || attempt >= RETRY_DELAYS_MS.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }
}

/**
 * Tải nhiều tài liệu, luôn giữ tối đa `concurrency` file chạy cùng lúc: file nào xong thì file kế
 * tiếp vào ngay, không phải chờ hết cả lô. File lỗi không làm dừng các file khác.
 *
 * Trả về lỗi của từng file hỏng, theo upload_key.
 */
export async function uploadDocuments(
  inputs: UploadDocumentInput[],
  concurrency: number,
  onProgress: (done: number) => void,
): Promise<Map<string, string>> {
  const errors = new Map<string, string>();
  let next = 0;
  let done = 0;

  async function worker() {
    while (next < inputs.length) {
      const input = inputs[next++];
      try {
        await uploadWithRetry(input);
      } catch (error) {
        reportError(error);
        const detail = getErrorDetail(error);
        errors.set(
          input.upload_key,
          typeof detail === "string" ? detail : "Không tải lên được. Kiểm tra kết nối mạng rồi thử lại.",
        );
      }
      onProgress(++done);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, inputs.length) }, worker));
  return errors;
}
