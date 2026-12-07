"use client";

import { useRef } from "react";
import { useTranslations } from "use-intl";
import { MAX_JSON_BYTES } from "@/engine/codec";
import { DocumentError, parseDocument, serializeDocument } from "@/engine/scenario";
import { useApp } from "@/store/app";
import { currentDocument } from "../useDocumentSync";

export function FileButtons() {
  const t = useTranslations("menu");
  const input = useRef<HTMLInputElement>(null);
  const canUndo = useApp((s) => s.view === "build" && s.past.length > 0);
  const canRedo = useApp((s) => s.view === "build" && s.future.length > 0);
  const building = useApp((s) => s.view === "build");
  const { undo, redo, openDocument, notify } = useApp.getState();

  const save = () => {
    const url = URL.createObjectURL(new Blob([serializeDocument(currentDocument(true), true)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "attack-paths.json";
    link.click();
    URL.revokeObjectURL(url);
  };

  const open = async (file: File) => {
    try {
      if (file.size > MAX_JSON_BYTES) throw new DocumentError("size");
      openDocument(parseDocument(await file.text()));
      notify({ key: "imported" });
    } catch (error) {
      notify(error instanceof DocumentError ? { key: error.reason, detail: error.detail } : { key: "syntax" });
    }
  };

  return (
    <>
      {building && (
        <>
          <button type="button" className="btn btn-quiet" disabled={!canUndo} onClick={undo} title="Ctrl+Z">
            {t("undo")}
          </button>
          <button type="button" className="btn btn-quiet" disabled={!canRedo} onClick={redo} title="Ctrl+Shift+Z">
            {t("redo")}
          </button>
        </>
      )}
      <button type="button" className="btn btn-quiet" onClick={() => input.current?.click()}>
        {t("import")}
      </button>
      <button type="button" className="btn btn-quiet" onClick={save}>
        {t("export")}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-label={t("import")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void open(file);
        }}
      />
    </>
  );
}
