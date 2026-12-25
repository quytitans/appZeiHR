import fs from "node:fs";
import path from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/**
 * Chép bộ giải mã (ảnh scan JBIG2/JPEG2000/fax), bảng mã và font chuẩn của pdf.js vào bản build. PdfViewer
 * chỉ tải khi file PDF cần tới. Đường dẫn có số phiên bản vì /assets được trình duyệt cache 1 năm.
 */
function pdfjsResources(): Plugin {
  return {
    name: "pdfjs-resources",
    apply: "build",
    generateBundle() {
      const root = path.resolve(__dirname, "node_modules/pdfjs-dist");
      const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
      for (const dir of ["wasm", "cmaps", "standard_fonts"]) {
        for (const file of fs.readdirSync(path.join(root, dir))) {
          this.emitFile({
            type: "asset",
            fileName: `assets/pdfjs-${version}/${dir}/${file}`,
            source: fs.readFileSync(path.join(root, dir, file)),
          });
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfjsResources()],
  build: {
    rollupOptions: {
      output: {
        // Worker của pdf.js là file .mjs: nginx không biết đuôi này, trả application/octet-stream và trình
        // duyệt chặn (nosniff) -> không xem nhanh được PDF. Xuất ra đuôi .js để server nào cũng trả đúng kiểu.
        assetFileNames: (asset) =>
          asset.name?.endsWith(".mjs") ? "assets/[name]-[hash].js" : "assets/[name]-[hash][extname]",
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    host: true,
    port: 5173,
    // Chạy trong Docker trên Windows, bind mount không phát sự kiện thay đổi file vào
    // container -> phải polling thì hot reload mới nhận code mới
    watch: { usePolling: true, interval: 300 },
  },
});
