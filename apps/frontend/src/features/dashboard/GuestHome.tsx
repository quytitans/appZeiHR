import { Link } from "react-router-dom";

import { Icon, type IconName } from "@/components/ui/Icon";

/** Khẩu hiệu tinh thần làm việc - nội dung tĩnh, không lộ chức năng nào của hệ thống. */
const VALUES: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "star",
    title: "Tận tâm trong từng việc nhỏ",
    body: "Chất lượng bắt đầu từ sự chu đáo ở mỗi hồ sơ, mỗi cuộc gọi, mỗi lần đồng hành cùng khách hàng.",
  },
  {
    icon: "trophy",
    title: "Cống hiến hôm nay, vững vàng ngày mai",
    body: "Mỗi đóng góp của bạn là một viên gạch xây nền móng cho HKMedi và cho chính sự nghiệp của bạn.",
  },
  {
    icon: "users",
    title: "Đồng lòng một mục tiêu",
    body: "Khi mọi phòng ban cùng chung tay, việc khó trở nên khả thi và kết quả trở nên bền vững.",
  },
  {
    icon: "check",
    title: "Chủ động – Trách nhiệm – Đúng hẹn",
    body: "Làm chủ công việc của mình, giữ đúng cam kết và lên tiếng sớm khi cần hỗ trợ.",
  },
  {
    icon: "training",
    title: "Học mỗi ngày, tiến mỗi ngày",
    body: "Không ngừng học hỏi để phục vụ tốt hơn hôm qua – mỗi người giỏi hơn, cả tập thể mạnh hơn.",
  },
  {
    icon: "shield",
    title: "Minh bạch để tin cậy",
    body: "Thông tin rõ ràng, quy trình rõ ràng giúp mọi người yên tâm làm việc và tin tưởng lẫn nhau.",
  },
];

function LoginButton({ className = "" }: { className?: string }) {
  return (
    <Link
      to="/login"
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${className}`}
    >
      Đăng nhập
      <Icon name="arrow-right" className="h-4 w-4" />
    </Link>
  );
}

/**
 * Trang chủ khi CHƯA đăng nhập: hệ thống nội bộ nên không hiện bất kỳ chức năng nào - chỉ có khẩu hiệu
 * tinh thần làm việc và lời nhắc đăng nhập. Đăng nhập xong mới thấy chức năng, theo đúng phân quyền.
 */
export function GuestHome() {
  return (
    <>
      {/* Hero: nền navy thương hiệu, đồng bộ màn Đăng nhập */}
      <section className="relative overflow-hidden bg-brand-700">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-white/10 blur-3xl" />
          <div className="absolute -bottom-32 right-0 h-80 w-80 rounded-full bg-brand-400/30 blur-3xl" />
        </div>
        <div className="relative mx-auto max-w-4xl px-4 py-14 text-center sm:px-6 sm:py-20 lg:px-8">
          <span className="inline-flex items-center rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white ring-1 ring-inset ring-white/20">
            Nền tảng nội bộ HKMedi One
          </span>
          <h1 className="mt-4 text-2xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
            Làm việc bằng cả trái tim và trí tuệ
            <span className="block text-brand-100">vì lợi ích của khách hàng</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm text-brand-100 sm:text-base">
            Tận tâm với khách hàng, trách nhiệm với đồng đội, tự hào với từng việc mình làm – đó là tinh thần
            của người HKMedi.
          </p>
          <LoginButton className="mt-8 bg-white text-brand-700 hover:bg-brand-50 focus-visible:ring-white focus-visible:ring-offset-brand-700" />
        </div>
      </section>

      {/* Lời nhắc: chỉ là dòng chú thích nhẹ - nút ở hero là lời kêu gọi DUY NHẤT; "đăng nhập" là liên kết
          nhấn màu để gây chú ý mà không cạnh tranh với nút chính. Không đè lên hero. */}
      <section className="mx-auto max-w-3xl px-4 pt-10 sm:px-6 lg:px-8">
        <p className="flex items-start justify-center gap-2.5 text-center text-sm leading-relaxed text-slate-500 sm:items-center">
          <Icon name="lock" className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 sm:mt-0" />
          <span>
            Hệ thống nội bộ dành cho nhân viên HKMedi. Vui lòng{" "}
            <Link
              to="/login"
              className="rounded font-semibold text-brand-700 underline decoration-brand-300 decoration-2 underline-offset-4 transition-colors hover:text-brand-800 hover:decoration-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              đăng nhập
            </Link>{" "}
            để sử dụng các chức năng theo quyền được cấp.
          </span>
        </p>
        <p className="mt-1.5 text-center text-xs text-slate-400">
          Chưa có tài khoản hoặc quên mật khẩu? Liên hệ phòng Nhân sự hoặc Quản trị hệ thống.
        </p>
      </section>

      {/* Khẩu hiệu tinh thần làm việc */}
      <section className="mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 lg:px-8">
        <div className="mb-6 text-center">
          <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">Tinh thần người HKMedi</h2>
          <p className="mt-1 text-sm text-slate-500">Những giá trị chúng ta cùng giữ trong từng ngày làm việc</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {VALUES.map((value) => (
            <article key={value.title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <Icon name={value.icon} className="h-5 w-5" />
              </span>
              <h3 className="mt-4 text-base font-semibold text-slate-900">{value.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{value.body}</p>
            </article>
          ))}
        </div>

        <figure className="mx-auto mt-10 max-w-3xl rounded-2xl bg-brand-50 px-6 py-8 text-center ring-1 ring-inset ring-brand-100">
          <Icon name="lightbulb" className="mx-auto h-6 w-6 text-brand-700" />
          <blockquote className="mt-3 text-lg font-medium leading-relaxed text-brand-800 sm:text-xl">
            “Không có việc nhỏ khi được làm bằng cả trái tim. Sự tận tâm của mỗi người tạo nên niềm tin của khách
            hàng vào cả tập thể.”
          </blockquote>
          <figcaption className="mt-3 text-sm text-brand-700">— Tinh thần HKMedi</figcaption>
        </figure>
      </section>
    </>
  );
}
