import { create } from "zustand";
import { DEFENSES } from "@/engine/catalog";
import { canPlace, placementCost, samePlacement } from "@/engine/network";
import { buildPreset, type PresetId } from "@/engine/presets";
import { LIMITS, type Exercise, type SharedDocument } from "@/engine/scenario";
import type { Intervention, LoadoutId, Placement, Scenario } from "@/engine/types";
import { isCurrent, moveTo, moveToEnd, respond, startRecording, type Recording } from "@/lib/exercise";
import { hasResponses, isChanged, keep, sameScenario } from "@/lib/kept";
import { findProblem, removeItems } from "@/lib/network-edit";

export type View = "build" | "exercise" | "analysis" | "report";
export type Selection = { kind: "node" | "edge"; id: string } | null;
export type Notice = { key: "imported" | "opened" | "openedKept" | "copied" | "undone" | "applied" | "syntax" | "schema" | "size"; detail?: string; kept?: SharedDocument };

const HISTORY = 100;
/** Edits with the same tag inside this window become one undo step. */
const MERGE_MS = 1200;

interface AppState {
  ready: boolean;
  view: View;
  scenario: Scenario;
  past: Scenario[];
  future: Scenario[];
  lastEdit: { tag: string; at: number } | null;
  loadout: LoadoutId;
  selection: Selection;
  notice: (Notice & { id: number }) | null;

  recording: Recording | null;
  /** The last exercise of the loadout that is not on screen. */
  parked: Partial<Record<LoadoutId, Recording>>;
  /** Goes up when another network is opened, so that the map can fit it. */
  opened: number;
  /** The user's own networks that a shared link took the place of, newest first. */
  kept: SharedDocument[];
  /** What the last link brought. */
  shared: SharedDocument | null;
  playing: boolean;
  speed: number;
  fog: boolean;
  pauseOnAlert: boolean;

  setView: (view: View) => void;
  select: (selection: Selection) => void;
  setLoadout: (loadout: LoadoutId) => void;
  notify: (notice: Notice | null) => void;

  edit: (change: (scenario: Scenario) => Scenario, tag?: string) => void;
  undo: () => void;
  redo: () => void;
  openPreset: (id: PresetId) => void;
  openDocument: (doc: SharedDocument, options?: { view?: View; loadout?: LoadoutId; cursor?: number }) => void;
  /** Opens what a link carries and keeps the user's own network. */
  openShared: (doc: SharedDocument) => void;
  /** The network stays in the list, so that undo cannot lose it. */
  reopenKept: (doc: SharedDocument) => void;
  remove: (ids: readonly string[]) => void;
  togglePlacement: (placement: Placement) => void;
  setPlacements: (loadout: LoadoutId, placements: Placement[]) => void;

  /** Brings back the exercise of this loadout if it still matches the network, or starts one. */
  ensureRecording: () => void;
  startExercise: (exercise: Partial<Exercise>) => void;
  setPlaying: (playing: boolean) => void;
  setSpeed: (speed: number) => void;
  setFog: (fog: boolean) => void;
  setPauseOnAlert: (pause: boolean) => void;
  seek: (cursor: number) => void;
  advance: () => void;
  finish: () => void;
  intervene: (action: Intervention) => void;
}

/** Puts the current exercise aside when another loadout takes its place. */
const park = ({ recording, parked }: AppState, next: LoadoutId): AppState["parked"] =>
  recording && recording.loadout !== next ? { ...parked, [recording.loadout]: recording } : parked;

export function documentOf({ scenario, recording }: Pick<AppState, "scenario" | "recording">): SharedDocument {
  if (!recording || !isCurrent(recording, scenario)) return { scenario };
  const { loadout, seed, autopilot, interventions } = recording;
  return { scenario, exercise: { loadout, seed, autopilot, interventions } };
}

