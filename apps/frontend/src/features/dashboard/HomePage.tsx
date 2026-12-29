import { useState } from "react";

import { ACCESS_ADMIN_ROLES } from "@/api/access";
import { PageShell } from "@/components/layout/PageShell";
import { AccessButton } from "@/components/ui/AccessButton";
import { AppTile } from "@/components/ui/AppTile";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { Icon } from "@/components/ui/Icon";
import { KeyAccessModal } from "@/components/ui/KeyAccessModal";
import { ManageSheet } from "@/components/ui/ManageSheet";
import { GuestHome } from "@/features/dashboard/GuestHome";
import { findAccessItem } from "@/config/accessRegistry";
import { MODULES, type ModuleConfig } from "@/config/modules";
import { useMe } from "@/hooks/useMe";
import { useVisibleModules } from "@/hooks/useVisibleModules";
import { useAuthStore } from "@/store/authStore";
import { useFavoritesStore } from "@/store/favoritesStore";

const EMPTY: string[] = [];

const ADMIN_LINKS = [
  {
    icon: "shield",
    title: "Quản lý phân quyền",
    shortTitle: "Phân quyền",
    description: "Xem và sửa hiện trạng phân quyền của mọi chức năng, nhóm và tài liệu ở cùng một nơi.",
    path: "/admin/access",
  },
  {
    icon: "history",
    title: "Nhật ký lỗi",
    shortTitle: "Nhật ký lỗi",
    description: "Mọi lỗi xảy ra trong hệ thống: lỗi gì, ở đâu, ai gặp và cách xử lý. Lưu 6 tháng gần nhất.",
    path: "/admin/logs",
  },
  {
    icon: "activity",
    title: "Tình trạng hệ thống",
    shortTitle: "Tình trạng",
    description: "Kết nối, dung lượng còn lại của máy chủ và Google Drive, sao lưu dữ liệu: đang tốt hay cần xử lý.",
    path: "/admin/status",
  },
] as const;

