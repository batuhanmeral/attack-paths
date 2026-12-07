"use client";

import { useTranslations } from "use-intl";
import type { Plan } from "@/engine/advisor";
import { TECHNIQUES } from "@/engine/catalog";
import { attackPath, breachRateOf, placementKey, type BatchResult } from "@/engine/montecarlo";
import { placementCost } from "@/engine/network";
import type { AttemptEvent, LoadoutId, SimEvent, SimState, TechniqueId } from "@/engine/types";
import { currentFrame, type Recording } from "@/lib/exercise";
import { useLabels, type Labels } from "@/lib/labels";
import { findProblem } from "@/lib/network-edit";
import { simulationKey } from "@/lib/simulation-key";
import { useAnalysis, type Findings } from "@/store/analysis";
import { useApp } from "@/store/app";
import { LoadoutSwitch } from "../build/DefensePanel";
import { whySentences } from "../exercise/AttackerPanel";
import { responseText } from "../exercise/SocPanel";
import { UnitSymbol } from "../map/symbols";
import { PathChain } from "../PathChain";
import { ProblemNote } from "../ProblemNote";

export function ReportView() {
  const t = useTranslations();
  const scenario = useApp((s) => s.scenario);
  const loadout = useApp((s) => s.loadout);
  const recording = useApp((s) => s.recording);
  const { setLoadout } = useApp.getState();
  const labels = useLabels(scenario);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-10 px-6 py-8 max-sm:px-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-2xl">{t("report.title")}</h2>
          <p className="mt-1 text-base">{labels.scenarioName}</p>
          <p className="text-ink-2">
            {t("report.subtitle", {
              profile: t(`profile.${scenario.profile}.name`),
              loadout,
              seed: String(recording?.seed ?? scenario.seed),
            })}
          </p>
          <p className="hidden text-xs print:block">{t("app.disclaimer")}</p>
        </div>
        <div className="no-print flex items-center gap-2">
          <LoadoutSwitch value={loadout} onChange={setLoadout} />
          <button type="button" className="btn" onClick={() => window.print()}>
            {t("report.print")}
          </button>
        </div>
      </div>
      <ProblemNote inline />
      {recording && <ExerciseReport recording={recording} labels={labels} />}
      {!findProblem(scenario) && <FindingsReport />}
    </div>
  );
}

function outcomeText(state: SimState, labels: Labels, t: ReturnType<typeof useTranslations<never>>): string {
  const time = labels.duration(state.clock);
  const target = state.target ? labels.node(state.target) : "";
  switch (state.outcome) {
    case "breach":
      return t("report.outcomeBreach", { time, target });
    case "mitigated":
      return t("report.outcomeMitigated", { time, target });
    case "contained":
      return t("report.outcomeContained", { time });
    case "repelled":
      return t("report.outcomeRepelled", { time });
    case null:
      return t("report.outcomeRunning", { time });
  }
}

type TimelineEvent = Extract<SimEvent, { kind: "attempt" | "aborted" | "response" | "verdict" | "evicted" }>;
const onTimeline = (e: SimEvent): e is TimelineEvent => ["attempt", "aborted", "response", "verdict", "evicted"].includes(e.kind);

