import { PageShell } from "@/components/layout/PageShell";
import { FeatureCard } from "@/components/ui/FeatureCard";
import { Icon } from "@/components/ui/Icon";
import { MODULES, type ModuleConfig } from "@/config/modules";
import { useAuthStore } from "@/store/authStore";
import { useFavoritesStore } from "@/store/favoritesStore";

const EMPTY: string[] = [];

export function HomePage() {
  const userKey = useAuthStore((s) => (s.user ? String(s.user.id) : "guest"));
  const favoriteKeys = useFavoritesStore((s) => s.byUser[userKey] ?? EMPTY);
  const toggleFavorite = useFavoritesStore((s) => s.toggle);

  // Giữ thứ tự theo lúc bấm chọn; bỏ qua key không còn tồn tại trong MODULES
  const favoriteModules = favoriteKeys
    .map((key) => MODULES.find((m) => m.key === key))
    .filter((m): m is ModuleConfig => Boolean(m));

  const renderCard = (mod: ModuleConfig) => (
    <FeatureCard
      key={mod.key}
      icon={mod.icon}
      title={mod.title}
      description={mod.description}
      to={mod.path}
      favorite={{
        active: favoriteKeys.includes(mod.key),
        onToggle: () => toggleFavorite(userKey, mod.key),
      }}
    />
  );

  return (
    <PageShell>
      <section className="border-b border-slate-200 bg-gradient-to-b from-brand-50 to-slate-50">
        <div className="mx-auto max-w-7xl px-4 py-16 text-center sm:px-6 lg:px-8">
          <span className="inline-flex items-center rounded-full bg-brand-100 px-3 py-1 text-xs font-medium text-brand-700">
            HKMedi One v1.0
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Vận hành doanh nghiệp tập trung, gọn nhẹ và trực quan
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-slate-600">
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

      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-6 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Chức năng chính</h2>
          <span className="text-sm text-slate-400">{MODULES.length} phân hệ</span>
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map(renderCard)}
        </div>
      </section>
    </PageShell>
  );
}