export function HomePage() {
  const user = useAuthStore((s) => s.user);
  const userKey = user ? String(user.id) : "guest";
  const canManageAccess = !!user && ACCESS_ADMIN_ROLES.includes(user.role);
  const favoriteKeys = useFavoritesStore((s) => s.byUser[userKey] ?? EMPTY);
  const toggleFavorite = useFavoritesStore((s) => s.toggle);
  const { visible, isLoading, isLoggedIn } = useVisibleModules();
  const [accessModule, setAccessModule] = useState<ModuleConfig | null>(null);
  const [managing, setManaging] = useState(false);
  const { data: me } = useMe();
  const displayName = me?.employee?.full_name || user?.username;

  // Hệ thống nội bộ: chưa đăng nhập thì KHÔNG hiện chức năng nào, chỉ khẩu hiệu + lời nhắc đăng nhập
  if (!isLoggedIn) {
    return (
      <PageShell>
        <GuestHome />
      </PageShell>
    );
  }

  // Chỉ hiện chức năng được phân quyền; đang tải -> chưa hiện gì để không nháy chức năng bị giới hạn.
  const modules = visible ? MODULES.filter((m) => visible.has(m.key)) : [];

  // Giữ thứ tự theo lúc bấm chọn; bỏ qua key không còn tồn tại / không còn được xem
  const favoriteModules = favoriteKeys
    .map((key) => modules.find((m) => m.key === key))
    .filter((m): m is ModuleConfig => Boolean(m));

  const accessButton = (mod: ModuleConfig) => (
    <AccessButton
      restricted={!!visible?.get(mod.key)?.is_restricted}
      blocked={!!visible?.get(mod.key)?.is_blocked}
      defaultTitle={mod.adminOnlyByDefault ? "Chỉ Quản trị hệ thống" : undefined}
      onClick={() => setAccessModule(mod)}
    />
  );

  // Điện thoại: 1 lưới icon duy nhất, chức năng yêu thích đứng đầu (không lặp thành mục riêng)
  const tileModules = [...favoriteModules, ...modules.filter((m) => !favoriteKeys.includes(m.key))];

  const renderCard = (mod: ModuleConfig) => (
    <FeatureCard
      key={mod.key}
      icon={mod.icon}
      title={mod.title}
      description={mod.description}
      to={mod.path}
      tone={mod.highlight ? "solid" : undefined}
      actionLabel={mod.highlight ? "Gửi yêu cầu" : undefined}
      favorite={{
        active: favoriteKeys.includes(mod.key),
        onToggle: () => toggleFavorite(userKey, mod.key),
      }}
      footerAction={
        canManageAccess && !mod.openToAll ? accessButton(mod) : undefined
      }
    />
  );

  return (
    <PageShell>
      {/* ===== Điện thoại: chức năng là icon cỡ ứng dụng, thấy hết trong 1 màn hình ===== */}
      <div className="sm:hidden">
        <section className="bg-brand-700 px-4 pb-14 pt-4 text-white">
          <p className="text-sm text-brand-100">{user ? "Xin chào," : "Nền tảng nội bộ"}</p>
          <h1 className="truncate text-xl font-bold">{user ? displayName : "HKMedi One"}</h1>
        </section>

        <div className="-mt-10 space-y-4 px-4 pb-6">
          <section className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
            <div className="mb-2 flex min-h-[2.5rem] items-center justify-between pl-1">
              <h2 className="text-sm font-semibold text-slate-900">Chức năng</h2>
              {tileModules.length > 0 && (
                <button
                  type="button"
                  onClick={() => setManaging(true)}
                  className="inline-flex h-10 items-center gap-1 rounded-lg px-2 text-sm font-medium text-brand-700 active:bg-brand-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  Tùy chỉnh
                </button>
              )}
            </div>
            {isLoading ? (
              <div className="flex justify-center py-10">
                <Icon name="spinner" className="h-6 w-6 animate-spin text-brand-500" />
              </div>
            ) : tileModules.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">Bạn chưa được cấp quyền chức năng nào.</p>
            ) : (
              <div className="grid grid-cols-4 gap-x-1 gap-y-3">
                {tileModules.map((mod) => (
                  <AppTile
                    key={mod.key}
                    icon={mod.icon}
                    label={mod.shortTitle}
                    to={mod.path}
                    tone={mod.highlight ? "solid" : "brand"}
                    starred={favoriteKeys.includes(mod.key)}
                  />
                ))}
              </div>
            )}
          </section>

          {canManageAccess && (
            <section className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
              <h2 className="mb-3 pl-1 pt-1 text-sm font-semibold text-slate-900">Quản trị</h2>
              <div className="grid grid-cols-4 gap-x-1 gap-y-3">
                {ADMIN_LINKS.map((link) => (
                  <AppTile key={link.path} icon={link.icon} label={link.shortTitle} to={link.path} />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* ===== Từ sm trở lên: thẻ đầy đủ mô tả ===== */}
      <div className="hidden sm:block">
      {/* Hero: nền navy thương hiệu #21408F, chữ trắng - đồng bộ với màn Đăng nhập */}
      <section className="relative overflow-hidden bg-brand-700">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
          <div className="absolute -bottom-32 right-0 h-80 w-80 rounded-full bg-brand-400/30 blur-3xl" />
        </div>
        <div className="relative mx-auto max-w-7xl px-4 py-16 text-center sm:px-6 lg:px-8">
          <span className="inline-flex items-center rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white ring-1 ring-inset ring-white/20">
            HKMedi One v1.0
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Vận hành doanh nghiệp tập trung, gọn nhẹ và trực quan
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-brand-100">
            Mọi nghiệp vụ nội bộ của doanh nghiệp trên
            cùng một nền tảng, truy cập mượt mà trên mọi thiết bị.
          </p>
        </div>
      </section>

      {favoriteModules.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:px-8">
          <div className="mb-6 flex items-baseline justify-between">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <Icon name="star" className="h-5 w-5 fill-current text-brand-500" />
              Yêu thích
            </h2>
            <span className="text-sm text-slate-400">{favoriteModules.length} chức năng</span>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {favoriteModules.map(renderCard)}
          </div>
        </section>
      )}

      {canManageAccess && (
        <section className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:px-8">
          <div className="mb-6 flex items-baseline justify-between">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <Icon name="shield" className="h-5 w-5 text-brand-700" />
              Quản trị
            </h2>
            <span className="text-sm text-slate-400">Chỉ Quản trị hệ thống</span>
          </div>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {/* Không thuộc MODULE_KEYS: phân quyền là quyền tối cao của admin, không cấu hình cho người khác */}
            {ADMIN_LINKS.map((link) => (
              <FeatureCard
                key={link.path}
                icon={link.icon}
                title={link.title}
                description={link.description}
                to={link.path}
              />
            ))}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Chức năng chính</h2>
          {!isLoading && <span className="text-sm text-slate-400">{modules.length} phân hệ</span>}
        </div>
        {isLoading ? (
          <div className="flex justify-center py-12">
            <Icon name="spinner" className="h-6 w-6 animate-spin text-brand-500" />
          </div>
        ) : modules.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-400">Bạn chưa được cấp quyền chức năng nào.</p>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">{modules.map(renderCard)}</div>
        )}
      </section>
      </div>

      {managing && (
        <ManageSheet
          title="Tùy chỉnh chức năng"
          onClose={() => setManaging(false)}
          rows={tileModules.map((mod) => {
            const starred = favoriteKeys.includes(mod.key);
            return {
              key: mod.key,
              icon: mod.icon,
              title: mod.title,
              description: mod.description,
              actions: (
                <>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(userKey, mod.key)}
                    aria-pressed={starred}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                      starred ? "border-brand-300 bg-brand-50 text-brand-700" : "border-slate-200 bg-white text-slate-600"
                    }`}
                  >
                    <Icon name="star" className={`h-3.5 w-3.5 ${starred ? "fill-current" : ""}`} />
                    {starred ? "Đang ghim đầu" : "Ghim lên đầu"}
                  </button>
                  {canManageAccess && !mod.openToAll && accessButton(mod)}
                </>
              ),
            };
          })}
        />
      )}

      {accessModule && findAccessItem(accessModule.key) && (
        <KeyAccessModal
          item={findAccessItem(accessModule.key)!}
          subjectName={accessModule.title}
          onClose={() => setAccessModule(null)}
        />
      )}
    </PageShell>
  );
}
