"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useTranslations } from "use-intl";

/** Native modal dialog: focus trap, Escape and backdrop come from the browser. */
export function Modal({ title, onClose, wide = false, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const t = useTranslations("menu");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      className={`max-h-[88dvh] w-[calc(100%-2rem)] overflow-hidden rounded-[5px] border border-ink-3 bg-paper p-0 ${wide ? "max-w-5xl" : "max-w-xl"}`}
    >
      <div className="flex max-h-[88dvh] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
          <h2 className="text-xl">{title}</h2>
          <button type="button" className="btn btn-quiet" onClick={() => ref.current?.close()}>
            {t("close")}
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 py-4 text-sm">{children}</div>
      </div>
    </dialog>
  );
}
