import { compileNetwork, type Network } from "@/engine/network";
import type { Exercise } from "@/engine/scenario";
import { cloneState, intervene, startSimulation, step } from "@/engine/simulation";
import type { Intervention, Scenario, SimState } from "@/engine/types";
import { simulationKey } from "./simulation-key";

/** An exercise with one snapshot per step, so that rewinding is instant. */
export interface Recording extends Exercise {
  scenario: Scenario;
  net: Network;
  frames: SimState[];
  cursor: number;
}

const MAX_STEPS = 5000;

const cleared = (state: SimState): boolean => state.outcome !== null;

function applyDue(net: Network, state: SimState, exercise: Exercise): SimState {
  for (const { step: at, action } of exercise.interventions) {
    if (at === state.steps) intervene({ net, state }, action);
  }
  return state;
}

export function startRecording(scenario: Scenario, exercise: Exercise): Recording {
  const net = compileNetwork(scenario, exercise.loadout);
  const first = startSimulation(net, exercise.seed, exercise.autopilot).state;
  return { ...exercise, scenario, net, frames: [applyDue(net, first, exercise)], cursor: 0 };
}

/** Whether the exercise would still run the same way on this version of the network. */
export const isCurrent = (recording: Recording, scenario: Scenario): boolean =>
  recording.scenario === scenario || simulationKey(recording.scenario, recording.loadout) === simulationKey(scenario, recording.loadout);

/** Moves to a frame, simulating the steps that were not reached yet. */
export function moveTo(recording: Recording, target: number): Recording {
  const frames = [...recording.frames];
  while (frames.length <= target && frames.length < MAX_STEPS && !cleared(frames[frames.length - 1]!)) {
    const state = cloneState(frames[frames.length - 1]!);
    step({ net: recording.net, state });
    frames.push(applyDue(recording.net, state, recording));
  }
  return { ...recording, frames, cursor: Math.max(0, Math.min(target, frames.length - 1)) };
}

export const moveToEnd = (recording: Recording) => moveTo(recording, MAX_STEPS);

/** Applies a decision at the current frame and drops everything that came after it. */
export function respond(recording: Recording, action: Intervention): Recording | null {
  const state = cloneState(currentFrame(recording));
  if (!intervene({ net: recording.net, state }, action)) return null;
  const kept = recording.interventions.filter((i) => i.step <= state.steps);
  return {
    ...recording,
    interventions: [...kept, { step: state.steps, action }],
    frames: [...recording.frames.slice(0, recording.cursor), state],
  };
}

export const currentFrame = (recording: Recording): SimState => recording.frames[recording.cursor]!;

export const isOver = (recording: Recording): boolean => cleared(currentFrame(recording));

export type FrameMark = "won" | "failed" | "alert" | "none";

/** What a frame added, for the strip above the slider. With `fog` only alerts are shown. */
export function markOf(state: SimState, previous: SimState | undefined, fog: boolean): FrameMark {
  if (previous && state.alerts.length > previous.alerts.length) return "alert";
  if (fog) return "none";
  const attempt = state.events.slice(previous?.events.length ?? 0).find((e) => e.kind === "attempt");
  return attempt ? (attempt.success ? "won" : "failed") : "none";
}
