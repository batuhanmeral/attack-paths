"use client";

import { useEffect } from "react";
import { decodeDocument } from "@/engine/codec";
import { DocumentError, parseDocument, serializeDocument, type SharedDocument } from "@/engine/scenario";
import type { LoadoutId } from "@/engine/types";
import { mergeKept } from "@/lib/kept";
import { documentOf, isOwn, useApp, type View } from "@/store/app";

const DOCUMENT_KEY = "attack-paths.document";
const UI_KEY = "attack-paths.ui";
const KEPT_KEY = "attack-paths.kept";
export const LINK_PREFIX = "#s=";

interface SavedUi {
  view: View;
  loadout: LoadoutId;
  cursor: number;
  /** The network came from a link and was not changed since. */
  shared: boolean;
}

/** The list as this tab last read or wrote it. */
let savedKept: SharedDocument[] = [];

function readKept(): SharedDocument[] {
  try {
    const items = JSON.parse(localStorage.getItem(KEPT_KEY) ?? "[]") as unknown[];
    return items.map((item) => parseDocument(JSON.stringify(item)));
  } catch {
    // Written by another version of the app, or edited by hand.
    return [];
  }
}

function save() {
  const state = useApp.getState();
  const { view, loadout, recording, kept } = state;
  const ui: SavedUi = { view, loadout, cursor: recording?.cursor ?? 0, shared: !isOwn(state) };
  try {
    // First, so that a full storage never replaces a network that could not be kept.
    if (kept !== savedKept) {
      const merged = mergeKept(kept, readKept());
      localStorage.setItem(KEPT_KEY, JSON.stringify(merged));
      savedKept = merged;
      useApp.setState({ kept: merged });
    }
    localStorage.setItem(DOCUMENT_KEY, serializeDocument(documentOf(state)));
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
    useApp.setState((s) => ({ past: [], future: [], shared: ui.shared === true ? documentOf(s) : null }));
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
  const { openShared, notify } = useApp.getState();
  try {
    openShared(await decodeDocument(hash.slice(LINK_PREFIX.length)));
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
      if (!useApp.getState().ready) {
        savedKept = readKept();
        useApp.setState({ kept: savedKept });
        restore();
      }
      await openLink();
      if (!active) return;
      useApp.setState({ ready: true });
      unsubscribe = useApp.subscribe((state, before) => {
        if (state.scenario === before.scenario && state.recording === before.recording && state.view === before.view && state.loadout === before.loadout && state.kept === before.kept) return;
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
