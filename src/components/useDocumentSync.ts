"use client";

import { useEffect } from "react";
import { decodeDocument } from "@/engine/codec";
import { DocumentError, parseDocument, serializeDocument, type SharedDocument } from "@/engine/scenario";
import type { LoadoutId } from "@/engine/types";
import { isCurrent } from "@/lib/exercise";
import { useApp, type View } from "@/store/app";

const DOCUMENT_KEY = "attack-paths.document";
const UI_KEY = "attack-paths.ui";
export const LINK_PREFIX = "#s=";

interface SavedUi {
  view: View;
  loadout: LoadoutId;
  cursor: number;
}

export function currentDocument(withExercise: boolean): SharedDocument {
  const { scenario, recording } = useApp.getState();
  if (!withExercise || !recording || !isCurrent(recording, scenario)) return { scenario };
  const { loadout, seed, autopilot, interventions } = recording;
  return { scenario, exercise: { loadout, seed, autopilot, interventions } };
}

function save() {
  const { view, loadout, recording } = useApp.getState();
  const ui: SavedUi = { view, loadout, cursor: recording?.cursor ?? 0 };
  try {
    localStorage.setItem(DOCUMENT_KEY, serializeDocument(currentDocument(true)));
    localStorage.setItem(UI_KEY, JSON.stringify(ui));
  } catch {
    // Storage can be full or forbidden. The app works without it.
  }
}

function restore() {
  try {
    const json = localStorage.getItem(DOCUMENT_KEY);
    if (!json) return;
    const ui = JSON.parse(localStorage.getItem(UI_KEY) ?? "{}") as Partial<SavedUi>;
    const view = (["build", "exercise", "analysis", "report"] as const).find((v) => v === ui.view);
    useApp.getState().openDocument(parseDocument(json), {
      view: view ?? "build",
      loadout: ui.loadout === "B" ? "B" : "A",
      cursor: Number.isInteger(ui.cursor) ? ui.cursor : 0,
    });
    useApp.setState({ past: [], future: [] });
  } catch {
    // Written by another version of the app, or edited by hand: start fresh.
    localStorage.removeItem(DOCUMENT_KEY);
  }
}

async function openLink(): Promise<void> {
  const { hash } = window.location;
  if (!hash.startsWith(LINK_PREFIX)) return;
  // The address goes back to normal, so a reload keeps later edits.
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  const { openDocument, notify } = useApp.getState();
  try {
    openDocument(await decodeDocument(hash.slice(LINK_PREFIX.length)));
    notify({ key: "opened" });
  } catch (error) {
    notify(error instanceof DocumentError ? { key: error.reason, detail: error.detail } : { key: "syntax" });
  }
}

/** Opens a shared link or the last session, then keeps the session saved. */
export function useDocumentSync() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe = () => {};
    let active = true;
    const flush = () => {
      if (!active || !useApp.getState().ready) return;
      clearTimeout(timer);
      save();
    };

    const boot = async () => {
      if (!useApp.getState().ready) restore();
      await openLink();
      if (!active) return;
      useApp.setState({ ready: true });
      unsubscribe = useApp.subscribe((state, before) => {
        if (state.scenario === before.scenario && state.recording === before.recording && state.view === before.view && state.loadout === before.loadout) return;
        clearTimeout(timer);
        timer = setTimeout(save, 400);
      });
    };
    void boot();

    const onHash = () => void openLink();
    window.addEventListener("hashchange", onHash);
    window.addEventListener("pagehide", flush);
    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("pagehide", flush);
    };
  }, []);
}
