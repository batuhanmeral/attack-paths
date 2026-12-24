"use client";

import { useEffect } from "react";
import { decodeDocument } from "@/engine/codec";
import { DocumentError } from "@/engine/scenario";
import { useApp } from "@/store/app";
import { restoreSession, saveSession } from "@/store/session";

export const LINK_PREFIX = "#s=";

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
      saveSession();
    };

    const boot = async () => {
      if (!useApp.getState().ready) restoreSession();
      await openLink();
      if (!active) return;
      useApp.setState({ ready: true });
      unsubscribe = useApp.subscribe((state, before) => {
        if (state.scenario === before.scenario && state.recording === before.recording && state.view === before.view && state.loadout === before.loadout && state.kept === before.kept) return;
        clearTimeout(timer);
        timer = setTimeout(saveSession, 400);
      });
      // A link may have brought another network before anything was listening.
      timer = setTimeout(saveSession, 400);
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
