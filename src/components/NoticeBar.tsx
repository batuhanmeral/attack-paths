"use client";

import { useEffect } from "react";
import { useTranslations } from "use-intl";
import { useApp, type Notice } from "@/store/app";

export function NoticeBar() {
  const t = useTranslations();
  const notice = useApp((s) => s.notice);
  const notify = useApp((s) => s.notify);
  const reopenKept = useApp((s) => s.reopenKept);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => notify(null), notice.key === "openedKept" ? 12_000 : 6000);
    return () => clearTimeout(timer);
  }, [notice, notify]);

  const text = ({ key, detail = "" }: Notice): string => {
    switch (key) {
      case "imported":
        return t("file.imported");
      case "opened":
        return t("share.opened");
      case "openedKept":
        return t("share.openedKept");
      case "copied":
        return t("share.copied");
      case "undone":
        return t("menu.undone");
      case "applied":
        return t("report.applied", { id: detail });
      case "schema":
        return t("file.schema", { detail });
      default:
        return t(`file.${key}`);
    }
  };

  return (
    <div role="status" className="no-print pointer-events-none fixed inset-x-0 top-16 z-40 flex justify-center px-4">
      {notice && (
        <p className="pointer-events-auto flex max-w-xl items-center gap-3 rounded-[3px] bg-ink py-2 pr-2 pl-4 text-paper shadow-lg">
          {text(notice)}
          {notice.kept && (
            <button
              type="button"
              className="shrink-0 rounded-[3px] px-2 py-1 font-semibold underline"
              onClick={() => {
                reopenKept(notice.kept!);
                notify(null);
              }}
            >
              {t("share.backToMine")}
            </button>
          )}
          <button type="button" className="rounded-[3px] px-2 py-1 font-semibold underline" onClick={() => notify(null)}>
            {t("menu.close")}
          </button>
        </p>
      )}
    </div>
  );
}
