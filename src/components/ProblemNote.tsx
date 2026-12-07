"use client";

import { useTranslations } from "use-intl";
import { findProblem } from "@/lib/network-edit";
import { useApp } from "@/store/app";

/** Says why the network cannot be attacked yet. */
export function ProblemNote({ inline = false }: { inline?: boolean }) {
  const t = useTranslations("problem");
  const problem = useApp((s) => findProblem(s.scenario));
  const view = useApp((s) => s.view);
  const setView = useApp((s) => s.setView);
  if (!problem) return null;
  return (
    <div
      role="note"
      className={`flex flex-wrap items-center gap-3 rounded-[3px] border border-suspect bg-suspect-fill px-3 py-2 ${
        inline ? "" : "absolute top-3 left-3 max-w-[min(26rem,calc(100%-5rem))]"
      }`}
    >
      <p>{t(problem)}</p>
      {view !== "build" && (
        <button type="button" className="btn btn-small" onClick={() => setView("build")}>
          {t("goBuild")}
        </button>
      )}
    </div>
  );
}