/** The exercise of the chosen loadout, on screen or put aside, if it still matches the network. */
export const chosenRecording = ({ recording, parked, scenario, loadout }: Pick<AppState, "recording" | "parked" | "scenario" | "loadout">): Recording | null =>
  [recording, parked[loadout]].find((r) => r?.loadout === loadout && isCurrent(r, scenario)) ?? null;

/** What a link or a file carries. `documentOf` holds the last exercise instead, whichever loadout it belongs to. */
export const sharedDocumentOf = (state: AppState, withExercise = true): SharedDocument =>
  documentOf({ scenario: state.scenario, recording: withExercise ? chosenRecording(state) : null });

/** Whether the network on screen is more than an unchanged copy of a shared one. */
export const isOwn = (state: AppState) => state.shared === null || workOf(state).some((doc) => isChanged(doc, state.shared!));

/** Everything on screen, and the responses in the exercise of the other loadout, which a new network would clear. */
function workOf(state: AppState): SharedDocument[] {
  const { scenario, parked, recording } = state;
  const others = Object.values(parked).filter((r) => r.loadout !== recording?.loadout);
  return [documentOf(state), ...others.map((r) => documentOf({ scenario, recording: r })).filter(hasResponses)];
}

/** Keeps the work on screen first in the list. */
const keepWork = (state: AppState) => workOf(state).reduceRight(keep, state.kept);

export const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000;

