import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { getDocumentShortcuts } from "@/api/documents";
import { Icon, type IconName } from "@/components/ui/Icon";
import { DocumentPreviewModal, type PreviewTarget } from "@/features/documents/components/DocumentPreviewModal";
import { FavoriteButton } from "@/features/documents/components/FileActions";
import { FileTypeIcon } from "@/features/documents/components/FileTypeIcon";
import { formatFileSize } from "@/features/documents/fileTypes";
import { formatDateTime } from "@/features/documents/format";
import type { DocumentShortcut } from "@/types/documents";

function ShortcutList({
  icon,
  title,
  items,
  empty,
  timeLabel,
  onOpen,
}: {
  icon: IconName;
  title: string;
  items: DocumentShortcut[];
  empty: string;
  timeLabel: string;
  onOpen: (item: DocumentShortcut) => void;
}) {
  return (
    <section
      // Điện thoại: chưa có gì thì ẩn cả khối, nhường chỗ cho nhóm tài liệu
      className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${items.length === 0 ? "max-sm:hidden" : ""}`}
    >
      <h2 className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
        <Icon name={icon} className="h-4 w-4 text-brand-700" />
        {title}
        {items.length > 0 && <span className="font-normal text-slate-400">({items.length})</span>}
      </h2>
      {items.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-slate-400">{empty}</p>
      ) : (
        <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
          {items.map((item) => {
            const size = formatFileSize(item.file_size);
            return (
              <li key={item.id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50/60">
                <FileTypeIcon fileName={item.file_name} />
                <div className="min-w-0 flex-1">
                  {item.can_open ? (
                    <button
                      type="button"
                      onClick={() => onOpen(item)}
                      title={`Xem trước ${item.title}`}
                      className="block max-w-full truncate rounded text-left text-sm font-medium text-slate-900 hover:text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    >
                      {item.title}
                      {item.is_locked && <Icon name="lock" className="ml-1.5 inline h-3 w-3 text-amber-600" />}
                    </button>
                  ) : (
                    <span
                      title={`Tài liệu đang tạm khóa${item.lock_reason ? `: ${item.lock_reason}` : ""}`}
                      className="flex max-w-full items-center gap-1.5 text-sm font-medium text-slate-400"
                    >
                      <span className="truncate">{item.title}</span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                        <Icon name="lock" className="h-3 w-3" />
                        Tạm khóa
                      </span>
                    </span>
                  )}
                  <p className="truncate text-xs text-slate-400">
                    {item.group_id ? (
                      <Link to={`/documents/${item.group_id}`} className="hover:text-brand-700 hover:underline">
                        {item.group_name}
                      </Link>
                    ) : (
                      "Chưa phân nhóm"
                    )}
                    {size && ` · ${size}`}
                    {` · ${timeLabel} ${formatDateTime(item.at)}`}
                  </p>
                </div>
                <FavoriteButton documentId={item.id} active={item.is_favorite} size="md" />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Đầu trang Tài liệu văn bản ban hành: tài liệu đã ghim và xem gần đây của người đang đăng nhập */
export function DocumentShortcutsPanel() {
  const [previewing, setPreviewing] = useState<PreviewTarget | null>(null);
  const { data } = useQuery({ queryKey: ["document-shortcuts"], queryFn: getDocumentShortcuts });
  if (!data) return null;

  const open = (item: DocumentShortcut) =>
    setPreviewing({ id: item.id, title: item.title, fileName: item.file_name, fileSize: item.file_size, shareable: true });

  return (
    <div className="mb-8 grid grid-cols-1 gap-4 max-sm:order-last max-sm:mb-0 max-sm:mt-4 sm:gap-5 lg:grid-cols-2">
      <ShortcutList
        icon="star"
        title="Đã ghim"
        items={data.favorites}
        empty="Bấm ngôi sao cạnh tên tài liệu để ghim vào đây."
        timeLabel="ghim"
        onOpen={open}
      />
      <ShortcutList
        icon="history"
        title="Xem gần đây"
        items={data.recent}
        empty="Tài liệu bạn xem hoặc tải về sẽ hiện ở đây."
        timeLabel="xem"
        onOpen={open}
      />
      {previewing && <DocumentPreviewModal target={previewing} onClose={() => setPreviewing(null)} />}
    </div>
  );
}