function ExerciseReport({ recording, labels }: { recording: Recording; labels: Labels }) {
  const t = useTranslations();
  const setView = useApp((s) => s.setView);
  const state = currentFrame(recording);
  const events = state.events.filter(onTimeline);
  const own = state.events.filter((e) => e.kind === "response" && e.by === "user" && ["isolate", "disableAccount", "blockEdge"].includes(e.action.type));
  const hits = own.filter((e) => e.kind === "response" && e.justified).length;

  if (recording.cursor === 0) {
    return (
      <section className="flex flex-wrap items-center gap-4">
        <p className="text-base">{t("report.timelineEmpty")}</p>
        <button type="button" className="btn no-print" onClick={() => setView("exercise")}>
          {t("report.goExercise")}
        </button>
      </section>
    );
  }
  return (
    <>
      <section>
        <p className={`border-l-6 pl-4 font-map text-xl leading-snug font-bold ${state.outcome === "breach" ? "border-hostile" : "border-friend"}`}>
          {outcomeText(state, labels, t)}{" "}
          {state.detectedAt === null ? t("report.neverDetected") : t("report.detectedAt", { time: labels.duration(state.detectedAt) })}
        </p>
        {state.target && (
          <div className="mt-5">
            <h3 className="heading mb-2">{t("report.path")}</h3>
            <PathChain nodes={attackPath(state, state.target)} scenario={recording.scenario} labels={labels} />
          </div>
        )}
      </section>
      <section aria-labelledby="responses-title">
        <h3 id="responses-title" className="heading">
          {t("report.responses")}
        </h3>
        <p className="mt-1">
          {own.length === 0 ? t("report.responsesNone") : t("report.responsesSummary", { total: own.length, hits, misses: own.length - hits })}{" "}
          {t("soc.outage", { n: labels.number(state.disruption) })}.
        </p>
      </section>
      <section aria-labelledby="timeline-title" className="break-inside-auto!">
        <h3 id="timeline-title" className="heading">
          {t("report.timeline")}
        </h3>
        <ol className="mt-2">
          {events.map((event) => (
            <li key={event.seq} className="grid grid-cols-[7rem_1fr] gap-x-4 border-t border-line py-2 max-sm:grid-cols-1">
              <span className="text-ink-3 tabular-nums">{labels.stamp(event.time)}</span>
              <TimelineEntry event={event} state={state} labels={labels} />
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

function TimelineEntry({ event, state, labels }: { event: TimelineEvent; state: SimState; labels: Labels }) {
  const t = useTranslations();
  if (event.kind === "evicted") return <p className="font-semibold text-friend">{t("exercise.evicted")}</p>;
  if (event.kind === "response" || event.kind === "verdict") {
    return <p className="font-semibold text-friend">{responseText(event, state.alerts, labels, t)}</p>;
  }
  const { action } = event;
  const place = action.from === action.to ? labels.node(action.to) : `${labels.node(action.from)} / ${labels.node(action.to)}`;
  const result = event.kind === "aborted" ? "aborted" : event.success ? "succeeded" : "failed";
  return (
    <div>
      <p>
        <span className="font-semibold">{labels.technique(action.technique, "did")}</span> <span className="text-ink-2">({place})</span>{" "}
        <span className={`font-semibold ${result === "succeeded" ? "text-hostile" : "text-friend"}`}>{t(`exercise.${result}`)}</span>
      </p>
      <p className="text-ink-2">
        {event.kind === "aborted"
          ? t(`why.aborted.${event.reason}`)
          : action.technique !== "T1078" && keySentence(event, labels, t)}
      </p>
    </div>
  );
}

/** The timeline stays short: detection is only mentioned when it happened. */
const keySentence = (event: AttemptEvent, labels: Labels, t: ReturnType<typeof useTranslations<never>>) =>
  whySentences(event, labels, t).slice(0, event.detected ? 2 : 1).join(" ");

function FindingsReport() {
  const t = useTranslations("report");
  const scenario = useApp((s) => s.scenario);
  const loadout = useApp((s) => s.loadout);
  const { findings, job, failed } = useAnalysis();
  const { investigate, cancel } = useAnalysis.getState();
  const cancelLabel = useTranslations("analysis")("cancel");
  const labels = useLabels(scenario);
  const running = job?.kind === "findings";
  const current = findings && findings.loadout === loadout && findings.budget === scenario.budget && findings.key === simulationKey(scenario, loadout);

  if (current && !running) return <FindingsDetails findings={findings} labels={labels} />;
  return (
    <section>
      <h3 className="heading">{t("weak")}</h3>
      <p className="mt-1 max-w-prose text-ink-2">{t("adviceMethod")}</p>
      {failed && <p className="mt-2 text-hostile">{failed}</p>}
      {running ? (
        <div className="mt-3 flex items-center gap-3" role="status">
          <progress className="h-2 w-56 accent-ink" value={job.share} aria-label={t("compute")} />
          <span className="text-ink-2 tabular-nums">{t("computing", { percent: labels.whole(job.share) })}</span>
          <button type="button" className="btn btn-small" onClick={cancel}>
            {cancelLabel}
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-main mt-3" onClick={() => void investigate(scenario, loadout)}>
          {t("compute")}
        </button>
      )}
    </section>
  );
}

/** Steps that work for the attacker and that nobody sees, weighted by how often they happen. */
function blindSpots(batch: BatchResult): { id: TechniqueId; success: number; detected: number }[] {
  return (Object.entries(batch.techniques) as [TechniqueId, { attempts: number; successes: number; detected: number }][])
    .filter(([id, s]) => s.attempts >= batch.runs * 0.1 && id !== "T1078" && TECHNIQUES[id].tactic !== "reconnaissance")
    .map(([id, s]) => ({ id, success: s.successes / s.attempts, detected: s.detected / s.attempts, weight: s.attempts }))
    .filter((s) => s.success >= 0.4 && s.detected <= 0.4)
    .sort((a, b) => b.success * (1 - b.detected) * b.weight - a.success * (1 - a.detected) * a.weight)
    .slice(0, 5);
}

function FindingsDetails({ findings, labels }: { findings: Findings; labels: Labels }) {
  const t = useTranslations();
  const { baseline, scenario, loadout, contributions, add, fresh, budget } = findings;
  const breaches = baseline.outcomes.breach;
  const nodes = Object.entries(baseline.nodeHits)
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
    .slice(0, 5);
  const widest = Math.max(0.05, ...contributions.map((c) => Math.abs(c.breachDelta)));

  return (
    <>
      <section aria-labelledby="weak-title">
        <h3 id="weak-title" className="heading">
          {t("report.weak")}
        </h3>
        <p className="mt-1">
          {t("report.weakIntro", { runs: labels.number(baseline.runs), loadout, rate: labels.whole(breachRateOf(baseline)) })}{" "}
          {breaches > 0 && t("report.weakUndetected", { share: labels.whole(baseline.breachedUndetected / breaches) })}
        </p>
        <div className="mt-4 grid grid-cols-2 gap-x-10 gap-y-6 max-md:grid-cols-1">
          {breaches > 0 && (
            <div>
              <h4 className="font-semibold">{t("report.weakNodes")}</h4>
              <ul className="mt-2 flex flex-col gap-2.5">
                {nodes.map(([id, hits]) => {
                  const node = scenario.nodes.find((n) => n.id === id);
                  return (
                    <li key={id} className="grid grid-cols-[2.6rem_1fr_3rem] items-center gap-2">
                      {node && <UnitSymbol type={node.type} size={30} />}
                      <span>
                        {labels.node(id)}
                        <span className="mt-1 block h-2 rounded-r-[4px] bg-hostile" style={{ width: `${(hits / breaches) * 100}%` }} />
                      </span>
                      <span className="text-right tabular-nums">{labels.percent(hits / breaches)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          <div>
            <h4 className="font-semibold">{t("report.weakSteps")}</h4>
            <ul className="mt-2 flex flex-col gap-2">
              {blindSpots(baseline).map((s) => (
                <li key={s.id}>
                  {labels.technique(s.id, "name")}
                  <span className="block text-ink-2">
                    {t("report.weakStep", { success: labels.whole(s.success), detected: labels.whole(s.detected) })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="contribution-title">
        <h3 id="contribution-title" className="heading">
          {t("report.contribution")}
        </h3>
        {contributions.length === 0 ? (
          <p className="mt-1">{t("report.contributionNone")}</p>
        ) : (
          <>
            <p className="mt-1 max-w-prose text-ink-2">
              {t("report.contributionIntro")} {t("report.contributionNoise")}
            </p>
            <ul className="mt-3">
              {contributions.map(({ placement, breachDelta }) => {
                const tally = baseline.defenses[placementKey(placement)];
                return (
                  <li key={placementKey(placement)} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_4rem] items-center gap-3 border-t border-line py-2">
                    <span>
                      {labels.placement(placement.defense, placement.at)}
                      <span className="flex flex-wrap gap-x-3 text-xs text-ink-3">
                        {tally && tally.blocked > 0 && <span>{t("report.blocked", { n: tally.blocked })}</span>}
                        {tally && tally.spotted > 0 && <span>{t("report.spotted", { n: tally.spotted })}</span>}
                      </span>
                    </span>
                    <span className="h-3">
                      <span
                        className={`block h-full rounded-r-[4px] ${breachDelta >= 0 ? "bg-friend" : "bg-gaveup"}`}
                        style={{ width: `${(Math.abs(breachDelta) / widest) * 100}%` }}
                      />
                    </span>
                    <span className="text-right tabular-nums">
                      {breachDelta > 0 ? "+" : breachDelta < 0 ? "−" : ""}
                      {labels.number(Math.abs(breachDelta) * 100, 1)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      <section aria-labelledby="advice-title">
        <h3 id="advice-title" className="heading">
          {t("report.advice")}
        </h3>
        <p className="mt-1 max-w-prose text-ink-2">{t("report.adviceMethod")}</p>
        <div className="mt-4 grid grid-cols-2 gap-x-10 gap-y-8 max-md:grid-cols-1">
          <Advice
            title={t("report.adviceAdd", { left: Math.max(0, budget - placementCost(scenario.loadouts[loadout])) })}
            none={t("report.adviceAddNone")}
            plan={add}
            labels={labels}
          />
          <Advice title={t("report.adviceFresh", { budget })} none={t("report.adviceFreshNone")} plan={fresh} labels={labels} />
        </div>
      </section>
    </>
  );
}

function Advice({ title, none, plan, labels }: { title: string; none: string; plan: Plan; labels: Labels }) {
  const t = useTranslations();
  const { setPlacements, notify } = useApp.getState();
  const apply = (id: LoadoutId) => {
    setPlacements(id, plan.placements);
    useApp.getState().ensureRecording();
    notify({ key: "applied", detail: id });
  };
  return (
    <div>
      <h4 className="font-semibold">{title}</h4>
      {plan.suggestions.length === 0 ? (
        <p className="mt-1 text-ink-2">{none}</p>
      ) : (
        <>
          <p className="mt-1">{t("report.adviceEffect", { before: labels.whole(plan.startRate), after: labels.whole(plan.breachRate) })}</p>
          <ol className="mt-2">
            {plan.suggestions.map((s) => (
              <li key={placementKey(s.placement)} className="flex items-baseline justify-between gap-3 border-t border-line py-1.5">
                <span>
                  {labels.placement(s.placement.defense, s.placement.at)}
                  <span className="block text-xs text-ink-3">{t("build.cost", { cost: s.cost })}</span>
                </span>
                <span className="shrink-0 tabular-nums">{labels.percent(s.after)}</span>
              </li>
            ))}
          </ol>
          <button type="button" className="btn no-print mt-3" onClick={() => apply("B")}>
            {t("report.apply", { id: "B" })}
          </button>
        </>
      )}
    </div>
  );
}
