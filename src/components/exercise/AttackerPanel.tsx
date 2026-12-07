"use client";

import { useTranslations } from "use-intl";
import { TECHNIQUES } from "@/engine/catalog";
import { explainAttempt } from "@/engine/probability";
import type { Action, AttemptEvent, Factor, SimEvent } from "@/engine/types";
import { currentFrame } from "@/lib/exercise";
import { attackUrl, useLabels, type Labels } from "@/lib/labels";
import { useApp } from "@/store/app";
import { ProblemNote } from "../ProblemNote";

type StoryEvent = Extract<SimEvent, { kind: "attempt" | "aborted" | "evicted" | "waiting" }>;

const isStory = (e: SimEvent): e is StoryEvent => ["attempt", "aborted", "evicted", "waiting"].includes(e.kind);

export function AttackerPanel() {
  const t = useTranslations();
  const recording = useApp((s) => s.recording);
  const scenario = useApp((s) => s.scenario);
  const fog = useApp((s) => s.fog);
  const labels = useLabels(scenario);
  if (!recording) {
    return (
      <div className="p-4">
        <ProblemNote inline />
      </div>
    );
  }
  const state = currentFrame(recording);
  const story = state.events.filter(isStory).toReversed();

  return (
    <div className="flex flex-col gap-3 p-4">
      <div>
        <h2 className="heading">{t("exercise.attacker")}</h2>
        <p className="text-ink-2">{t(`profile.${scenario.profile}.name`)}</p>
      </div>
      {state.outcome && <OutcomeNote outcome={state.outcome} target={state.target ? labels.node(state.target) : null} />}
      {fog && !state.outcome ? (
        <p className="text-ink-2">{t("exercise.attackerHidden")}</p>
      ) : (
        <>
          {state.current && (
            <div className="border-l-4 border-hostile/50 pl-3">
              <p className="text-xs text-ink-3">{t("exercise.now")}</p>
              <p className="font-semibold">{labels.technique(state.current.technique, "name")}</p>
              <p className="text-ink-2">{whereText(state.current, labels, t)}</p>
            </div>
          )}
          {story.length === 0 && <p className="text-ink-2">{t("exercise.notStarted")}</p>}
          <ol className="flex flex-col">
            {story.map((event, i) => (
              <li key={event.seq} className="border-t border-line py-3 first:border-t-0">
                <StoryItem event={event} labels={labels} latest={i === 0} />
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

type T = ReturnType<typeof useTranslations<never>>;

const whereText = (action: Action, labels: Labels, t: T) =>
  action.from === action.to
    ? t("exercise.at", { node: labels.node(action.to) })
    : t("exercise.route", { from: labels.node(action.from), to: labels.node(action.to) });

export function OutcomeNote({ outcome, target }: { outcome: "breach" | "mitigated" | "contained" | "repelled"; target: string | null }) {
  const t = useTranslations();
  const lost = outcome === "breach";
  return (
    <div className={`border-2 px-3 py-2 ${lost ? "border-hostile bg-hostile-fill/40" : "border-friend bg-friend-fill/50"}`}>
      <p className="font-map text-xl font-extrabold">{t(`outcome.${outcome}.name`)}</p>
      <p>
        {t(`outcome.${outcome}.about`)}
        {target && <span className="block font-semibold">{t("exercise.target", { name: target })}</span>}
      </p>
    </div>
  );
}

function StoryItem({ event, labels, latest }: { event: StoryEvent; labels: Labels; latest: boolean }) {
  const t = useTranslations();
  const time = <span className="shrink-0 text-xs text-ink-3 tabular-nums">{labels.stamp(event.time)}</span>;
  if (event.kind === "evicted" || event.kind === "waiting") {
    return (
      <div className="flex justify-between gap-2">
        <p className={event.kind === "evicted" ? "font-semibold text-friend" : "text-ink-2"}>{t(`exercise.${event.kind}`)}</p>
        {time}
      </div>
    );
  }
  const { action } = event;
  const result = event.kind === "aborted" ? "aborted" : event.success ? "succeeded" : "failed";
  return (
    <article>
      <div className="flex items-start justify-between gap-2">
        <h3 className="flex items-start gap-2 font-sans leading-snug font-semibold">
          <ResultMark result={result} />
          <a href={attackUrl(action.technique)} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-3 hover:decoration-ink">
            {labels.technique(action.technique, "name")}
          </a>
        </h3>
        {time}
      </div>
      <p className="mt-0.5 text-ink-2">
        {labels.technique(action.technique, "did")}. {whereText(action, labels, t)}.
      </p>
      <p className="mt-1 flex flex-wrap gap-x-3 text-xs font-semibold">
        <span className={result === "succeeded" ? "text-hostile" : "text-friend"}>{t(`exercise.${result}`)}</span>
        {event.kind === "attempt" && (
          <span className={event.detected ? "text-friend" : "text-ink-3"}>{t(event.detected ? "exercise.detected" : "exercise.unnoticed")}</span>
        )}
        <span className="font-normal text-ink-3">{t(`tactic.${TECHNIQUES[action.technique].tactic}`)}</span>
      </p>
      {event.kind === "attempt" && event.gained && (
        <p className="mt-1 text-xs">{t("exercise.gained", { accounts: labels.list(event.gained.map(labels.account)) })}</p>
      )}
      {event.kind === "aborted" ? (
        <p className="mt-1.5 bg-friend-fill/40 px-2 py-1.5">{t(`why.aborted.${event.reason}`)}</p>
      ) : (
        action.technique !== "T1078" && <Why event={event} labels={labels} open={latest} />
      )}
    </article>
  );
}

function ResultMark({ result }: { result: "succeeded" | "failed" | "aborted" }) {
  const won = result === "succeeded";
  return (
    <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden className="mt-1 shrink-0">
      {won ? (
        <path d="M8 0l8 8-8 8-8-8z" fill="var(--color-hostile)" />
      ) : (
        <rect x={1.5} y={3} width={13} height={10} fill="var(--color-friend-fill)" stroke="var(--color-friend)" strokeWidth={2} />
      )}
    </svg>
  );
}

/** Plain sentences about what decided a step, with the arithmetic behind them. */
export function whySentences(event: AttemptEvent, labels: Labels, t: T): string[] {
  const why = explainAttempt(event);
  const defended = event.factors.some((f) => f.source === "defense");
  const sentences: string[] = [];
  if (event.success) {
    sentences.push(
      defended ? t("why.weakDoor", { before: labels.whole(why.undefended), after: labels.whole(event.p) }) : t("why.openDoor"),
    );
  } else if (why.decisive.length > 0) sentences.push(t("why.decisive", { names: labels.defenses(why.decisive) }));
  else sentences.push(t(why.combined ? "why.combined" : "why.luck"));

  if (event.detected) {
    if (why.decisiveSensors.length > 0) sentences.push(t("why.sensors", { names: labels.defenses(why.decisiveSensors) }));
    else if (event.detectFactors.length === 0) sentences.push(t("why.people"));
  } else sentences.push(t(event.detectFactors.length > 0 ? "why.missed" : "why.blind"));
  return sentences;
}

function Why({ event, labels, open }: { event: AttemptEvent; labels: Labels; open: boolean }) {
  const t = useTranslations();
  const base = TECHNIQUES[event.action.technique].base;
  const factorName = (f: Factor) =>
    f.source === "defense"
      ? t("factor.defense", { name: t(`defense.${f.defense!}.name`), place: labels.place(f.at!) })
      : t(`factor.${f.source}`);
  return (
    <details open={open} className="mt-1.5">
      <summary className="text-xs font-semibold text-ink-2">{t("why.title")}</summary>
      <div className="mt-1 bg-ink/5 px-2.5 py-2">
        {whySentences(event, labels, t).map((sentence) => (
          <p key={sentence} className="not-first:mt-1">
            {sentence}
          </p>
        ))}
        <table className="mt-2 w-full text-xs">
          <caption className="text-left font-semibold">{t("exercise.chance", { p: labels.whole(event.p) })}</caption>
          <tbody className="text-ink-2 [&_td]:text-right [&_td]:tabular-nums [&_th]:pr-2 [&_th]:text-left [&_th]:font-normal">
            <tr>
              <th scope="row">{t("exercise.base")}</th>
              <td>{labels.percent(base)}</td>
            </tr>
            {event.factors.map((f, i) => (
              <tr key={i} className={f.source === "defense" ? "text-friend" : ""}>
                <th scope="row">{factorName(f)}</th>
                <td>×{labels.number(f.multiplier, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs font-semibold">{t("exercise.chanceDetect", { p: labels.whole(event.detectP) })}</p>
      </div>
    </details>
  );
}
