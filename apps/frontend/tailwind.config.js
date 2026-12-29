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

/**
 * Thang cỡ chữ của cả app (user chốt: chữ to hơn mặc định của Tailwind khoảng 11%). [cỡ chữ, chiều cao dòng]
 * Muốn chữ to / nhỏ hơn thì sửa ở ĐÂY, không viết cỡ riêng kiểu text-[13px] trong component.
 *   2xs: nhãn rất nhỏ (huy hiệu, số đếm)  ·  table: chữ trong bảng nhiều cột  ·  sm: chữ thường của app
 */
const fontSize = {
  "2xs": ["0.78125rem", "1.125rem"], // 12.5px
  xs: ["0.84375rem", "1.25rem"], // 13.5px
  table: ["0.90625rem", "1.375rem"], // 14.5px
  sm: ["0.96875rem", "1.4375rem"], // 15.5px
  base: ["1.0625rem", "1.625rem"], // 17px
  lg: ["1.25rem", "1.75rem"], // 20px
  xl: ["1.375rem", "1.875rem"], // 22px
  "2xl": ["1.625rem", "2.125rem"], // 26px
  "3xl": ["2.0625rem", "2.5rem"], // 33px
  "4xl": ["2.5rem", "2.75rem"], // 40px
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "media",
  theme: {
    extend: {
      fontSize,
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