export const useApp = create<AppState>()((set, get) => {
  /** Edits invalidate the selection if its item is gone, and always stop playback. */
  const withScenario = (scenario: Scenario, state: AppState): Partial<AppState> => {
    const { selection } = state;
    const items = selection?.kind === "edge" ? scenario.edges : scenario.nodes;
    return {
      scenario,
      playing: false,
      selection: selection && items.some((i) => i.id === selection.id) ? selection : null,
    };
  };

  return {
    ready: false,
    view: "build",
    scenario: buildPreset("agency"),
    past: [],
    future: [],
    lastEdit: null,
    loadout: "A",
    selection: null,
    notice: null,
    recording: null,
    parked: {},
    opened: 0,
    kept: [],
    shared: null,
    playing: false,
    speed: 1,
    fog: false,
    pauseOnAlert: false,

    setView: (view) => {
      set({ view, playing: false });
      if (view === "exercise" || view === "report") get().ensureRecording();
    },
    select: (selection) => set({ selection }),
    setLoadout: (loadout) => {
      set({ loadout, playing: false });
      if (get().view !== "build") get().ensureRecording();
    },
    notify: (notice) => set({ notice: notice && { ...notice, id: (get().notice?.id ?? 0) + 1 } }),

    edit: (change, tag) =>
      set((state) => {
        const scenario = change(state.scenario);
        if (scenario === state.scenario) return state;
        const now = performance.now();
        const merge = tag !== undefined && state.lastEdit?.tag === tag && now - state.lastEdit.at < MERGE_MS;
        return {
          ...withScenario(scenario, state),
          past: merge ? state.past : [...state.past.slice(-HISTORY), state.scenario],
          future: [],
          lastEdit: tag === undefined ? null : { tag, at: now },
        };
      }),
    undo: () =>
      set((state) => {
        const previous = state.past.at(-1);
        if (!previous) return state;
        return {
          ...withScenario(previous, state),
          past: state.past.slice(0, -1),
          future: [state.scenario, ...state.future],
          lastEdit: null,
        };
      }),
    redo: () =>
      set((state) => {
        const [next, ...rest] = state.future;
        if (!next) return state;
        return { ...withScenario(next, state), past: [...state.past, state.scenario], future: rest, lastEdit: null };
      }),
    openPreset: (id) => {
      get().edit(() => buildPreset(id));
      set((s) => ({ view: "build", selection: null, loadout: "A", opened: s.opened + 1 }));
    },
    openDocument: ({ scenario, exercise }, options = {}) => {
      get().edit(() => scenario);
      const loadout = options.loadout ?? exercise?.loadout ?? "A";
      const recording = exercise && !findProblem(scenario) ? moveTo(startRecording(scenario, exercise), options.cursor ?? 0) : null;
      const view = options.view ?? (recording ? "exercise" : "build");
      set((s) => ({ view, loadout, recording, parked: {}, selection: null, playing: false, opened: s.opened + 1 }));
      if (view === "exercise" || view === "report") get().ensureRecording();
    },
    openShared: (doc) => {
      const before = get();
      // A link to one's own network replaces nothing, unless it lacks the responses.
      const same = isOwn(before) && sameScenario(before.scenario, doc.scenario);
      const kept = isOwn(before) && (!same || workOf(before).some(hasResponses)) ? keepWork(before) : before.kept;
      before.openDocument(doc);
      set({ kept, shared: same ? null : doc });
      before.notify(kept === before.kept ? { key: "opened" } : { key: "openedKept", kept: kept[0] });
    },
    reopenKept: (doc) => {
      const before = get();
      if (isOwn(before)) set({ kept: keepWork(before) });
      before.openDocument(doc, { view: "build" });
    },
    remove: (ids) => get().edit((s) => removeItems(s, ids)),
    togglePlacement: (placement) =>
      get().edit((s) => {
        const { loadout } = get();
        const current = s.loadouts[loadout];
        const present = current.some((p) => samePlacement(p, placement));
        if (!present) {
          if (!canPlace(s, placement.defense, placement.at)) return s;
          if (placementCost(current) + DEFENSES[placement.defense].cost > s.budget) return s;
        }
        const next = present ? current.filter((p) => !samePlacement(p, placement)) : [...current, placement];
        return { ...s, loadouts: { ...s.loadouts, [loadout]: next } };
      }),
    setPlacements: (loadout, placements) => get().edit((s) => ({ ...s, loadouts: { ...s.loadouts, [loadout]: placements } })),

    ensureRecording: () => {
      const { recording, scenario, loadout } = get();
      const kept = chosenRecording(get());
      if (kept) {
        // Names and positions may have changed.
        set((s) => ({ recording: kept.scenario === scenario ? kept : { ...kept, scenario }, parked: park(s, loadout) }));
        return;
      }
      get().startExercise({ autopilot: recording?.autopilot ?? false });
    },
    startExercise: (exercise) => {
      const { scenario, loadout } = get();
      if (findProblem(scenario)) {
        set({ recording: null, playing: false });
        return;
      }
      const full: Exercise = { loadout, seed: scenario.seed, autopilot: false, interventions: [], ...exercise };
      set((s) => ({ recording: startRecording(scenario, full), parked: park(s, full.loadout), loadout: full.loadout, playing: false }));
    },
    setPlaying: (playing) => set((s) => ({ playing: playing && s.recording !== null })),
    setSpeed: (speed) => set({ speed }),
    setFog: (fog) => set({ fog }),
    setPauseOnAlert: (pauseOnAlert) => set({ pauseOnAlert }),
    seek: (cursor) => set((s) => (s.recording ? { recording: moveTo(s.recording, cursor), playing: false } : s)),
    advance: () =>
      set((s) => {
        if (!s.recording) return s;
        const before = s.recording;
        const recording = moveTo(before, before.cursor + 1);
        const frame = recording.frames[recording.cursor]!;
        const newAlert = frame.alerts.length > before.frames[before.cursor]!.alerts.length;
        const stop = frame.outcome !== null || recording.cursor === before.cursor || (s.pauseOnAlert && newAlert);
        return { recording, playing: s.playing && !stop };
      }),
    finish: () => set((s) => (s.recording ? { recording: moveToEnd(s.recording), playing: false } : s)),
    intervene: (action) =>
      set((s) => {
        if (!s.recording || s.recording.interventions.length >= LIMITS.interventions) return s;
        const recording = respond(s.recording, action);
        return recording ? { recording } : s;
      }),
  };
});
