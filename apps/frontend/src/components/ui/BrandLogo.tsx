/**
 * Logo chính thức HKmedi (file gốc: public/brand/logo-hkmedi.png, chữ navy #21408F trên nền
 * trong suốt) - chỉ đặt trên nền sáng (trắng / brand-50). Favicon & app icon sinh từ phần chữ
 * "HK" của logo này: public/brand/favicon*.{png,ico}, apple-touch-icon.png, icon-512.png.
 */
export function BrandLogo({ className = "h-9 w-auto" }: { className?: string }) {
  return <img src="/brand/logo-hkmedi.png" alt="HKmedi" className={className} draggable={false} />;
}
