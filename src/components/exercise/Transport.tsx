"use client";

import { useEffect } from "react";
import { useTranslations } from "use-intl";
import type { SimState } from "@/engine/types";
import { currentFrame, isOver, markOf, type FrameMark } from "@/lib/exercise";
import { useLabels } from "@/lib/labels";
import { randomSeed, useApp } from "@/store/app";
import { Icon } from "../icons";

const SPEEDS = [0.5, 1, 2, 4];

/** Attack steps stay on screen longer than background noise, unless that would give them away. */
function dwell(state: SimState, fog: boolean): number {
  const last = state.events.at(-1);
  if (fog) return 700;
  return last?.kind === "attempt" || last?.kind === "aborted" || last?.kind === "evicted" ? 1300 : 420;
}

const MARKS: Record<FrameMark, string> = { won: "bg-hostile", failed: "bg-ink-3/60", alert: "bg-suspect-fill", none: "bg-transparent" };

export function Transport() {
  const t = useTranslations("exercise");
  const recording = useApp((s) => s.recording);
  const playing = useApp((s) => s.playing);
  const speed = useApp((s) => s.speed);
  const fog = useApp((s) => s.fog);
  const pauseOnAlert = useApp((s) => s.pauseOnAlert);
  const { setPlaying, setSpeed, setFog, setPauseOnAlert, seek, advance, finish, startExercise } = useApp.getState();
  const labels = useLabels(useApp((s) => s.scenario));
  const state = recording ? currentFrame(recording) : null;

  useEffect(() => {
    if (!playing || !state) return;
    const timer = setTimeout(advance, dwell(state, fog) / speed);
    return () => clearTimeout(timer);
  }, [playing, state, speed, fog, advance]);

  if (!recording || !state) return null;
  const { frames, cursor } = recording;
  const over = isOver(recording);
  const buttons = [
    { label: t("restart"), icon: "restart", run: () => seek(0), off: cursor === 0 },
    { label: t("back"), icon: "back", run: () => seek(cursor - 1), off: cursor === 0 },
    { label: playing ? t("pause") : t("play"), icon: playing ? "pause" : "play", run: () => setPlaying(!playing), off: over },
    { label: t("forward"), icon: "forward", run: () => seek(cursor + 1), off: over },
    { label: t("finish"), icon: "finish", run: finish, off: over },
  ] as const;

  return (
    <section aria-label={t("position")} className="border-t border-line bg-paper px-4 pt-2 pb-3">
      <div aria-hidden className="mx-2 flex h-2 gap-px">
        {frames.length > 1 &&
          frames.slice(1).map((frame, i) => {
            const mark = markOf(frame, frames[i], fog);
            return <span key={i} className={`min-w-0 flex-1 rounded-[1px] ${MARKS[mark]} ${i < cursor ? "" : "opacity-40"}`} />;
          })}
      </div>
      <input
        type="range"
        className="block w-full accent-ink"
        min={0}
        max={Math.max(1, frames.length - 1)}
        value={cursor}
        aria-label={t("position")}
        aria-valuetext={labels.stamp(state.clock)}
        onChange={(e) => seek(Number(e.target.value))}
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-x-5 gap-y-2">
        <div className="flex items-center gap-1">
          {buttons.map(({ label, icon, run, off }) => (
            <button
              key={label}
              type="button"
              className={`btn size-9 p-0 ${icon === "play" || icon === "pause" ? "btn-main w-14" : ""}`}
              aria-label={label}
              title={label}
              disabled={off}
              onClick={run}
            >
              <Icon name={icon} />
            </button>
          ))}
        </div>
        <div className="min-w-32 font-map leading-tight">
          <div className="text-lg font-bold tabular-nums">{labels.stamp(state.clock)}</div>
          <div className="text-sm text-ink-3 tabular-nums">{t("steps", { step: cursor })}</div>
        </div>
        <label className="flex items-center gap-2 text-ink-2">
          {t("speed")}
          <select className="field w-auto" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {labels.number(s, 1)}×
              </option>
            ))}
          </select>
        </label>
        <Toggle checked={fog} onChange={setFog} label={t("fog")} hint={t("fogHint")} />
        <Toggle checked={pauseOnAlert} onChange={setPauseOnAlert} label={t("pauseOnAlert")} />
        <Toggle
          checked={recording.autopilot}
          onChange={(autopilot) => startExercise({ autopilot, seed: recording.seed })}
          label={t("autopilot")}
          hint={t("autopilotHint")}
        />
        <button type="button" className="btn ml-auto" onClick={() => startExercise({ autopilot: recording.autopilot, seed: randomSeed() })}>
          {t("newRun")}
        </button>
      </div>
    </section>
  );
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (on: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex items-center gap-1.5" title={hint}>
      <input type="checkbox" className="size-4 accent-ink" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
