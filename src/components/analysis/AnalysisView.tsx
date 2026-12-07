"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "use-intl";
import { summarize, type Summary } from "@/engine/montecarlo";
import { placementCost } from "@/engine/network";
import { deriveSeed } from "@/engine/rng";
import { OUTCOMES, type LoadoutId } from "@/engine/types";
import { useLabels } from "@/lib/labels";
import { findProblem } from "@/lib/network-edit";
import { simulationKey } from "@/lib/simulation-key";
import { useAnalysis, type Comparison } from "@/store/analysis";
import { useApp } from "@/store/app";
import { OutcomeBar, OutcomeLegend } from "../OutcomeBar";
import { PathChain } from "../PathChain";
import { ProblemNote } from "../ProblemNote";

const RUN_CHOICES = [1000, 2000, 5000, 10000];

export function AnalysisView() {
  const t = useTranslations("analysis");
  const scenario = useApp((s) => s.scenario);
  const labels = useLabels(scenario);
  const { comparison, job, failed } = useAnalysis();
  const { compare, cancel } = useAnalysis.getState();
  const [runs, setRuns] = useState(2000);
  const running = job?.kind === "comparison";
  const stale = comparison !== null && comparison.key !== simulationKey(scenario);

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 max-sm:px-4">
      <h2 className="text-2xl">{t("title")}</h2>
      <p className="mt-2 max-w-[68ch] text-base text-ink-2">{t("intro")}</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 font-semibold">
          {t("runs")}
          <select className="field w-auto" value={runs} onChange={(e) => setRuns(Number(e.target.value))}>
            {RUN_CHOICES.map((n) => (
              <option key={n} value={n}>
                {labels.number(n)}
              </option>
            ))}
          </select>
        </label>
        {running ? (
          <button type="button" className="btn" onClick={cancel}>
            {t("cancel")}
          </button>
        ) : (
          <button type="button" className="btn btn-main px-5" disabled={findProblem(scenario) !== null} onClick={() => void compare(scenario, runs)}>
            {t("run")}
          </button>
        )}
        {running && (
          <div className="flex items-center gap-3" role="status">
            <progress className="h-2 w-48 accent-ink" value={job.share} aria-label={t("runs")} />
            <span className="text-ink-2 tabular-nums">{t("running", { done: labels.number(job.done), total: labels.number(job.total) })}</span>
          </div>
        )}
      </div>
      <div className="mt-3 empty:hidden">
        <ProblemNote inline />
      </div>
      {failed && <p className="mt-3 text-hostile">{failed}</p>}
      {stale && <p className="mt-4 border-l-4 border-suspect bg-suspect-fill/40 px-3 py-2">{t("stale")}</p>}
      {comparison ? <Results comparison={comparison} /> : !running && <p className="mt-10 text-base text-ink-2">{t("empty")}</p>}
    </div>
  );
}

const IDS: LoadoutId[] = ["A", "B"];

