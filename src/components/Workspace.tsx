"use client";

import { ReactFlowProvider } from "@xyflow/react";
import { useTranslations } from "use-intl";
import { useApp } from "@/store/app";
import { AnalysisView } from "./analysis/AnalysisView";
import { BuildPanel } from "./build/BuildPanel";
import { DefensePanel } from "./build/DefensePanel";
import { AssumptionsButton } from "./dialogs/AssumptionsDialog";
import { AttackerPanel } from "./exercise/AttackerPanel";
import { SocPanel } from "./exercise/SocPanel";
import { Transport } from "./exercise/Transport";
import { Header } from "./Header";
import { NetworkMap } from "./map/NetworkMap";
import { NoticeBar } from "./NoticeBar";
import { ProblemNote } from "./ProblemNote";
import { ReportView } from "./report/ReportView";
import { useDocumentSync } from "./useDocumentSync";
import { useShortcuts } from "./useShortcuts";

export function Workspace() {
  const t = useTranslations("app");
  const ready = useApp((s) => s.ready);
  const view = useApp((s) => s.view);
  useDocumentSync();
  useShortcuts();

  if (!ready) {
    return (
      <main className="grid min-h-dvh place-content-center gap-1 bg-map p-6 text-center">
        <h1 className="text-2xl">{t("name")}</h1>
        <p className="max-w-md text-base text-ink-2">{t("description")}</p>
        <p className="mt-4 text-ink-3">{t("loading")}</p>
      </main>
    );
  }

  const onMap = view === "build" || view === "exercise";
  return (
    <ReactFlowProvider>
      <a href="#workspace" className="btn btn-main absolute top-2 left-2 z-50 -translate-y-20 focus:translate-y-0">
        {t("skip")}
      </a>
      <div className="print-flow flex h-dvh flex-col max-lg:h-auto max-lg:min-h-dvh">
        <Header />
        <main id="workspace" tabIndex={-1} className="print-flow min-h-0 flex-1 bg-map outline-none">
          {onMap ? (
            <div className="grid h-full grid-cols-[19rem_minmax(0,1fr)_22rem] max-xl:grid-cols-[17rem_minmax(0,1fr)_20rem] max-lg:flex max-lg:flex-col">
              <aside className="min-h-0 overflow-y-auto border-r border-line bg-paper max-lg:order-2 max-lg:border-r-0 max-lg:border-t">
                {view === "build" ? <BuildPanel /> : <AttackerPanel />}
              </aside>
              <div className="flex min-h-0 min-w-0 flex-col max-lg:order-1 max-lg:h-[68dvh]">
                <div className="relative min-h-0 flex-1">
                  <NetworkMap />
                  <ProblemNote />
                </div>
                {view === "exercise" && <Transport />}
              </div>
              <aside className="min-h-0 overflow-y-auto border-l border-line bg-paper max-lg:order-3 max-lg:border-l-0 max-lg:border-t">
                {view === "build" ? <DefensePanel /> : <SocPanel />}
              </aside>
            </div>
          ) : (
            <div className="print-flow h-full overflow-y-auto bg-paper">{view === "analysis" ? <AnalysisView /> : <ReportView />}</div>
          )}
        </main>
        <footer className="no-print flex flex-wrap items-center gap-x-3 border-t border-line bg-paper px-4 py-1.5 text-xs text-ink-2">
          <span>{t("disclaimer")}</span>
          <AssumptionsButton />
        </footer>
      </div>
      <NoticeBar />
    </ReactFlowProvider>
  );
}
