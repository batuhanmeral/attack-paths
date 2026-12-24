import { parseDocument, serializeDocument, type SharedDocument } from "@/engine/scenario";
import type { LoadoutId } from "@/engine/types";
import { covers, isChanged, keep, mergeKept, sameDocument } from "@/lib/kept";
import { documentOf, isOwn, randomSeed, useApp, type View } from "./app";

const DOCUMENT_KEY = "attack-paths.document";
const UI_KEY = "attack-paths.ui";
const KEPT_KEY = "attack-paths.kept";
/** In sessionStorage: what this tab shows, so that a reload does not swap it for the work of another tab. */
const TAB_KEY = "attack-paths.tab";

/** Belongs to the stored document: the two are only written together or while that document is unchanged. */
interface SavedUi {
  view: View;
  loadout: LoadoutId;
  cursor: number;
  /** The network came from a link and was not changed since. */
  shared: boolean;
  /** The tab that wrote it and the network it had open: another network in the same tab is other work. */
  work: string;
}

interface SavedTab {
  document: string;
  ui: SavedUi;
  own: string;
  seen: string | null;
}

const TAB = randomSeed();

/** The document of this tab as it was last read or saved, and its text. */
let last: SharedDocument;
let own = "";
/** The stored text as this tab last read or wrote it. Anything else there comes from another tab. */
let seen: string | null = null;
/** The list as this tab last read or wrote it. */
let savedKept: SharedDocument[] = [];
/** What this tab added to the list for other tabs, by their `work`. */
const rescued = new Map<string, SharedDocument>();

/** A browser that blocks storage throws on every access to it, even on a read. */
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function readUi(): Partial<SavedUi> {
  try {
    return (JSON.parse(read(UI_KEY) ?? "{}") ?? {}) as Partial<SavedUi>;
  } catch {
    return {};
  }
}

function readTab(): SavedTab | null {
  try {
    return JSON.parse(sessionStorage.getItem(TAB_KEY) ?? "null") as SavedTab | null;
  } catch {
    return null;
  }
}

function readKept(): SharedDocument[] {
  try {
    const items = JSON.parse(read(KEPT_KEY) ?? "[]") as unknown[];
    return items.flatMap((item) => {
      try {
        return [parseDocument(JSON.stringify(item))];
      } catch {
        // Written by another version of the app, or edited by hand. The others are still good.
        return [];
      }
    });
  } catch {
    return [];
  }
}

/** Opens the last session. Without one, or without storage, the app starts with its example. */
export function restoreSession() {
  savedKept = readKept();
  useApp.setState({ kept: savedKept });
  const tab = readTab();
  seen = tab ? tab.seen : read(DOCUMENT_KEY);
  const saved = tab ? tab.document : seen;
  if (saved) {
    const ui = tab?.ui ?? readUi();
    const view = (["build", "exercise", "analysis", "report"] as const).find((v) => v === ui.view);
    try {
      useApp.getState().openDocument(parseDocument(saved), {
        view: view ?? "build",
        loadout: ui.loadout === "B" ? "B" : "A",
        cursor: Number.isInteger(ui.cursor) ? ui.cursor : 0,
      });
      useApp.setState((s) => ({ past: [], future: [], shared: ui.shared === true ? documentOf(s) : null }));
    } catch {
      // Written by another version of the app, or edited by hand: start fresh.
    }
  }
  last = documentOf(useApp.getState());
  own = serializeDocument(last);
  if (!tab) return;
  try {
    // Differs from what is on screen when storage was too full to save it.
    last = parseDocument(tab.own);
    own = tab.own;
  } catch {
    // The tab copy was edited by hand.
  }
}

/** Adds what another tab saved to the list, unless nothing would be lost without it. */
function keepOther(kept: SharedDocument[], stored: string, mine: SharedDocument): SharedDocument[] {
  const { shared, work = "" } = readUi();
  if (shared === true) return kept;
  try {
    const other = parseDocument(stored);
    if (covers(mine, other) || kept.some((k) => covers(k, other))) return kept;
    // Only the newest version of the same work, or working in two tabs by turns would fill the list.
    const earlier = rescued.get(work);
    rescued.set(work, other);
    return keep(earlier ? kept.filter((k) => !sameDocument(k, earlier)) : kept, other);
  } catch {
    return kept;
  }
}

/** Saves what changed in this tab. A tab that changed nothing never replaces the work of another. */
export function saveSession() {
  const state = useApp.getState();
  const { view, loadout, recording } = state;
  const document = documentOf(state);
  const text = serializeDocument(document);
  const ui: SavedUi = { view, loadout, cursor: recording?.cursor ?? 0, shared: !isOwn(state), work: `${TAB}-${state.opened}` };
  saveShared(state, document, text, ui);
  try {
    sessionStorage.setItem(TAB_KEY, JSON.stringify({ document: text, ui, own, seen } satisfies SavedTab));
  } catch {
    // Without it a reload opens what was saved last, in whichever tab.
  }
}

/** The part that all tabs have in common. */
function saveShared(state: { kept: SharedDocument[] }, document: SharedDocument, text: string, ui: SavedUi) {
  try {
    const stored = localStorage.getItem(DOCUMENT_KEY);
    const foreign = stored !== null && stored !== seen;
    // Only looking at an old tab must not replace newer work, and that already starts an exercise.
    const changed = foreign ? isChanged(document, last) : text !== own;

    // First, so that a full storage never replaces a network that could not be kept.
    if ((changed && foreign) || state.kept !== savedKept) {
      const listed = readKept();
      // What was saved before and is gone from the list was replaced by another tab.
      const mine = state.kept.filter((k) => !savedKept.includes(k) || listed.some((l) => sameDocument(l, k)));
      const merged = mergeKept(mine, listed);
      const kept = changed && foreign ? keepOther(merged, stored, document) : merged;
      localStorage.setItem(KEPT_KEY, JSON.stringify(kept));
      savedKept = kept;
      useApp.setState({ kept });
    }
    if (foreign && !changed) return;
    if (changed || stored === null) {
      localStorage.setItem(DOCUMENT_KEY, text);
      last = document;
      own = text;
      seen = text;
    }
    localStorage.setItem(UI_KEY, JSON.stringify(ui));
  } catch {
    // Storage can be full or forbidden. The app works without it.
  }
}