function Results({ comparison }: { comparison: Comparison }) {
  const t = useTranslations();
  const { scenario } = comparison;
  const labels = useLabels(scenario);
  const summary: Record<LoadoutId, Summary> = { A: summarize(comparison.A), B: summarize(comparison.B) };
  const gap = summary.A.breachRate - summary.B.breachRate;
  const clear = summary.A.breachInterval[0] > summary.B.breachInterval[1] || summary.B.breachInterval[0] > summary.A.breachInterval[1];
  const name = (id: LoadoutId) => t("build.loadoutName", { id });

  return (
    <div className="mt-8 flex flex-col gap-10">
      <section aria-labelledby="outcomes-title">
        <p className="max-w-[34ch] font-map text-xl leading-tight font-bold">
          {clear
            ? t("analysis.better", { winner: gap > 0 ? "B" : "A", points: labels.number(Math.abs(gap) * 100) })
            : t("analysis.same")}
        </p>
        <h3 id="outcomes-title" className="heading mt-6">
          {t("analysis.outcomes")}
        </h3>
        <div className="mt-2">
          <OutcomeLegend />
        </div>
        <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5">
          {IDS.map((id) => (
            <div key={id} className="contents">
              <span className="font-semibold">{name(id)}</span>
              <OutcomeBar batch={comparison[id]} labels={labels} name={name(id)} />
            </div>
          ))}
        </div>
      </section>

      <MetricTable comparison={comparison} summary={summary} />

      <section aria-labelledby="paths-title">
        <h3 id="paths-title" className="heading">
          {t("analysis.paths")}
        </h3>
        <p className="hint mt-0.5">{t("analysis.pathsHint")}</p>
        <div className="mt-3 grid grid-cols-2 gap-x-10 gap-y-6 max-lg:grid-cols-1">
          {IDS.map((id) => (
            <div key={id}>
              <h4 className="font-semibold">{name(id)}</h4>
              {summary[id].topPaths.length === 0 && <p className="mt-2 text-ink-2">{t("analysis.noPaths")}</p>}
              <ol className="mt-1 divide-y divide-line">
                {summary[id].topPaths.slice(0, 4).map((path) => (
                  <li key={path.nodes.join()} className="flex items-start gap-3 py-3">
                    <span className="w-12 shrink-0 pt-1.5 font-map text-lg font-bold">{labels.percent(path.share)}</span>
                    <PathChain nodes={path.nodes} scenario={scenario} labels={labels} />
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>

      <Examples comparison={comparison} />
    </div>
  );
}

function MetricTable({ comparison, summary }: { comparison: Comparison; summary: Record<LoadoutId, Summary> }) {
  const t = useTranslations("analysis");
  const tb = useTranslations("build");
  const { scenario } = comparison;
  const labels = useLabels(scenario);
  const percent = (n: number) => labels.percent(n, 1);
  /** The gap between two percentages is in points, not in percent. */
  const points = (share: number) => t("points", { n: labels.number(share * 100, 1) });
  const signed = (n: number, show: (n: number) => string) => (show(Math.abs(n)) === show(0) ? "0" : `${n > 0 ? "+" : "−"}${show(Math.abs(n))}`);
  const row = (label: string, value: (s: Summary) => number | null, show: (n: number) => string, note?: (s: Summary) => ReactNode) => {
    const [a, b] = [value(summary.A), value(summary.B)];
    return (
      <tr key={label}>
        <th scope="row">{label}</th>
        {IDS.map((id) => {
          const v = value(summary[id]);
          return (
            <td key={id} className="num">
              {v === null ? labels.duration(null) : show(v)}
              {note && <span className="block text-xs text-ink-3">{note(summary[id])}</span>}
            </td>
          );
        })}
        <td className="num text-ink-2">{a === null || b === null ? "" : signed(b - a, show === percent ? points : show)}</td>
      </tr>
    );
  };
  const cost = (id: LoadoutId) => placementCost(scenario.loadouts[id]);

  return (
    <section>
      <div className="overflow-x-auto">
        <table className="data-table min-w-[34rem]">
          <thead>
            <tr>
              <th scope="col">{t("metric")}</th>
              {IDS.map((id) => (
                <th key={id} scope="col" className="num">
                  {tb("loadoutName", { id })}
                </th>
              ))}
              <th scope="col" className="num">
                {t("difference")}
              </th>
            </tr>
          </thead>
          <tbody>
            {row(t("breachRate"), (s) => s.breachRate, percent, (s) => `${t("interval")}: ${percent(s.breachInterval[0])} / ${percent(s.breachInterval[1])}`)}
            {row(t("detectRate"), (s) => s.detectionRate, percent)}
            {row(t("meanDetect"), (s) => s.meanDetect, labels.duration)}
            {row(t("medianDetect"), (s) => s.medianDetect, labels.duration)}
            {row(t("meanBreach"), (s) => s.meanBreach, labels.duration)}
            {row(t("falseAlerts"), (s) => s.falseAlertsPerRun, (n) => labels.number(n, 1))}
            {row(t("outage"), (s) => s.disruptionPerRun, (n) => labels.number(n, 1))}
            <tr>
              <th scope="row">{t("cost")}</th>
              {IDS.map((id) => (
                <td key={id} className="num">
                  {t("points", { n: cost(id) })}
                </td>
              ))}
              <td className="num text-ink-2">{signed(cost("B") - cost("A"), String)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="hint mt-2">{t("detectNote")}</p>
    </section>
  );
}

function Examples({ comparison }: { comparison: Comparison }) {
  const t = useTranslations();
  const { openDocument, setPlaying } = useApp.getState();
  const current = useApp((s) => s.scenario);
  const { scenario } = comparison;
  // An example only reproduces on the network it was computed for.
  const playable = simulationKey(current) === comparison.key;
  const watch = (loadout: LoadoutId, index: number) => {
    openDocument({ scenario: current, exercise: { loadout, seed: deriveSeed(scenario.seed, index), autopilot: true, interventions: [] } });
    setPlaying(true);
  };
  return (
    <section aria-labelledby="examples-title">
      <h3 id="examples-title" className="heading">
        {t("analysis.watch")}
      </h3>
      <div className="mt-2 flex flex-col gap-2">
        {IDS.map((id) => (
          <div key={id} className="flex flex-wrap items-center gap-2">
            <span className="w-24 font-semibold">{t("build.loadoutName", { id })}</span>
            {OUTCOMES.map((outcome) => {
              const index = comparison[id].examples[outcome];
              if (index === undefined) return null;
              const name = t(`outcome.${outcome}.name`);
              return (
                <button key={outcome} type="button" className="btn" disabled={!playable} aria-label={t("analysis.watchOutcome", { outcome: name })} onClick={() => watch(id, index)}>
                  {name}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
