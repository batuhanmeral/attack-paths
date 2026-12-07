"use client";

import { useLocale, useTranslations } from "use-intl";
import { LOCALE_PATH } from "@/i18n/messages";
import { useLabels } from "@/lib/labels";
import { useApp, type View } from "@/store/app";
import { FileButtons } from "./dialogs/FileButtons";
import { ScenarioButton } from "./dialogs/ScenarioDialog";
import { ShareButton } from "./dialogs/ShareDialog";
import { ThemeButton } from "./ThemeButton";

const VIEWS: View[] = ["build", "exercise", "analysis", "report"];

export function Header() {
  const t = useTranslations();
  const other = useLocale() === "tr" ? "en" : "tr";
  const view = useApp((s) => s.view);
  const scenario = useApp((s) => s.scenario);
  const setView = useApp((s) => s.setView);
  const { scenarioName } = useLabels(scenario);

  return (
    <header className="no-print flex flex-wrap items-end gap-x-6 gap-y-1 border-b border-ink-3 bg-paper px-4 pt-2 xl:flex-nowrap">
      <div className="flex min-w-0 items-center gap-3 self-center pb-2">
        <div className="flex shrink-0 items-center gap-2">
          <svg viewBox="0 0 32 32" width={26} height={26} aria-hidden>
            <rect x={2} y={8} width={19} height={16} fill="var(--color-friend-fill)" stroke="var(--color-friend)" strokeWidth={2.5} />
            <path d="M20 5l10 11-10 11-10-11z" fill="var(--color-hostile-fill)" stroke="var(--color-hostile)" strokeWidth={2.5} strokeLinejoin="round" />
          </svg>
          <div>
            <h1 className="text-xl leading-none font-extrabold">{t("app.name")}</h1>
            <p className="mt-0.5 text-xs leading-none text-ink-3">{t("app.tagline")}</p>
          </div>
        </div>
        <ScenarioButton name={scenarioName} />
      </div>
      {/* On their own row when space is short, so the open tab always touches the page below. */}
      <nav aria-label={t("tabs.label")} className="max-xl:order-3 max-xl:w-full xl:shrink-0">
        <ul className="flex gap-1">
          {VIEWS.map((id) => (
            <li key={id} className="max-sm:flex-1">
              <button
                type="button"
                aria-current={view === id ? "page" : undefined}
                onClick={() => setView(id)}
                className={`-mb-px w-full rounded-t-[5px] border px-4 pt-2 pb-2.5 font-map text-lg leading-none font-bold max-sm:px-1 ${
                  view === id
                    ? `border-ink-3 ${id === "build" || id === "exercise" ? "border-b-map bg-map" : "border-b-paper bg-paper"}`
                    : "border-transparent text-ink-2 hover:bg-ink/5"
                }`}
              >
                {t(`tabs.${id}`)}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="ml-auto flex flex-wrap items-center gap-1 self-center pb-2 xl:shrink-0">
        <FileButtons />
        <ShareButton />
        <a className="btn btn-quiet" href={LOCALE_PATH[other]} lang={other} title={t("app.switchLanguage")}>
          {t("app.otherLanguage")}
        </a>
        <ThemeButton />
      </div>
    </header>
  );
}
