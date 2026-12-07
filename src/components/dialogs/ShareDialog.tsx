"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "use-intl";
import { encodeDocument } from "@/engine/codec";
import { isCurrent } from "@/lib/exercise";
import { documentOf, useApp } from "@/store/app";
import { LINK_PREFIX } from "../useDocumentSync";
import { Modal } from "./Modal";

export function ShareButton() {
  const t = useTranslations("menu");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        {t("share")}
      </button>
      {open && <ShareDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("share");
  const hasExercise = useApp((s) => s.recording !== null && isCurrent(s.recording, s.scenario));
  const [withExercise, setWithExercise] = useState(hasExercise);
  const [link, setLink] = useState("");
  const [result, setResult] = useState<"copied" | "copyFailed" | null>(null);

  useEffect(() => {
    let active = true;
    void encodeDocument(documentOf(useApp.getState(), withExercise)).then((text) => {
      if (active) setLink(`${window.location.origin}${window.location.pathname}${LINK_PREFIX}${text}`);
    });
    return () => {
      active = false;
    };
  }, [withExercise]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setResult("copied");
    } catch {
      setResult("copyFailed");
    }
  };

  return (
    <Modal title={t("title")} onClose={onClose}>
      <p>{t("intro")}</p>
      {hasExercise && (
        <label className="mt-3 flex items-center gap-2">
          <input
            type="checkbox"
            className="size-4 accent-ink"
            checked={withExercise}
            onChange={(e) => {
              setWithExercise(e.target.checked);
              setResult(null);
            }}
          />
          {t("includeExercise")}
        </label>
      )}
      <label className="mt-4 block font-semibold" htmlFor="share-link">
        {t("link")}
      </label>
      <div className="mt-1 flex gap-2">
        <input id="share-link" className="field" readOnly value={link} onFocus={(e) => e.target.select()} />
        <button type="button" className="btn btn-main shrink-0" disabled={!link} onClick={copy}>
          {t("copy")}
        </button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-ink-2">
        {result && t(result)}
      </p>
    </Modal>
  );
}
