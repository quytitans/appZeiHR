/**
 * Bảng màu thương hiệu HKMedi (bộ nhận diện chính thức - xem CLAUDE.md mục "Màu thương hiệu"):
 *   Màu chính (nền): #F3F7FF, #FFFFFF   ·   Màu phụ (chữ/nhấn): #21408F (navy), #000000
 *
 * Hai mốc CỐ ĐỊNH, không được đổi giá trị:
 *   - brand-700 = #21408F  -> nút chính, link, chữ nhấn, tab/trạng thái active, logo
 *   - brand-50  = #F3F7FF  -> nền trang, nền nhạt của chip/badge/hàng hover
 * Các sắc còn lại nội suy từ 2 mốc trên (cùng hue ~223°), chỉ dùng cho hover/viền/focus ring.
 * Mọi phân hệ chỉ dùng thang này cho màu nhấn; đỏ/amber chỉ dành cho lỗi/cảnh báo.
 */
const brand = {
  50: "#F3F7FF", // màu chính (nền) - từ bộ nhận diện
  100: "#E4ECFC",
  200: "#C9D8F7",
  300: "#A3BCEE",
  400: "#7093DC",
  500: "#466CC6",
  600: "#2E52AB",
  700: "#21408F", // màu phụ (chữ/nhấn) - từ bộ nhận diện
  800: "#1A3374",
  900: "#14285A",
  950: "#0C1838",
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "media",
  theme: {
    extend: {
      colors: {
        brand,
        primary: brand,
      },
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};
